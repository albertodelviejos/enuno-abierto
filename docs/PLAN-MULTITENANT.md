# PLAN-MULTITENANT — De instancia-por-cliente a pool multi-tenant

> ## ⚠️ DOCUMENTO HISTÓRICO — no es trabajo pendiente
>
> Escrito el 2026-07-22 como propuesta. **La decisión se tomó y se ejecutó**: el pool
> está en producción desde el 2026-07-23 (`dihrbbucnuicxexknacp`). Se conserva porque
> documenta *por qué* se eligió el pool y qué alternativas se descartaron (§0), no como
> lista de tareas. Los checklists de §7 llevan anotado su estado real.
>
> Para operar, mira estos en su lugar:
> - **Estado de despliegue y día a día → `INSTANCIAS.md`** (el más fiable)
> - **Auditoría de RPCs `security definer` → `AUDIT-RPCS-MULTITENANT.md`**
> - **Absorber un silo con datos → `RUNBOOK-ETL.md`**
>
> Objetivo doble original: (1) repensar la arquitectura de la app de cliente desde cero y
> (2) escalar el modelo multi-instancia. Ambos son **la misma decisión**.

## 0. TL;DR de la decisión

Hoy EnUno se vende **instancia-por-cliente** (un Supabase + un Vercel por coach) y la
app de cliente (`src/app/mi/`) vive dentro del mismo Next.js que el panel del equipo,
así que se despliega y mantiene N veces.

**Decisión: migrar a multi-tenant (pool).** Un solo Supabase + un solo deploy, con
`account_id` en cada tabla y aislamiento por RLS. El white-label se conserva vía tabla
`accounts` + dominios custom en Vercel (no requiere bases de datos separadas). El silo
dedicado queda como **excepción premium** para el coach que exija separación física.

### Por qué (los datos que lo deciden)
- **El dolor real es el drift entre instancias.** El drift es la consecuencia
  inevitable de tener N esquemas separados; solo el pool lo elimina *por construcción*.
- **White-label es solo nice-to-have** → desaparece el único argumento fuerte de los
  silos. Y el branding (logo, color, dominio) es config, no un Postgres aparte.
- **Escala objetivo 20-100 coaches** → pagar ~$25/mes × N de Supabase y operar N
  deploys es un impuesto que no se justifica si el aislamiento físico no se vende.
- **Es más barato hacerlo ahora** (3 instancias vivas) que con 40.

### Alternativas descartadas
- **A. Silo + automatización (`update-all.sh`)**: no arregla el drift de esquema;
  solo automatiza N despliegues. Válido solo si white-label fuera core y escala <20.
- **B. Híbrido (app de cliente desacoplada, silos detrás)**: resuelve el N-deploy de la
  app de cliente pero **mantiene N Supabase → sigue habiendo drift**. Añade un
  control-plane de enrutado multi-DB que el pool no necesita.

---

## 1. Arquitectura objetivo

```
Un solo Supabase  +  Turborepo con deploys separados
├── accounts (tenant = el negocio del coach; NO el rol `coach`)
├── account_id en cada tabla tenant-scoped (~77)
├── RLS en 2 capas:  current_account_id()  →  scoping de fila actual
├── white-label = accounts + dominios custom en Vercel (wildcard)
├── app de cliente = apps/mi, deploy propio, dominio propio
└── silo dedicado = excepción premium (se mantiene el path de provisioning
                    solo para el coach enterprise que exija datos aparte)
```

Nomenclatura: el tenant se llama **`account`** para no chocar con el rol `coach`
(que convive con `admin`/`comercial` en el enum `AppRole`). Coloquialmente = "el coach".

### Monorepo (Turborepo)
```
apps/panel   → equipo (admin/comercial/coach)   — deploy propio
apps/mi      → app de cliente (PWA)              — deploy propio, dominio propio
packages/db  → tipos generados + cliente supabase + helpers compartidos
supabase/    → migraciones canónicas             — FUENTE ÚNICA DE VERDAD de esquema
```
Una sola carpeta `supabase/` = drift imposible por diseño. Deploy propio de `apps/mi`
= un despliegue del panel nunca rompe la app de cliente (blast radius separado).

---

## 2. Tenancy + RLS (diseño)

### 2.1 Tabla y columna
```sql
accounts (id uuid pk, name, slug, custom_domain, client_domain,
          logo_url, primary_color, plan, status, created_at)
```
`account_id uuid not null references accounts(id)` en cada tabla tenant-scoped.
Anclajes: `profiles.account_id` (equipo) y `clients.account_id` (clientes); el resto
cuelga de ahí.

### 2.2 Helper: claim en el JWT, no lookup
Resolver el tenant con un SELECT dentro de cada policy causa recursión y es lento.
Usar el **Custom Access Token Hook** de Supabase para inyectar `account_id` en
`app_metadata` al emitir el token (leyendo `profiles`/`clients` por `user_id`).

```sql
create function current_account_id() returns uuid language sql stable as $$
  select nullif(auth.jwt()->'app_metadata'->>'account_id','')::uuid
$$;
```

### 2.3 RLS en dos capas
```sql
alter table client_sessions enable row level security;
alter table client_sessions force row level security;
create policy tenant_isolation on client_sessions
  using (account_id = current_account_id());
-- + policies de fila existentes (my_client_id(), por rol), AND-eadas con lo anterior
```
Capa 1 = frontera dura de tenant. Capa 2 = scoping actual (cliente ve lo suyo, roles
ven lo suyo) **dentro** del account.

**Tablas globales (catálogos base).** `exercises` y `foods` son catálogo compartido
entre todos los coaches → `account_id` **nullable**: `null` = base global (visible a
todos), no-null = añadido propio del coach. Policy:
`using (account_id is null or account_id = current_account_id())`, con **escritura
restringida a `account_id = current_account_id()`** (un coach no puede editar la base).
El meta-test estructural (§2.5) debe **exceptuar explícitamente** estas tablas de la
regla "toda tabla lleva `account_id not null`", con lista blanca cerrada.

### 2.3.1 Tablas globales (catálogos base) — `exercises` y `foods`
Confirmado: `exercises` (catálogo base de ejercicios) y `foods` (OpenFoodFacts) son
**compartidos entre coaches**, no tenant-scoped. Patrón: `account_id` **nullable**.
- `account_id is null` → fila del catálogo base, visible para todos.
- `account_id = <coach>` → ejercicio/alimento custom de ese coach.

```sql
create policy read_global_or_own on exercises
  using (account_id is null or account_id = current_account_id());
create policy write_own_only on exercises for all
  using (account_id = current_account_id())
  with check (account_id = current_account_id());  -- nadie edita el catálogo base
```
El resto de tablas nutrición/entreno que referencian estas (`recipes`, `meals`,
`set_logs`…) siguen siendo tenant-scoped normales.

### 2.4 ⚠️ RPCs `security definer` — el mayor riesgo
RLS **NO protege dentro de un `security definer`** (corren como owner y saltan RLS).
El aislamiento de tenant en cada RPC debe ser **explícito en el query**
(`where account_id = current_account_id()`).
- **Auditoría obligatoria** de todos los RPCs uno a uno.
- Los que ya filtran por `my_client_id()` heredan aislamiento (`clients` es account-scoped).
- Los que consultan datos "globales del coach" hay que blindarlos a mano.

### 2.5 Tests pgTAP (innegociable, en CI)
- **Funcionales**: como cliente del account A → `select` de cada tabla devuelve 0 filas
  del account B; `insert`/`update` cruzando accounts falla.
- **Meta-test estructural**: escanea `pg_class.relrowsecurity` + `pg_policies` y **falla
  el build si cualquier tabla nueva no tiene RLS + policy de tenant**. Esto mata el drift
  de políticas de raíz: nadie añade una tabla sin aislamiento sin que CI lo pare.

### 2.6 Edge case: un email, dos coaches
`auth.users` es global (un email = un usuario). Con silos, la misma persona podía ser
cliente de dos coaches. En pool hay que decidir:
- **(a) Membership**: un user → varias filas `clients` en distintos accounts + selector.
- **(b) Dominio/slug del coach desambigua en login.** ← **elegida** (más simple, refuerza
  white-label). Ver §4.

---

## 3. Runbook de migración (3 instancias → pool)

Instancias vivas: **principal** (`enuno.app`), **demo**, **alejandro**.
Ventaja clave: **usas UUIDs** → sin colisión de PKs al fusionar.
Orden: demo (dry-run) → alejandro → principal (lo último, es lo más valioso).

1. **Pool nuevo** (Supabase limpio) + migración canónica multi-tenant + tests.
2. **`accounts`**: una fila por instancia.
3. **ETL por instancia**: export tabla a tabla, estampa `account_id`, import respetando
   orden de FKs (`accounts` → `profiles`/`clients` → dependientes). UUIDs se conservan.
4. **Auth**:
   - Clientes (OTP sin contraseña) → recrear en primer login, o copiar `auth.users` por UUID.
   - Equipo (password + Google OAuth) → **solo 1 usuario OAuth** → se **recrea a mano**.
     Se descarta portar `auth.identities` (no compensa a esta escala).
5. **Storage**: migrar objetos (fotos de progreso, adjuntos de chat) **re-prefijando el
   path por `account_id`** + actualizar policies de bucket.
6. **Stripe (confirmado: 100% en env, cuenta propia por coach)** — ver §3.6.
7. **Verificación**: row-counts por account = origen; correr tests de aislamiento;
   login real de un cliente ve solo lo suyo.
8. **Cutover**: DNS (`enuno.app`, `demo`, dominio de alejandro) → único deploy;
   `custom_domain` en `accounts`.
9. **Congelar + rollback**: instancias viejas quedan **read-only como backup** unas
   semanas. Rollback = repuntar DNS. Cero pérdida.

Webhooks (Stripe/Calendly/Google) y crons se reapuntan al pool; cada webhook resuelve el
account desde el payload/URL, no desde el env.

### 3.6 Stripe account-aware (confirmado: hoy 100% en env)
`src/lib/stripe.ts` usa `process.env.STRIPE_SECRET_KEY` y el webhook
(`api/stripe/webhook/route.ts:101`) usa `process.env.STRIPE_WEBHOOK_SECRET`. Es decir,
**cada coach tiene su propia cuenta de Stripe** vía env por instancia. En el pool esto
**no es "mover un env a una tabla"** — hay que hacer el módulo account-aware entero:

- **Credenciales por account**: guardar `stripe_secret_key` y `stripe_webhook_secret` en
  `accounts` (o tabla de settings). Ya existe precedente en el código: el webhook de
  Calendly lee `settings.signing_key` con fallback a env (`api/calendly/webhook/route.ts:32`).
- **Módulo**: `stripePost`, `createPaymentLink`, `cancelSubscription` reciben la key del
  account como parámetro en vez de leer `process.env`.
- **Webhook routing**: un único deploy recibe eventos de todos los coaches. Endpoint
  **por account** `POST /api/stripe/webhook/[accountId]`; cada coach apunta su webhook de
  Stripe a su URL, y se verifica la firma con **su** `stripe_webhook_secret`. (Evita
  Stripe Connect, que sería un cambio mayor y no hace falta porque cada coach ya tiene
  cuenta propia.)
- Migración: exportar de env de cada instancia → fila `accounts` correspondiente.

---

## 4. Desacople de la app de cliente

### 4.1 Auth OTP en multi-tenant
- **Modelo de dominio: subdominio por coach sobre `*.enuno.app` (wildcard)** — ya en uso
  (`alejandro.enuno.app`, `INSTANCIAS.md`). Un único deploy sirve todos los subdominios;
  el `Host` (`<slug>`) resuelve el `account`. Custom domain (CNAME) = upsell premium.
- **Las URLs de cliente actuales se preservan**: hoy entran a `<slug>.enuno.app/mi`; con
  el wildcard hacia el pool esa URL sigue viva → cero migración de URLs ni aviso a clientes.
- Cliente entra a `<slug>.enuno.app/mi` → `signInWithOtp` → verify. El access-token hook
  inyecta `account_id` desde su fila `clients`. Ya scopeado.
- **Branding pre-login**: RPC público `get_branding_by_slug(slug)` que devuelve **solo**
  campos públicos (logo, color) para pintar el login antes de autenticar.
- El `Host` desambigua además el email de dos coaches (resuelve §2.6).

> Deploys panel vs cliente: el monorepo permite separar `apps/mi` en su propio deploy
> (blast radius), pero **no es obligatorio para v1**. Opción pragmática: un solo deploy
> wildcard con `apps/panel` y `apps/mi`, y separar `apps/mi` detrás de un rewrite de
> `/mi/*` más adelante si hace falta. Reduce riesgo de migración sin cerrar la puerta.

### 4.2 PWA
- **Manifest dinámico por host** (nombre/iconos/color del coach) → cada coach se instala
  como "su" app.
- **Web push**: un único par VAPID para todo `apps/mi`; el account viaja en los datos
  (`push_subscriptions` cuelga de `clients`), no en las claves.
- Meter por fin el **service worker con caché offline** (hoy no existe; relevante en
  gimnasio con mala cobertura).

---

## 5. Riesgos

| Riesgo | Impacto | Mitigación |
|---|---|---|
| Bug de RLS = fuga de datos de salud entre coaches | Catastrófico | Patrón único `account_id` + `FORCE RLS` + tests pgTAP en CI + meta-test estructural |
| RPCs `security definer` sin filtro de account | Fuga silenciosa | Auditoría 1-a-1 obligatoria (§2.4) |
| Blast radius: un bug afecta a todos | Alto | Staging obligatorio + rollout escalonado + deploy separado de `apps/mi` |
| ~~Migración de `auth.identities` (OAuth)~~ | Bajo | Solo 1 usuario OAuth → recrear a mano |
| Stripe: módulo account-aware (key + webhook secret + routing) | Medio-Alto | Creds en `accounts`, endpoint `/api/stripe/webhook/[accountId]`, patrón Calendly (§3.6) |
| Storage sin re-path por account | Medio | Re-prefijo `account_id` + policies de bucket |

---

## 6. Pendientes de decidir (bloquean el runbook)

- [x] **Stripe**: confirmado 100% en env, cuenta propia por coach → módulo account-aware (§3.6).
- [x] **Equipo con Google OAuth**: solo 1 usuario → recrear a mano.
- [x] **Globales vs tenant**: `exercises` y `foods` = catálogo global (`account_id` nullable, §2.3.1).
- [x] **Dominio**: subdominio por coach sobre `*.enuno.app` (wildcard) — ya en uso
      (`alejandro.enuno.app`); custom domain = premium. URLs de cliente actuales se preservan (§4.1).

**Todos los pendientes resueltos → listo para Fase 1.**

---

## 7. Checklist de ejecución (alto nivel)

> Estado a 2026-08-03. Lo marcado `[x]` está en producción en el pool.

### Fase 1 — Fundamentos ✅
- [x] Migración canónica: `accounts` + `account_id` en todas las tablas — migraciones `700` y `701` (73 tablas)
- [x] `current_account_id()` + Custom Access Token Hook — `700:39` y `700:55`; hook activo en `supabase/config.toml:286-288`
- [x] Policies de tenant (capa 1) en todas las tablas + `FORCE RLS` — migración `703`
- [x] Tests pgTAP funcionales + meta-test estructural — `supabase/tests/`, 17 asserts. ⚠️ **No corren en CI**, y el meta-test solo protege si se ejecuta
- [x] Auditoría y blindaje de RPCs `security definer` — `AUDIT-RPCS-MULTITENANT.md`; 22 RPCs reescritas en `705`–`708`

### Fase 2 — Monorepo ❌ no se hizo
- [ ] ~~Migrar a Turborepo: `apps/panel`, `apps/mi`, `packages/db`, `supabase/` raíz~~ — descartada; la nota de §4.1 ya la marcaba como "no obligatoria para v1". Consecuencia viva: panel y app de cliente comparten deploy, así que comparten blast radius
- [ ] ~~Tipos generados compartidos en `packages/db`~~

### Fase 3 — App de cliente ✅ salvo el offline
- [x] `get_branding_by_domain(host)` + branding pre-login — `landing_by_host` y `account_by_host` (migración `710`), consumidos desde `src/lib/branding.ts:23-26`
- [x] Manifest dinámico por host — `src/app/manifest.ts:7`
- [ ] **Service worker offline — SIGUE PENDIENTE.** `public/sw.js` solo maneja `push` y `notificationclick`; no intercepta `fetch`. Es justo lo que §4.2 señalaba como "relevante en gimnasio con mala cobertura"
- [x] Dominios custom por coach en Vercel — wildcard `*.enuno.app` en uso

### Fase 4 — Migración de datos ✅
- [x] ETL alejandro → 23-jul, 134 clientes en el pool
- [x] principal en el pool
- [x] joanfitness → 03-ago; estaba vacío, así que alta directa con `provision-account.sh`
- [x] demo → 03-ago; 43 filas copiadas por REST (1 cliente, 5 forms, 6 check-ins, 2 goals, 12 goal values, 1 logro, 1 plan, 15 checkpoints) + `landing_config`
- [ ] **Storage** — sigue sin cubrirlo `copy_tenant_data.sql:12`. Ninguno de los silos migrados tenía objetos, así que no hizo falta; pendiente para el día que se absorba uno con fotos de progreso o adjuntos de chat
- [x] Cutover DNS

### Fase 5 — Cierre ✅
- [x] Silo `enuno-alejandro` borrado el 29-jul
- [x] Silos `demo` (`avkxdurfijmotghjmsan`) y `joanfitness` (`pnqrnlohmbzfquctpjxu`) borrados el 03-ago
- [x] **No queda ningún silo: un solo modelo vivo**

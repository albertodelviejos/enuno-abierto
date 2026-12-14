# Aprovisionamiento de instancias — EnUno SaaS

> **Obsoleto como camino normal (dic-2026). Lo que vale es `INSTANCIAS.md`.**
> Desde el 2026-08-03 hay un solo modelo, el pool: un Supabase y un proyecto Vercel
> (`enuno`) para todos los coaches, aislados por `account_id` y RLS.
> - Un coach nuevo se da de alta con `scripts/provision-account.sh`, en segundos.
> - **No** hay un proyecto Supabase ni un proyecto Vercel por coach.
> - Un push a `main` despliega a **todos** los negocios a la vez.
> - Las migraciones se aplican una vez, sobre la única base (`MIGRACIONES.md`).
>
> Este documento describe el modelo anterior, de una instancia por coach. Solo sigue
> aplicando a la excepción del silo dedicado (`scripts/provision.sh`), con las pegas que
> cuenta `INSTANCIAS.md`. Las partes que no valen ni para eso van marcadas.

Modelo **instancia por cliente**: cada entrenador tiene su proyecto Supabase y su
proyecto Vercel, desplegados desde este mismo repo. Vender ya sin refactor
multi-tenant; migrar a multi-tenant cuando el número de instancias lo pida
(~15-20, o cuando el mantenimiento duela).

## Coste por instancia

- Supabase: ~10 $/mes (proyecto en org Pro `albertodelviejos's Org`).
- Vercel: incluido en el plan del equipo (ojo al límite de proyectos/crons del plan).
- IA (Anthropic) y email (Resend): claves compartidas de la plataforma — el coste
  de IA crece con el uso de cada cliente; vigilarlo en la consola de Anthropic.
- Web push (CHT2-06): claves VAPID compartidas de la plataforma
  (`NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`),
  generadas una vez con `npx web-push generate-vapid-keys`. Exportarlas antes de
  ejecutar `provision.sh`; si faltan, la instancia funciona sin push (no-op).

## Crear una instancia (~10-15 min, casi todo automático)

```bash
ANTHROPIC_API_KEY=sk-ant-... RESEND_API_KEY=re_... \
GOOGLE_CLIENT_ID=...apps.googleusercontent.com GOOGLE_CLIENT_SECRET=... \
./scripts/provision.sh <slug> <email-admin> "Nombre Admin"
```

El script: crea el proyecto Supabase (región eu-west-1), espera a que esté activo,
aplica las migraciones, configura `site_url`, crea el usuario admin del entrenador,
crea el proyecto Vercel `enuno-<slug>` con todas las envs y despliega. Registra la
instancia en `docs/INSTANCIAS.md` (sin secretos).

## Pasos manuales tras el script

> Checklist completo del alta (técnico + configuración de producto +
> verificación): `SETUP-CLIENTE.md`.

1. **Google OAuth** — en Google Cloud Console, añadir a la app OAuth el redirect:
   `https://enuno-<slug>.vercel.app/api/google/callback`. Sin esto, "Conectar
   Google Calendar" falla. (Una sola app compartida para todas las instancias.)
2. **Stripe del cliente** — el dinero de las ventas va a la cuenta Stripe DEL
   ENTRENADOR: pedirle su `sk_live` y crear en su cuenta el webhook con los
   eventos `checkout.session.completed`, `invoice.paid`,
   `invoice.payment_failed` y `customer.subscription.updated` (los dos del
   medio son el cobro automático de los plazos del fraccionado; los dos
   últimos alimentan el dunning de impagos) → `https://<dominio>/api/stripe/webhook/<account_id>`,
   la URL que enseña **Ajustes → Stripe** al admin.
   Guardar la clave y el secreto de firma (`whsec_…`) en **Ajustes → Stripe**, que los
   deja en `account_secrets` del negocio.
   *Obsoleto:* el webhook `/api/stripe/webhook` sin `<account_id>`, con
   `STRIPE_SECRET_KEY` y `STRIPE_WEBHOOK_SECRET` en los envs de Vercel. Ese endpoint
   solo sirve ya al negocio de `STRIPE_LEGACY_ACCOUNT_ID`.
   Activar además en su dashboard Smart Retries (Settings → Billing →
   Revenue recovery) y que al agotar reintentos la suscripción pase a
   `past_due`/`unpaid` sin cancelarse: así el webhook registra el impago,
   avisa al equipo y emaila al cliente el enlace de pago.
3. **Entrega al cliente** — enviarle URL + credenciales de admin (que cambie la
   contraseña al entrar), y que conecte Calendly (Ajustes → Integraciones) y
   personalice su landing (Recursos).

## Baja de una instancia

> Solo para un silo dedicado. Un coach del pool no tiene proyectos propios que borrar.

1. `vercel project rm enuno-<slug>`
2. Supabase dashboard → proyecto → Pause (conserva datos) o Delete (definitivo;
   exportar antes con `supabase db dump --db-url ...`).
3. Quitar el redirect de Google y borrar la fila de `docs/INSTANCIAS.md`.

## Deuda conocida del modelo

> **Obsoleto.** Era la deuda del modelo de instancias, y el pool la resolvió: un solo
> despliegue y una sola base, claves de Stripe por negocio desde Ajustes y subdominios
> `<slug>.enuno.app`.

- Actualizaciones: cada mejora del producto exige redesplegar N proyectos Vercel y
  aplicar migraciones a N proyectos Supabase. Con pocas instancias, un bucle sobre
  `docs/INSTANCIAS.md`; automatizarlo (script `update-all.sh`) cuando haya >3.
- Stripe por envs: el cliente no puede autogestionar sus claves (las metemos
  nosotros). Una UI tipo Calendly en Ajustes es la mejora natural.
- `enuno-<slug>.vercel.app` como dominio: al decidir dominio propio, cada instancia
  puede tener subdominio (`<slug>.enuno.app`) — cambiar APP_URL, redirect de Google
  y webhooks al migrar.

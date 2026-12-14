# EnUno

[English](README.md) · **Español**

[![Licencia: AGPL-3.0](https://img.shields.io/badge/licencia-AGPL--3.0-blue)](LICENSE)
[![CI de la app](https://github.com/albertodelviejos/enuno-abierto/actions/workflows/ci.yml/badge.svg)](https://github.com/albertodelviejos/enuno-abierto/actions/workflows/ci.yml)
[![Tests de base de datos](https://github.com/albertodelviejos/enuno-abierto/actions/workflows/db-tests.yml/badge.svg)](https://github.com/albertodelviejos/enuno-abierto/actions/workflows/db-tests.yml)
![Next.js 16](https://img.shields.io/badge/Next.js-16-black?logo=nextdotjs)
![Supabase](https://img.shields.io/badge/Supabase-Postgres-3ECF8E?logo=supabase&logoColor=white)

Plataforma para entrenadores personales y sus equipos. Tiene dos partes:

- un **panel** donde el equipo lleva ventas, clientes, entrenos, nutrición, reservas y cobros;
- una **app** donde sus clientes entrenan, apuntan su progreso y hablan con su coach.

Está en producción, con negocios reales dentro. Se hizo para el mercado español, así que la interfaz, los comentarios del código y el resto de la documentación están en español. Este README está en los dos idiomas.

## Capturas

Salen de una instancia local con datos inventados: no aparece ningún negocio ni cliente real.

<p>
  <img src="docs/capturas/panel.png" alt="Panel del equipo: agendas, llamadas, ventas y facturación del día, cobros pendientes y resultados por coach" width="100%">
</p>
<p>
  <img src="docs/capturas/clientes.png" alt="Lista de clientes con el semáforo de salud, el estado y la fecha de renovación" width="49%">
  <img src="docs/capturas/cliente.png" alt="Ficha de cliente: entrenos de la semana, métricas recientes y objetivos" width="49%">
</p>
<p align="center">
  <img src="docs/capturas/app-hoy.png" alt="App del cliente: los entrenos de la semana" width="30%">
  <img src="docs/capturas/app-progreso.png" alt="App del cliente: evolución del peso y logros" width="30%">
  <img src="docs/capturas/app-mensajes.png" alt="App del cliente: chat con su coach" width="30%">
</p>

## Qué hace

**Panel del equipo.** Cada negocio tiene tres roles (admin, comercial y coach), y cada uno ve solo lo que le toca.

- **Captación y ventas:** leads, llamadas, reuniones, landings, formularios y referidos.
- **Clientes:** ficha, semáforo de salud, alertas de riesgo, notas internas y tareas.
- **Entrenamiento:** biblioteca de ejercicios, programas y sesiones.
- **Nutrición:** planes, comidas con alternativas y recetas.
- **Comunicación:** chat con cada cliente y en grupo, anuncios, comunidad y recursos.
- **Reservas:**
  - agenda pública con captcha;
  - clases de grupo con lista de espera;
  - Google Calendar y Calendly.
- **Dinero:** cobros con la cuenta de Stripe de cada negocio, facturas, comisiones del equipo y cuadro de mandos.
- **IA:** con Claude, de Anthropic. Redacta fichas de cliente, adapta entrenos y ayuda con la nutrición.

**App del cliente.** Hoy es la PWA de `/app`. Incluye:

- el entreno del día, con registro de series;
- progreso: métricas, fotos y logros;
- nutrición, chat, reservas y notificaciones push.

La va a sustituir una app nativa en Flutter. Vive en otro repositorio y habla directamente con la misma base de datos.

**Cada negocio con su marca.** Cada uno entra por su subdominio (`<slug>.enuno.app`) o por un dominio propio, con su logo y sus colores.

## Cómo está hecho

- **Next.js 16** (App Router) en Vercel, sobre **Supabase**: Postgres, Auth, Storage y Realtime.
- **Todos los negocios comparten un solo despliegue y una sola base.** Para separarlos:
  - cada tabla lleva `account_id`, una política RLS restrictiva (`tenant_isolation`) y un trigger que rellena ese `account_id`;
  - el negocio activo viaja en el JWT, con `custom_access_token_hook`;
  - un test pgTAP hace fallar el CI si una tabla nueva no cumple alguna de esas tres cosas.
- **Buena parte de la lógica vive en SQL**, en funciones y triggers. Así la web y la app móvil aplican las mismas reglas.
- **Integraciones:**
  - Stripe y Google, por `fetch` y sin SDK;
  - Resend para el correo y Web Push para las notificaciones;
  - el SDK de Anthropic para la IA;
  - Cloudflare Turnstile como captcha.

## Arrancar en local

Hace falta:

- Node 24, que es la versión que fija `engines.node`;
- Docker;
- la [CLI de Supabase](https://supabase.com/docs/guides/local-development), en la versión 2.117.0, la misma del CI.

```bash
npm ci
supabase start
cp .env.example .env.local
```

`supabase start` hace dos cosas: levanta en Docker Postgres, Auth, Studio y Mailpit, y aplica todas las migraciones de `supabase/migrations/`. Cuando acaba, rellena `.env.local`:

| Variable | Valor en local |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | `http://127.0.0.1:54321` |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` | Las que muestra `supabase status` |
| `APP_URL` | `http://localhost:3000` |
| `CRON_SECRET` | Cualquier cadena |

Las demás variables son opcionales: si falta una, se apaga la función que depende de ella. Por ejemplo:

- sin `RESEND_API_KEY` no sale el correo propio de la app;
- sin `ANTHROPIC_API_KEY` no hay IA.

El catálogo completo, con lo que se rompe si falta cada variable, está en [`.env.example`](.env.example) y en `src/lib/env.ts`.

### El primer negocio

La base arranca vacía.

1. Abre el editor SQL de Studio (http://localhost:54323) y crea un negocio con su primer admin:

   ```sql
   select public.provision_account('Mi negocio', 'mi-negocio', 'yo@ejemplo.com');
   ```

2. Arranca la web con `npm run dev`.
3. Abre http://localhost:3000/login y pide un enlace de acceso para ese correo.
4. El correo llega a Mailpit (http://localhost:54324). Al entrar desde el enlace, quedas como admin de ese negocio.

Para probar la app del cliente:

1. Desde el panel, da de alta un cliente con otro correo.
2. Entra con ese correo en http://localhost:3000/app/login. El código de 6 dígitos también llega a Mailpit.

## Comprobar un cambio

```bash
make check     # tsc --noEmit + lint + npm test: lo mismo que el CI de la app
npx next build
```

- **`npm test`** ejecuta los `scripts/test-*.mjs`. Son pruebas con Supabase, Resend y Stripe simulados, sin red ni base de datos. Un fichero nuevo entra en la batería solo si sigue ese nombre.
- **`npm run test:db`** ejecuta los tests pgTAP de `supabase/tests/` contra la base local, así que necesita `supabase start`. Incluye:
  - un meta-test de aislamiento entre negocios (`00_*`);
  - un test del contrato con la app móvil (`09_*`);
  - un test por cada migración relevante.

  En el CI estos tests corren sobre una base limpia. El CI comprueba además que `src/lib/supabase/database.types.ts` coincide con lo que genera `supabase gen types`.
- No hay tests de interfaz ni de extremo a extremo.

## Desplegar tu propia instalación

Hacen falta un proyecto de Vercel y uno de Supabase. Lo que no es obvio:

- **Migraciones.** Se aplican con `supabase link` y `supabase db push`. Los detalles están en [`docs/MIGRACIONES.md`](docs/MIGRACIONES.md).
- **Auth en el proyecto de Supabase.** `supabase/config.toml` solo vale en local, así que en el proyecto remoto hay que hacer tres cosas a mano:
  1. activar el hook `custom_access_token_hook` en Authentication → Hooks;
  2. poner el código de un solo uso a 6 dígitos;
  3. añadir `https://<tu-dominio>/auth/callback` a las URL de redirección.
- **Dominio y remitente.** Están fijados en el código:
  - el dominio, en `PLATFORM_DOMAIN` (`src/lib/account-url.ts`);
  - el remitente, en el `from` de `src/lib/resend.ts` y `src/lib/email-batch.ts`.

  Cámbialos por los tuyos. Para que cada negocio tenga su subdominio, apunta un dominio comodín (`*.tu-dominio`) a Vercel.
- **Variables de entorno.** Son las de `.env.example`, y se definen en Vercel.
- **Crons.** Están en `vercel.json` y llaman a `/api/cron/*` con `CRON_SECRET`.
- **`/api/health`.** Responde 503 si la base va por detrás de la web. Para eso compara la versión de la base con `SCHEMA_EXPECTED` (`src/lib/schema-expected.ts`).

## Dónde está cada cosa

- `src/app/(app)/`: el panel del equipo.
- `src/app/app/`: la app del cliente (PWA).
- `src/app/api/`: las rutas de la API, entre ellas:
  - `cron/*`, programadas en `vercel.json`;
  - `stripe/webhook/<account>`.
- `src/lib/`: lógica compartida. Los clientes de Supabase y los tipos generados están en `src/lib/supabase/`.
- `supabase/migrations/`: el esquema, migración a migración.
- `supabase/tests/`: los tests pgTAP.
- `.github/workflows/`:
  - `ci.yml`: la app;
  - `db-tests.yml`: pgTAP;
  - `db-push.yml`: aplica migraciones, a mano y con aprobación;
  - `post-deploy.yml`: comprueba la versión de la base después de desplegar.

## Contribuir

Los issues y las PR son bienvenidos. Antes de un cambio grande, abre un issue para hablarlo.

- **Lee [`AGENTS.md`](AGENTS.md).** La app Flutter habla directamente con esta misma base:
  - si cambias o quitas una RPC, una columna o una política que la app usa, la rompes en silencio;
  - una versión rota de la app tarda días en arreglarse, porque cada versión nueva pasa la revisión de la tienda.

  Añadir es seguro; cambiar y quitar, no. Lo que usa la app está listado en `supabase/tests/09_contrato_movil_test.sql`.
- **Migraciones.** Una nueva va en `supabase/migrations/` y sube `SCHEMA_EXPECTED`. Una migración ya aplicada no se edita nunca.
- **`make check`** tiene que pasar, con 0 errores de lint.
- **Agentes de IA.** [`CLAUDE.md`](CLAUDE.md) recoge las reglas para los agentes que trabajan en el repo.

**Seguridad.** Si encuentras una vulnerabilidad, no abras un issue público: usa «Report a vulnerability» en la pestaña Security del repositorio.

## Documentación

- [`docs/MIGRACIONES.md`](docs/MIGRACIONES.md): cómo se aplica una migración y cómo saber qué hay aplicado.
- [`docs/PLAN-MULTITENANT.md`](docs/PLAN-MULTITENANT.md) y [`docs/AUDIT-RPCS-MULTITENANT.md`](docs/AUDIT-RPCS-MULTITENANT.md): cómo se pasó de una instalación por negocio a un solo despliegue para todos.
- [`docs/BACKLOG.md`](docs/BACKLOG.md): funcionalidades hechas y pendientes.

## Licencia

[AGPL-3.0](LICENSE). Puedes usar, estudiar, modificar y redistribuir el código. Si ofreces una versión modificada como servicio a otras personas, por ejemplo como web, tienes que darles también su código fuente, bajo la misma licencia.

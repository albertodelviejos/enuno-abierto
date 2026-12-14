# EnUno

**English** · [Español](README.es.md)

[![License: AGPL-3.0](https://img.shields.io/badge/license-AGPL--3.0-blue)](LICENSE)
[![App CI](https://github.com/albertodelviejos/enuno-abierto/actions/workflows/ci.yml/badge.svg)](https://github.com/albertodelviejos/enuno-abierto/actions/workflows/ci.yml)
[![Database tests](https://github.com/albertodelviejos/enuno-abierto/actions/workflows/db-tests.yml/badge.svg)](https://github.com/albertodelviejos/enuno-abierto/actions/workflows/db-tests.yml)
![Next.js 16](https://img.shields.io/badge/Next.js-16-black?logo=nextdotjs)
![Supabase](https://img.shields.io/badge/Supabase-Postgres-3ECF8E?logo=supabase&logoColor=white)

A platform for personal trainers and their teams. It has two parts:

- a **dashboard** where the team runs sales, clients, training, nutrition, bookings and payments;
- an **app** where their clients train, log their progress and talk to their coach.

It is in production, with real businesses on it. It was built for the Spanish market, so the interface, the code comments and the rest of the documentation are in Spanish. This README is in both languages.

## Screenshots

From a local instance with made-up data: no real business or client appears here.

<p>
  <img src="docs/capturas/panel.png" alt="Team dashboard: today's appointments, calls, sales and revenue, pending payments and results per coach" width="100%">
</p>
<p>
  <img src="docs/capturas/clientes.png" alt="Client list with each client's health level, status and renewal date" width="49%">
  <img src="docs/capturas/cliente.png" alt="Client profile: this week's training, recent metrics and goals" width="49%">
</p>
<p align="center">
  <img src="docs/capturas/app-hoy.png" alt="Client app: this week's workouts" width="30%">
  <img src="docs/capturas/app-progreso.png" alt="Client app: weight trend and achievements" width="30%">
  <img src="docs/capturas/app-mensajes.png" alt="Client app: chat with the coach" width="30%">
</p>

## What it does

**Team dashboard.** Each business has three roles (admin, sales and coach), and each one only sees what it needs.

- **Lead generation and sales:** leads, calls, meetings, landing pages, forms and referrals.
- **Clients:** client profile, health traffic light, churn-risk alerts, internal notes and tasks.
- **Training:** exercise library, programs and sessions.
- **Nutrition:** meal plans, meals with alternatives, and recipes.
- **Communication:** one-to-one and group chat, announcements, community and resources.
- **Bookings:**
  - public booking page with a captcha;
  - group classes with a waiting list;
  - Google Calendar and Calendly.
- **Money:** payments through each business's own Stripe account, invoices, team commissions and a dashboard.
- **AI:** with Claude, by Anthropic. It drafts client profiles, adapts workouts and helps with nutrition.

**Client app.** Today it is the PWA at `/app`. It includes:

- today's workout, with set logging;
- progress: metrics, photos and achievements;
- nutrition, chat, bookings and push notifications.

A native Flutter app is going to replace it. It lives in another repository and talks directly to the same database.

**Every business with its own brand.** Each one has its own subdomain (`<slug>.enuno.app`) or a custom domain, with its own logo and colors.

## How it is built

- **Next.js 16** (App Router) on Vercel, on top of **Supabase**: Postgres, Auth, Storage and Realtime.
- **All businesses share one deployment and one database.** To keep them apart:
  - every table has an `account_id`, a restrictive RLS policy (`tenant_isolation`) and a trigger that fills in that `account_id`;
  - the active business travels in the JWT, set by `custom_access_token_hook`;
  - a pgTAP test fails CI if a new table is missing any of those three.
- **A good part of the logic lives in SQL**, in functions and triggers. That way the web and the mobile app enforce the same rules.
- **Integrations:**
  - Stripe and Google, through `fetch` and with no SDK;
  - Resend for email and Web Push for notifications;
  - the Anthropic SDK for AI;
  - Cloudflare Turnstile as the captcha.

## Running it locally

You need:

- Node 24, the version pinned in `engines.node`;
- Docker;
- the [Supabase CLI](https://supabase.com/docs/guides/local-development), version 2.117.0, the same one CI uses.

```bash
npm ci
supabase start
cp .env.example .env.local
```

`supabase start` does two things: it starts Postgres, Auth, Studio and Mailpit in Docker, and it applies every migration in `supabase/migrations/`. When it finishes, fill in `.env.local`:

| Variable | Local value |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | `http://127.0.0.1:54321` |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` | The ones `supabase status` shows |
| `APP_URL` | `http://localhost:3000` |
| `CRON_SECRET` | Any string |

The other variables are optional: if one is missing, the feature that depends on it is turned off. For example:

- without `RESEND_API_KEY`, the app's own emails are not sent;
- without `ANTHROPIC_API_KEY`, there is no AI.

The full list, with what breaks when each variable is missing, is in [`.env.example`](.env.example) and in `src/lib/env.ts`.

### The first business

The database starts empty.

1. Open the SQL editor in Studio (http://localhost:54323) and create a business with its first admin:

   ```sql
   select public.provision_account('My business', 'my-business', 'me@example.com');
   ```

2. Start the web app with `npm run dev`.
3. Open http://localhost:3000/login and ask for a sign-in link for that email.
4. The email arrives in Mailpit (http://localhost:54324). Once you sign in from the link, you are the admin of that business.

To try the client app:

1. From the dashboard, add a client with a different email.
2. Sign in with that email at http://localhost:3000/app/login. The 6-digit code also arrives in Mailpit.

## Checking a change

```bash
make check     # tsc --noEmit + lint + npm test: the same as the app CI
npx next build
```

- **`npm test`** runs the `scripts/test-*.mjs` files. They are tests with Supabase, Resend and Stripe mocked, with no network and no database. A new file joins the suite only if it follows that naming pattern.
- **`npm run test:db`** runs the pgTAP tests in `supabase/tests/` against the local database, so it needs `supabase start`. They include:
  - a meta-test for isolation between businesses (`00_*`);
  - a test of the contract with the mobile app (`09_*`);
  - one test for each relevant migration.

  In CI these tests run on a clean database. CI also checks that `src/lib/supabase/database.types.ts` matches what `supabase gen types` generates.
- There are no UI or end-to-end tests.

## Deploying your own instance

You need a Vercel project and a Supabase project. What is not obvious:

- **Migrations.** Apply them with `supabase link` and `supabase db push`. The details are in [`docs/MIGRACIONES.md`](docs/MIGRACIONES.md) (in Spanish).
- **Auth in the Supabase project.** `supabase/config.toml` only applies locally, so on the hosted project you have to do three things by hand:
  1. enable the `custom_access_token_hook` in Authentication → Hooks;
  2. set the one-time code to 6 digits;
  3. add `https://<your-domain>/auth/callback` to the redirect URLs.
- **Domain and sender.** They are hard-coded:
  - the domain, in `PLATFORM_DOMAIN` (`src/lib/account-url.ts`);
  - the sender, in the `from` of `src/lib/resend.ts` and `src/lib/email-batch.ts`.

  Replace them with your own. To give each business its own subdomain, point a wildcard domain (`*.your-domain`) at Vercel.
- **Environment variables.** The ones in `.env.example`, set in Vercel.
- **Crons.** They are in `vercel.json` and call `/api/cron/*` with `CRON_SECRET`.
- **`/api/health`.** It returns 503 if the database is behind the web app. To know, it compares the database version with `SCHEMA_EXPECTED` (`src/lib/schema-expected.ts`).

## Project structure

One Next.js app serves both the team dashboard and the client app. It runs on a Supabase database whose whole schema lives in this repository. Folder and route names are in Spanish: `clientes` is clients, `pago` is payment.

```
.
├── src/
│   ├── app/                 routes (Next.js App Router)
│   │   ├── (app)/           team dashboard
│   │   ├── app/             client app (PWA)
│   │   ├── api/             API routes, crons and webhooks
│   │   ├── login/, auth/    team sign-in
│   │   └── agenda/, f/, pago/, …   public pages
│   ├── components/          React components, all in one folder
│   ├── lib/                 shared logic
│   ├── proxy.ts             runs before every request
│   └── instrumentation.ts   logs server errors as JSON
├── supabase/
│   ├── migrations/          the whole schema, one migration at a time
│   ├── tests/               pgTAP tests
│   ├── templates/           the sign-in email
│   └── config.toml          local instance settings
├── scripts/                 the test-*.mjs tests and the scripts that set up a business
├── docs/                    documentation (in Spanish) and the screenshots above
└── .github/workflows/       CI, database tests, migrations and the post-deploy check
```

At the root are:

- `package.json`;
- the `Makefile` (`make check`);
- `vercel.json`, with the crons;
- `.env.example`;
- `AGENTS.md` and `CLAUDE.md`, the rules for AI coding agents.

### `src/app`: the screens

- **`(app)/`: the team dashboard,** one folder per section. Among them:
  - `panel`, `leads`, `llamadas` (calls), `clientes`, `programas`, `biblioteca` (library), `nutricion`;
  - `mensajes`, `reservas` (bookings), `finanzas`, `equipo` (team), `ajustes` (settings)…

  The parentheses keep the folder out of the URL: the page is `/clientes`, not `/(app)/clientes`.
- **`app/`: the client app,** under `/app`. It covers the week's training, `progreso`, `mensajes`, `nutricion`, `reservas`, `perfil`… A native Flutter app will replace it. That app lives in another repository and talks to the same database.
- **`api/`:**
  - `cron/*`, the scheduled jobs listed in `vercel.json`;
  - the Stripe and Calendly webhooks, with a route per business (`stripe/webhook/[account]`);
  - Google Calendar, public booking, AI (`ia/`) and push notifications;
  - `health`, which compares the database version with the one the code expects.
- **Public pages, with no sign-in:**
  - booking (`agenda`), forms (`f`) and `onboarding`;
  - payment (`pago`) and invoices (`facturas`);
  - the legal pages and account deletion (`borrar-datos`).

### `src/lib`: the logic that is not a screen

- **`supabase/`:** the Supabase clients (browser, server and admin) and the types generated from the schema (`database.types.ts`).
- **Many businesses, one deployment:** `branding.ts` works out the business and its brand from the host. `account-url.ts` builds each business's public URL.
- **Integrations:**
  - Stripe: `billing/` (the webhook) and `stripe.ts`;
  - Google: `google.ts`;
  - email: `resend.ts` and `email-batch.ts`;
  - notifications: `push.ts`.
- **Domain:** `training.ts`, `nutrition.ts`, `client-detail.ts`, `crm.ts`, `equipo.ts`…
- **Configuration:**
  - `env.ts` lists every environment variable and what turns off when an optional one is missing;
  - `schema-expected.ts` holds the database version the code needs.

### `src/proxy.ts`: before every request

This file replaces `middleware` in Next.js 16. It does three things:

1. It blocks writes to `/api/*` sent from another site (CSRF).
2. It lets public routes through.
3. On every other route, it checks the session and refreshes it.

Its rules are in `src/lib/proxy-rules.ts`, so `scripts/test-proxy.mjs` can test them without starting anything.

### `supabase/`: half of the system

Much of the logic is SQL in the migrations, not TypeScript:

- the RPC functions;
- the triggers;
- the RLS policies that keep businesses apart.

That way the web and the mobile app follow the same rules. The pgTAP tests check it. Two examples:

- `00_tenant_structure_test.sql` checks isolation between businesses.
- `09_contrato_movil_test.sql` covers what the mobile app relies on.

### A request, end to end

1. Someone opens `/clientes` on their business's domain.
2. `proxy.ts` checks their session and refreshes it.
3. The page in `src/app/(app)/clientes/` queries Supabase with that session.
4. The active business travels in the JWT, and RLS returns only that business's rows.

The code does not have to remember to filter by business: the database keeps businesses apart.

## Contributing

Issues and pull requests are welcome. Before a big change, open an issue to talk about it.

- **Read [`AGENTS.md`](AGENTS.md)** (in Spanish). The Flutter app talks directly to this same database:
  - if you change or remove an RPC, a column or a policy the app uses, you break it silently;
  - a broken app version takes days to fix, because every new version goes through store review.

  Adding is safe; changing and removing are not. What the app uses is listed in `supabase/tests/09_contrato_movil_test.sql`.
- **Migrations.** A new one goes in `supabase/migrations/` and bumps `SCHEMA_EXPECTED`. A migration that has been applied is never edited.
- **`make check`** has to pass, with 0 lint errors.
- **AI agents.** [`CLAUDE.md`](CLAUDE.md) (in Spanish) holds the rules for agents working on the repo.

**Security.** If you find a vulnerability, do not open a public issue: use "Report a vulnerability" in the repository's Security tab.

## Documentation

All in Spanish:

- [`docs/MIGRACIONES.md`](docs/MIGRACIONES.md): how a migration is applied and how to tell what has been applied.
- [`docs/PLAN-MULTITENANT.md`](docs/PLAN-MULTITENANT.md) and [`docs/AUDIT-RPCS-MULTITENANT.md`](docs/AUDIT-RPCS-MULTITENANT.md): how it went from one installation per business to a single deployment for all of them.
- [`docs/BACKLOG.md`](docs/BACKLOG.md): features done and pending.

## License

[AGPL-3.0](LICENSE). You can use, study, modify and redistribute the code. If you offer a modified version as a service to other people, for example as a website, you also have to give them its source code, under the same license.

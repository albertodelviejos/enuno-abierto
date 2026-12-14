# Setup de un nuevo cliente de EnUno

> **Desactualizado en parte (dic-2026).** Desde el 2026-08-03 todos los coaches viven en
> el pool: un solo Supabase y un solo proyecto Vercel, y el alta es
> `scripts/provision-account.sh` (ver `INSTANCIAS.md`). La **Fase 1** y las
> **Actualizaciones posteriores** describen el modelo antiguo de una instancia por coach,
> que hoy es solo la excepción del silo dedicado. Las Fases 2 y 3 siguen valiendo, salvo
> los apartados que la app oculta desde julio (Datos fiscales, horarios de closers y
> vacaciones).

Checklist completo para dar de alta a un entrenador (una instancia = su
Supabase + su Vercel + su cuenta de Stripe). El detalle de infraestructura
vive en `PROVISIONING.md`; esto es la lista de lo que hay que hacer, en orden.

## Fase 1 — Aprovisionamiento técnico (nosotros)

1. **Prerrequisitos** (una vez por máquina):
   - `supabase` y `vercel` CLIs logueados; `jq` instalado.
   - Token de Supabase en `~/.supabase/access-token` (Personal Access Token).
   - Exportar las claves compartidas de la plataforma:
     `ANTHROPIC_API_KEY`, `RESEND_API_KEY`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`.
2. **Ejecutar** `./scripts/provision.sh <slug> <email-admin> [nombre-admin]`.
   Crea el proyecto Supabase con todas las migraciones, el usuario admin,
   el proyecto Vercel `enuno-<slug>` con sus envs y el primer deploy.
   Anota el output: URL, ref de Supabase y credenciales del admin.
3. **Google OAuth**: en Google Cloud Console, añadir el redirect
   `https://<dominio-instancia>/api/google/callback` a la app OAuth compartida.
4. **Stripe del entrenador** (el dinero va a SU cuenta):
   - Pedirle su `sk_live` (o crearla con él).
   - En su dashboard de Stripe → Developers → Webhooks, crear el endpoint
     `https://<slug>.enuno.app/api/stripe/webhook/<account_id>` (la URL exacta la
     enseña **Ajustes → Stripe** al admin del negocio) con los eventos:
     `checkout.session.completed`, `invoice.paid`, `invoice.payment_failed`, `customer.subscription.updated`
     (`invoice.*` cubre el cobro automático de plazos del fraccionado; los dos
     últimos alimentan además el dunning de impagos). Activar Smart Retries en
     el dashboard del entrenador (Settings → Billing → Revenue recovery), con
     la suscripción pasando a `past_due`/`unpaid` al agotar reintentos.
   - Guardar la clave secreta y el secreto de firma del webhook (`whsec_…`) en
     **Ajustes → Stripe**. Van a `account_secrets` de su negocio: no hay envs de
     Vercel que tocar ni que redesplegar.
   - *Obsoleto:* `/api/stripe/webhook` sin `<account_id>` es el endpoint del modelo
     antiguo. Solo sirve al negocio de `STRIPE_LEGACY_ACCOUNT_ID` y, sin esa
     variable, responde 503.
5. **Dominio** (opcional): subdominio `<slug>.enuno.app` en Vercel; actualizar
   `APP_URL`, el redirect de Google y el webhook de Stripe si cambia.
6. Comprobar que quedó registrado en `INSTANCIAS.md` (el script lo añade).
7. **Panel de operaciones**: añadir la instancia al env `OPS_INSTANCES` del
   proyecto Vercel `enuno` (JSON: `{name, appUrl, supabaseUrl, serviceKey,
   ref, vercelProject}`) para que aparezca en `/ops` con sus estadísticas y
   salud.

## Fase 2 — Configuración de producto (en la app, con el entrenador)

Entrar como admin en la instancia y configurar, en este orden:

1. **Ajustes → Branding**: nombre del negocio y logo. Salen en los
   formularios públicos que rellenan sus clientes.
2. **Ajustes → Datos fiscales**: razón social, NIF y dirección (emisor de
   las facturas).
3. **Ajustes → Integraciones**: conectar Google Calendar y Calendly
   (token personal del entrenador). Webhook del setter IA solo si lo usa.
4. **Programas** (el catálogo comercial — el corazón del alta):
   - Crear cada programa: título, duración en meses, descripción.
   - Formas de pago: pago completo (con oferta opcional) y/o fraccionado
     (nº de plazos e importe por plazo → cobro automático por suscripción).
   - **Estructura de seguimiento**: al crear el programa se abre el editor;
     el botón «Crear estructura estándar» monta los 13 controles con bloques,
     llamada, renovación y fin. Ajustar arrastrando, y añadir puntos de tipo
     **Formulario** donde toque (p. ej. Satisfacción antes de la renovación).
5. **Formularios**: revisar los de serie (Onboarding inicial, Check-in
   semanal, Pre-optimización, Pre-renovación, Satisfacción) y adaptar
   preguntas con el editor (con vista previa). Vincular campos a datos del
   cliente donde aplique: objetivo, objetivos medibles por nombre, notas de
   satisfacción (programa/coach) — alimentan ficha y KPIs.
6. **Equipo**: los coaches se registran desde `/login` («Crea tu cuenta») y
   entran con rol coach automáticamente; el admin ajusta roles en Equipo.
   Configurar horarios de closers y vacaciones si aplica.

## Fase 3 — Verificación (antes de entregar)

1. Login con el admin y con un coach de prueba.
2. Crear un programa de test con fraccionado y estructura estándar.
3. Venta de prueba en modo test de Stripe (tarjeta `4242 4242 4242 4242`):
   el lead pasa a vendido, el cliente se crea con programa y periodo, y en
   Stripe aparece la suscripción con el intervalo correcto.
4. En la ficha del cliente: asignar coach, crear un objetivo medible,
   rellenar el primer control y pedir un formulario por link público
   (abrirlo en incógnito y responderlo).
5. Panel: los KPIs de coaching y (si hay deuda) «Cobros pendientes» pintan.
6. Borrar los datos de prueba y **entregar**: URL + credenciales del admin
   (que cambie la contraseña al entrar).

## Actualizaciones posteriores

> **Obsoleto.** Hoy un push a `main` despliega el pool, o sea **todos** los negocios a la
> vez, y las migraciones se aplican una vez, sobre la única base (`MIGRACIONES.md`). Lo
> que sigue es del modelo de instancias.

- Código: push a `main` despliega `enuno` y `demo`; las instancias manuales
  van con `bash scripts/deploy-instancia.sh enuno-<slug>`.
- Migraciones de BD: `supabase db push` en la principal; en las instancias,
  vía Management API registrando la versión en `supabase_migrations`
  (las contraseñas de BD de las instancias no se guardan).

<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

# Hay una app móvil que depende de este backend

**`../enuno-app`** — repo `github.com/albertodelviejos/enuno-app`, creado el 2026-08-03.
Es la app nativa de cliente en **Flutter**, y va a sustituir a la PWA de `/app`.

Habla **directamente con el mismo Supabase** que este proyecto y consume las mismas RPC, o
sea que un cambio aquí puede romperla **en silencio**. Y su ciclo de publicación es de días
(revisión de tienda), no de minutos como un deploy de Vercel: una versión rota se queda en
los móviles de la gente hasta que Apple aprueba la siguiente.

Mira si la app lo usa antes de tocar. **La lista comprobada contra el código de la app
es `supabase/tests/09_contrato_movil_test.sql`** (firmas de RPC, columnas y sus tipos,
RLS, buckets y realtime, cada assert con el fichero `.dart` que lo usa): si CI se pone rojo
ahí, has roto la app. En resumen:

- RPC: `my_branding`, `my_client_id`, `claim_client`, `complete_my_session`,
  `my_direct_thread`, `thread_member_names`, `update_my_profile`,
  `register_device_token`, `unregister_device_token`. Y `my_week_messages`,
  `my_unread_messages`, `my_accounts` y `set_active_account`: la versión actual de la
  app no las llama (dic-2026), pero puede haber versiones publicadas que sí; no se tocan.
- Esquema de `clients`, `client_sessions`, `exercises`, `set_logs`, `client_metrics`,
  `chat_threads`, `chat_thread_messages`, `chat_reads`, `meal_plans`, `meal_plan_days`,
  `meals`, `meal_alternatives`, `meal_logs`, `recipes`, `progress_photos`,
  `metric_defs`, `client_constraints`, `achievement_defs`, `client_achievements` y
  `app_versions` (versión mínima, la lee antes del login). Como con las RPC, la versión
  actual ya no lee `chat_messages`, `forms` ni `client_checkins`, pero alguna publicada
  puede hacerlo: no se tocan. (`session_exercises`, que figuraba aquí, no existe en
  ninguna migración.)
- Realtime: INSERT en `chat_thread_messages`, filtrado por `thread_id`.
- Config de auth: el OTP de 6 dígitos (`mailer_otp_length`) y `custom_access_token_hook`.
- Buckets `fotos-progreso` y `adjuntos-chat`.

**Regla práctica: añadir es seguro; cambiar y quitar, no.** Si hay que cambiar la firma de
una RPC que usa la app, crea una nueva y deja viva la vieja hasta que la versión antigua
deje de estar en la calle.

Detalle que la app da por hecho: el branding se resuelve **sin Host**, con `my_branding()`,
que comparte la función SQL `branding_for_account` con `branding_by_host()` — la vía que
usa la web en `src/lib/branding.ts`. Si tocas una, la otra cambia también: esa es la idea.

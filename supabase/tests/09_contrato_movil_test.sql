-- Contrato con la app móvil (../enuno-app, Flutter) — docs/AUDITORIA-2026-12-13.md A5
--
-- La app habla DIRECTAMENTE con este Supabase: no pasa por el Next.js. Un cambio de
-- esquema que compila y funciona en la web puede romperla en silencio, y su versión rota
-- se queda en los móviles hasta que la tienda apruebe la siguiente (días). Este test fija
-- lo que la app usa DE VERDAD —sacado de su código, lib/, el 13-dic-2026—, no lo que dice
-- su AGENTS.md (que está desfasado: lista RPC que ya no llama y le faltan otras).
--
-- Cada assert lleva al final el fichero de ../enuno-app/lib/ que lo necesita.
-- Si este test se pone rojo por un cambio tuyo: añadir es seguro; cambiar o quitar, no.
-- Crea la RPC o la columna nueva y deja viva la vieja hasta que la versión de la app que
-- la usa deje de estar en la calle (ver app_versions, abajo). Si la app deja de usar algo,
-- quítalo de aquí en el mismo PR que lo explique.
--
-- Qué NO cubre (no vive en la base, o no se puede comprobar con pgTAP):
--   · Auth: OTP de 6 dígitos (config.toml [auth.email] otp_length) y el login con
--     contraseña de la cuenta de revisión de tienda (login_screen.dart:127).
--   · Que Realtime entregue el INSERT: solo se comprueba la publicación.
--   · Las policies de storage por dentro: solo que existen para cada bucket.

begin;
select plan(259);

-- 1. RPC -------------------------------------------------------------------------------
-- La app las llama por nombre y con parámetros NOMBRADOS (PostgREST busca la función por
-- el nombre de sus argumentos), así que cuenta la firma entera: tipos y nombres.

-- my_client_id
select has_function('public', 'my_client_id', '{}'::name[], 'my_client_id() existe');  -- main.dart:112
select function_returns('public', 'my_client_id', '{}'::name[], 'uuid', 'my_client_id devuelve uuid');  -- main.dart:112
select ok(coalesce(has_function_privilege('authenticated', to_regprocedure('public.my_client_id()'), 'execute'), false),
  'authenticated ejecuta my_client_id');  -- main.dart:112

-- claim_client
select has_function('public', 'claim_client', '{}'::name[], 'claim_client() existe');  -- main.dart:113
select function_returns('public', 'claim_client', '{}'::name[], 'uuid', 'claim_client devuelve uuid');  -- main.dart:113
select ok(coalesce(has_function_privilege('authenticated', to_regprocedure('public.claim_client()'), 'execute'), false),
  'authenticated ejecuta claim_client');  -- main.dart:113

-- my_branding
select has_function('public', 'my_branding', '{}'::name[], 'my_branding() existe');  -- main.dart:114, branding.dart:44
select function_returns('public', 'my_branding', '{}'::name[], 'jsonb', 'my_branding devuelve jsonb');  -- main.dart:114, branding.dart:44
select ok(coalesce(has_function_privilege('authenticated', to_regprocedure('public.my_branding()'), 'execute'), false),
  'authenticated ejecuta my_branding');  -- main.dart:114, branding.dart:44

-- complete_my_session
select has_function('public', 'complete_my_session', array['uuid', 'text', 'integer', 'integer', 'text'], 'complete_my_session(uuid, text, integer, integer, text) existe');  -- plan_repo.dart:148, wod_repo.dart:216
select is(pg_get_function_identity_arguments(to_regprocedure('public.complete_my_session(uuid,text,integer,integer,text)')),
  'p_session uuid, p_status text, p_rpe integer, p_pain integer, p_feedback text',
  'complete_my_session: nombres de los parámetros');  -- plan_repo.dart:148, wod_repo.dart:216
select function_returns('public', 'complete_my_session', array['uuid', 'text', 'integer', 'integer', 'text'], 'void', 'complete_my_session devuelve void');  -- plan_repo.dart:148, wod_repo.dart:216
select ok(coalesce(has_function_privilege('authenticated', to_regprocedure('public.complete_my_session(uuid,text,integer,integer,text)'), 'execute'), false),
  'authenticated ejecuta complete_my_session');  -- plan_repo.dart:148, wod_repo.dart:216

-- my_direct_thread
select has_function('public', 'my_direct_thread', '{}'::name[], 'my_direct_thread() existe');  -- chat_repo.dart:98
select function_returns('public', 'my_direct_thread', '{}'::name[], 'uuid', 'my_direct_thread devuelve uuid');  -- chat_repo.dart:98
select ok(coalesce(has_function_privilege('authenticated', to_regprocedure('public.my_direct_thread()'), 'execute'), false),
  'authenticated ejecuta my_direct_thread');  -- chat_repo.dart:98

-- thread_member_names
select has_function('public', 'thread_member_names', array['uuid'], 'thread_member_names(uuid) existe');  -- chat_repo.dart:129
select is(pg_get_function_identity_arguments(to_regprocedure('public.thread_member_names(uuid)')),
  'p_thread uuid',
  'thread_member_names: nombres de los parámetros');  -- chat_repo.dart:129
select is(pg_get_function_result(to_regprocedure('public.thread_member_names(uuid)')),
  'TABLE(user_id uuid, name text)',
  'thread_member_names devuelve TABLE(user_id uuid, name text)');  -- chat_repo.dart:129
select ok(coalesce(has_function_privilege('authenticated', to_regprocedure('public.thread_member_names(uuid)'), 'execute'), false),
  'authenticated ejecuta thread_member_names');  -- chat_repo.dart:129

-- update_my_profile
select has_function('public', 'update_my_profile', array['text', 'text', 'text', 'text', 'boolean'], 'update_my_profile(text, text, text, text, boolean) existe');  -- perfil_screen.dart:74
select is(pg_get_function_identity_arguments(to_regprocedure('public.update_my_profile(text,text,text,text,boolean)')),
  'p_phone text, p_tax_name text, p_tax_id text, p_tax_address text, p_daily_reminder boolean',
  'update_my_profile: nombres de los parámetros');  -- perfil_screen.dart:74
select function_returns('public', 'update_my_profile', array['text', 'text', 'text', 'text', 'boolean'], 'void', 'update_my_profile devuelve void');  -- perfil_screen.dart:74
select ok(coalesce(has_function_privilege('authenticated', to_regprocedure('public.update_my_profile(text,text,text,text,boolean)'), 'execute'), false),
  'authenticated ejecuta update_my_profile');  -- perfil_screen.dart:74

-- register_device_token
select has_function('public', 'register_device_token', array['text', 'text', 'text', 'text'], 'register_device_token(text, text, text, text) existe');  -- push.dart:72
select is(pg_get_function_identity_arguments(to_regprocedure('public.register_device_token(text,text,text,text)')),
  'p_token text, p_plataforma text, p_modelo text, p_version_app text',
  'register_device_token: nombres de los parámetros');  -- push.dart:72
select function_returns('public', 'register_device_token', array['text', 'text', 'text', 'text'], 'void', 'register_device_token devuelve void');  -- push.dart:72
select ok(coalesce(has_function_privilege('authenticated', to_regprocedure('public.register_device_token(text,text,text,text)'), 'execute'), false),
  'authenticated ejecuta register_device_token');  -- push.dart:72

-- unregister_device_token
select has_function('public', 'unregister_device_token', array['text'], 'unregister_device_token(text) existe');  -- push.dart:91
select is(pg_get_function_identity_arguments(to_regprocedure('public.unregister_device_token(text)')),
  'p_token text',
  'unregister_device_token: nombres de los parámetros');  -- push.dart:91
select function_returns('public', 'unregister_device_token', array['text'], 'void', 'unregister_device_token devuelve void');  -- push.dart:91
select ok(coalesce(has_function_privilege('authenticated', to_regprocedure('public.unregister_device_token(text)'), 'execute'), false),
  'authenticated ejecuta unregister_device_token');  -- push.dart:91

-- 2. Tablas y columnas -----------------------------------------------------------------
-- has_column y no columns_are: añadir columnas es seguro, la app usa select('*').

-- clients
select has_table('public', 'clients', 'existe clients');  -- plan_repo.dart:68, perfil_screen.dart:53
select has_column('public', 'clients', 'id', 'clients.id');  -- plan_repo.dart:68 (filtro), perfil_screen.dart:55
select has_column('public', 'clients', 'full_name', 'clients.full_name');  -- plan_repo.dart:68, perfil_screen.dart:198
select has_column('public', 'clients', 'email', 'clients.email');  -- perfil_screen.dart:202
select has_column('public', 'clients', 'phone', 'clients.phone');  -- perfil_screen.dart:61
select has_column('public', 'clients', 'tax_name', 'clients.tax_name');  -- perfil_screen.dart:62
select has_column('public', 'clients', 'tax_id', 'clients.tax_id');  -- perfil_screen.dart:63
select has_column('public', 'clients', 'tax_address', 'clients.tax_address');  -- perfil_screen.dart:64
select has_column('public', 'clients', 'daily_reminder', 'clients.daily_reminder');  -- perfil_screen.dart:65
select has_column('public', 'clients', 'program', 'clients.program');  -- perfil_screen.dart:209
select has_column('public', 'clients', 'period_end', 'clients.period_end');  -- perfil_screen.dart:215

-- client_sessions
select has_table('public', 'client_sessions', 'existe client_sessions');  -- plan_repo.dart:72, wod_repo.dart:86-110, models.dart:46
select has_column('public', 'client_sessions', 'id', 'client_sessions.id');  -- models.dart:50, wod_repo.dart:88 (filtro)
select has_column('public', 'client_sessions', 'client_id', 'client_sessions.client_id');  -- plan_repo.dart:74, wod_repo.dart:89 (filtro)
select has_column('public', 'client_sessions', 'date', 'client_sessions.date');  -- models.dart:51, wod_repo.dart:96 (filtro y orden)
select has_column('public', 'client_sessions', 'title', 'client_sessions.title');  -- models.dart:52
select has_column('public', 'client_sessions', 'status', 'client_sessions.status');  -- models.dart:55, wod_repo.dart:104 (filtro 'pendiente')
select has_column('public', 'client_sessions', 'blocks', 'client_sessions.blocks');  -- models.dart:47
select has_column('public', 'client_sessions', 'tasks', 'client_sessions.tasks');  -- models.dart:48

-- exercises
select has_table('public', 'exercises', 'existe exercises');  -- plan_repo.dart:86, wod_repo.dart:120, progreso_repo.dart:257, models.dart:221
select has_column('public', 'exercises', 'id', 'exercises.id');  -- models.dart:222
select has_column('public', 'exercises', 'name', 'exercises.name');  -- models.dart:223, progreso_repo.dart:257
select has_column('public', 'exercises', 'video_url', 'exercises.video_url');  -- models.dart:224
select has_column('public', 'exercises', 'thumbnail_url', 'exercises.thumbnail_url');  -- models.dart:225

-- set_logs
select has_table('public', 'set_logs', 'existe set_logs');  -- wod_repo.dart:121-131 (lee), wod_repo.dart:195 (upsert), cola_series.dart:45
select has_column('public', 'set_logs', 'client_id', 'set_logs.client_id');  -- cola_series.dart:46, wod_repo.dart:127 (filtro)
select has_column('public', 'set_logs', 'session_id', 'set_logs.session_id');  -- cola_series.dart:47, models.dart:193
select has_column('public', 'set_logs', 'exercise_id', 'set_logs.exercise_id');  -- cola_series.dart:48, models.dart:194
select has_column('public', 'set_logs', 'block_index', 'set_logs.block_index');  -- cola_series.dart:49, models.dart:195
select has_column('public', 'set_logs', 'exercise_index', 'set_logs.exercise_index');  -- cola_series.dart:50, models.dart:196
select has_column('public', 'set_logs', 'set_no', 'set_logs.set_no');  -- cola_series.dart:51, models.dart:197
select has_column('public', 'set_logs', 'reps', 'set_logs.reps');  -- cola_series.dart:52, models.dart:198
select has_column('public', 'set_logs', 'weight', 'set_logs.weight');  -- cola_series.dart:53, models.dart:199
select has_column('public', 'set_logs', 'completed', 'set_logs.completed');  -- cola_series.dart:54, models.dart:200
select has_column('public', 'set_logs', 'created_at', 'set_logs.created_at');  -- wod_repo.dart:130 (orden)

-- chat_threads
select has_table('public', 'chat_threads', 'existe chat_threads');  -- chat_repo.dart:102
select has_column('public', 'chat_threads', 'id', 'chat_threads.id');  -- chat_repo.dart:26
select has_column('public', 'chat_threads', 'kind', 'chat_threads.kind');  -- chat_repo.dart:27
select has_column('public', 'chat_threads', 'title', 'chat_threads.title');  -- chat_repo.dart:23
select has_column('public', 'chat_threads', 'created_at', 'chat_threads.created_at');  -- chat_repo.dart:102 (orden)

-- chat_thread_messages
select has_table('public', 'chat_thread_messages', 'existe chat_thread_messages');  -- chat_repo.dart:115 (lee), :156 y :173 (inserta), :200 (realtime)
select has_column('public', 'chat_thread_messages', 'id', 'chat_thread_messages.id');  -- chat_repo.dart:58
select has_column('public', 'chat_thread_messages', 'thread_id', 'chat_thread_messages.thread_id');  -- chat_repo.dart:59, :117 (filtro), :206 (filtro realtime)
select has_column('public', 'chat_thread_messages', 'author_id', 'chat_thread_messages.author_id');  -- chat_repo.dart:60, :158
select has_column('public', 'chat_thread_messages', 'body', 'chat_thread_messages.body');  -- chat_repo.dart:61, :159
select has_column('public', 'chat_thread_messages', 'attachment_path', 'chat_thread_messages.attachment_path');  -- chat_repo.dart:62, :160
select has_column('public', 'chat_thread_messages', 'attachment_kind', 'chat_thread_messages.attachment_kind');  -- chat_repo.dart:63, :162
select has_column('public', 'chat_thread_messages', 'created_at', 'chat_thread_messages.created_at');  -- chat_repo.dart:64, :121 (orden)

-- chat_reads
select has_table('public', 'chat_reads', 'existe chat_reads');  -- chat_repo.dart:185 (upsert)
select has_column('public', 'chat_reads', 'thread_id', 'chat_reads.thread_id');  -- chat_repo.dart:187
select has_column('public', 'chat_reads', 'user_id', 'chat_reads.user_id');  -- chat_repo.dart:188
select has_column('public', 'chat_reads', 'last_read_at', 'chat_reads.last_read_at');  -- chat_repo.dart:189

-- meal_plans
select has_table('public', 'meal_plans', 'existe meal_plans');  -- nutricion_repo.dart:169
select has_column('public', 'meal_plans', 'id', 'meal_plans.id');  -- nutricion_repo.dart:26
select has_column('public', 'meal_plans', 'client_id', 'meal_plans.client_id');  -- nutricion_repo.dart:171 (filtro)
select has_column('public', 'meal_plans', 'active', 'meal_plans.active');  -- nutricion_repo.dart:172 (filtro)
select has_column('public', 'meal_plans', 'created_at', 'meal_plans.created_at');  -- nutricion_repo.dart:173 (orden)
select has_column('public', 'meal_plans', 'name', 'meal_plans.name');  -- nutricion_repo.dart:27
select has_column('public', 'meal_plans', 'notes', 'meal_plans.notes');  -- nutricion_repo.dart:28
select has_column('public', 'meal_plans', 'target_kcal', 'meal_plans.target_kcal');  -- nutricion_repo.dart:29
select has_column('public', 'meal_plans', 'target_protein_g', 'meal_plans.target_protein_g');  -- nutricion_repo.dart:30
select has_column('public', 'meal_plans', 'target_carbs_g', 'meal_plans.target_carbs_g');  -- nutricion_repo.dart:31
select has_column('public', 'meal_plans', 'target_fat_g', 'meal_plans.target_fat_g');  -- nutricion_repo.dart:32

-- meal_plan_days
select has_table('public', 'meal_plan_days', 'existe meal_plan_days');  -- nutricion_repo.dart:191
select has_column('public', 'meal_plan_days', 'id', 'meal_plan_days.id');  -- nutricion_repo.dart:47
select has_column('public', 'meal_plan_days', 'plan_id', 'meal_plan_days.plan_id');  -- nutricion_repo.dart:193 (filtro)
select has_column('public', 'meal_plan_days', 'day_index', 'meal_plan_days.day_index');  -- nutricion_repo.dart:45, :194 (orden)
select has_column('public', 'meal_plan_days', 'name', 'meal_plan_days.name');  -- nutricion_repo.dart:44

-- meals
select has_table('public', 'meals', 'existe meals');  -- nutricion_repo.dart:201
select has_column('public', 'meals', 'id', 'meals.id');  -- nutricion_repo.dart:79
select has_column('public', 'meals', 'day_id', 'meals.day_id');  -- nutricion_repo.dart:80, :201 (filtro)
select has_column('public', 'meals', 'slot', 'meals.slot');  -- nutricion_repo.dart:81
select has_column('public', 'meals', 'position', 'meals.position');  -- nutricion_repo.dart:82
select has_column('public', 'meals', 'recipe_id', 'meals.recipe_id');  -- nutricion_repo.dart:83
select has_column('public', 'meals', 'free_text', 'meals.free_text');  -- nutricion_repo.dart:84
select has_column('public', 'meals', 'notes', 'meals.notes');  -- nutricion_repo.dart:85

-- meal_alternatives
select has_table('public', 'meal_alternatives', 'existe meal_alternatives');  -- nutricion_repo.dart:209
select has_column('public', 'meal_alternatives', 'meal_id', 'meal_alternatives.meal_id');  -- nutricion_repo.dart:122, :211 (filtro)
select has_column('public', 'meal_alternatives', 'recipe_id', 'meal_alternatives.recipe_id');  -- nutricion_repo.dart:123
select has_column('public', 'meal_alternatives', 'note', 'meal_alternatives.note');  -- nutricion_repo.dart:124

-- recipes
select has_table('public', 'recipes', 'existe recipes');  -- nutricion_repo.dart:224
select has_column('public', 'recipes', 'id', 'recipes.id');  -- nutricion_repo.dart:103
select has_column('public', 'recipes', 'name', 'recipes.name');  -- nutricion_repo.dart:104
select has_column('public', 'recipes', 'description', 'recipes.description');  -- nutricion_repo.dart:105
select has_column('public', 'recipes', 'preparation', 'recipes.preparation');  -- nutricion_repo.dart:106

-- meal_logs
select has_table('public', 'meal_logs', 'existe meal_logs');  -- nutricion_repo.dart:235 (lee), :265 (borra), :271 (inserta)
select has_column('public', 'meal_logs', 'client_id', 'meal_logs.client_id');  -- nutricion_repo.dart:237, :272
select has_column('public', 'meal_logs', 'meal_id', 'meal_logs.meal_id');  -- nutricion_repo.dart:236, :273
select has_column('public', 'meal_logs', 'date', 'meal_logs.date');  -- nutricion_repo.dart:238, :274

-- progress_photos
select has_table('public', 'progress_photos', 'existe progress_photos');  -- progreso_repo.dart:145 (lee), :199 (inserta)
select has_column('public', 'progress_photos', 'id', 'progress_photos.id');  -- progreso_repo.dart:132
select has_column('public', 'progress_photos', 'client_id', 'progress_photos.client_id');  -- progreso_repo.dart:147 (filtro), :200
select has_column('public', 'progress_photos', 'path', 'progress_photos.path');  -- progreso_repo.dart:133, :201
select has_column('public', 'progress_photos', 'date', 'progress_photos.date');  -- progreso_repo.dart:134, :149 (orden)
select has_column('public', 'progress_photos', 'created_at', 'progress_photos.created_at');  -- progreso_repo.dart:150 (orden)

-- metric_defs
select has_table('public', 'metric_defs', 'existe metric_defs');  -- progreso_repo.dart:213
select has_column('public', 'metric_defs', 'id', 'metric_defs.id');  -- progreso_repo.dart:15
select has_column('public', 'metric_defs', 'name', 'metric_defs.name');  -- progreso_repo.dart:16, :213 (orden)
select has_column('public', 'metric_defs', 'unit', 'metric_defs.unit');  -- progreso_repo.dart:17

-- client_metrics
select has_table('public', 'client_metrics', 'existe client_metrics');  -- progreso_repo.dart:215 (lee), :280 (inserta)
select has_column('public', 'client_metrics', 'id', 'client_metrics.id');  -- progreso_repo.dart:38
select has_column('public', 'client_metrics', 'client_id', 'client_metrics.client_id');  -- progreso_repo.dart:217 (filtro), :281
select has_column('public', 'client_metrics', 'metric_id', 'client_metrics.metric_id');  -- progreso_repo.dart:39, :282
select has_column('public', 'client_metrics', 'date', 'client_metrics.date');  -- progreso_repo.dart:40, :283
select has_column('public', 'client_metrics', 'value', 'client_metrics.value');  -- progreso_repo.dart:41, :286

-- client_constraints
select has_table('public', 'client_constraints', 'existe client_constraints');  -- progreso_repo.dart:220
select has_column('public', 'client_constraints', 'client_id', 'client_constraints.client_id');  -- progreso_repo.dart:222 (filtro)
select has_column('public', 'client_constraints', 'active', 'client_constraints.active');  -- progreso_repo.dart:223 (filtro)
select has_column('public', 'client_constraints', 'kind', 'client_constraints.kind');  -- progreso_repo.dart:54
select has_column('public', 'client_constraints', 'note', 'client_constraints.note');  -- progreso_repo.dart:55
select has_column('public', 'client_constraints', 'exercise_id', 'client_constraints.exercise_id');  -- progreso_repo.dart:56

-- achievement_defs
select has_table('public', 'achievement_defs', 'existe achievement_defs');  -- progreso_repo.dart:224
select has_column('public', 'achievement_defs', 'id', 'achievement_defs.id');  -- progreso_repo.dart:83
select has_column('public', 'achievement_defs', 'title', 'achievement_defs.title');  -- progreso_repo.dart:84
select has_column('public', 'achievement_defs', 'description', 'achievement_defs.description');  -- progreso_repo.dart:85
select has_column('public', 'achievement_defs', 'icon', 'achievement_defs.icon');  -- progreso_repo.dart:86
select has_column('public', 'achievement_defs', 'position', 'achievement_defs.position');  -- progreso_repo.dart:224 (orden)

-- client_achievements
select has_table('public', 'client_achievements', 'existe client_achievements');  -- progreso_repo.dart:225
select has_column('public', 'client_achievements', 'client_id', 'client_achievements.client_id');  -- progreso_repo.dart:225 (filtro)
select has_column('public', 'client_achievements', 'achievement_id', 'client_achievements.achievement_id');  -- progreso_repo.dart:243

-- 3. Tipos de los que depende el cast de Dart -------------------------------------------
-- `as String` sobre un uuid que pase a bigint (o al revés), una fecha que pase a
-- timestamptz (la app filtra y compara 'YYYY-MM-DD' como texto), un jsonb que pase a text…
-- Compila en la web y revienta en el móvil. Solo están los que la app castea o compara.

select col_type_is('public', 'clients', 'id', 'uuid', 'clients.id es uuid');  -- main.dart:139 (`as String?`)
select col_type_is('public', 'clients', 'daily_reminder', 'boolean', 'clients.daily_reminder es boolean');  -- perfil_screen.dart:65 (`as bool?`)
select col_type_is('public', 'clients', 'period_end', 'date', 'clients.period_end es date');  -- perfil_screen.dart:215 (`as String?`)
select col_type_is('public', 'client_sessions', 'id', 'uuid', 'client_sessions.id es uuid');  -- models.dart:50 (`as String`)
select col_type_is('public', 'client_sessions', 'date', 'date', 'client_sessions.date es date');  -- models.dart:51, wod_repo.dart:96 ('YYYY-MM-DD')
select col_type_is('public', 'client_sessions', 'status', 'text', 'client_sessions.status es text');  -- models.dart:55, wod_repo.dart:104
select col_type_is('public', 'client_sessions', 'blocks', 'jsonb', 'client_sessions.blocks es jsonb');  -- models.dart:56 (`is List`)
select col_type_is('public', 'client_sessions', 'tasks', 'jsonb', 'client_sessions.tasks es jsonb');  -- models.dart:62 (`is List`)
select col_type_is('public', 'exercises', 'id', 'bigint', 'exercises.id es bigint');  -- models.dart:222 (`as num`)
select col_type_is('public', 'set_logs', 'session_id', 'uuid', 'set_logs.session_id es uuid');  -- models.dart:193 (`as String`)
select col_type_is('public', 'set_logs', 'exercise_id', 'bigint', 'set_logs.exercise_id es bigint');  -- models.dart:194 (`as num?`)
select col_type_is('public', 'set_logs', 'completed', 'boolean', 'set_logs.completed es boolean');  -- models.dart:200 (`as bool?`)
select col_type_is('public', 'chat_threads', 'id', 'uuid', 'chat_threads.id es uuid');  -- chat_repo.dart:26 (`as String`)
select col_type_is('public', 'chat_thread_messages', 'id', 'bigint', 'chat_thread_messages.id es bigint');  -- chat_repo.dart:58 (`as num`)
select col_type_is('public', 'chat_thread_messages', 'thread_id', 'uuid', 'chat_thread_messages.thread_id es uuid');  -- chat_repo.dart:59 (`as String`)
select col_type_is('public', 'chat_thread_messages', 'attachment_kind', 'text', 'chat_thread_messages.attachment_kind es text');  -- chat_repo.dart:162 ('imagen')
select col_type_is('public', 'meal_plans', 'id', 'uuid', 'meal_plans.id es uuid');  -- nutricion_repo.dart:26 (`as String`)
select col_type_is('public', 'meal_plans', 'active', 'boolean', 'meal_plans.active es boolean');  -- nutricion_repo.dart:172 (eq true)
select col_type_is('public', 'meal_plan_days', 'id', 'uuid', 'meal_plan_days.id es uuid');  -- nutricion_repo.dart:47 (`as String`)
select col_type_is('public', 'meals', 'id', 'uuid', 'meals.id es uuid');  -- nutricion_repo.dart:79 (`as String`)
select col_type_is('public', 'meals', 'day_id', 'uuid', 'meals.day_id es uuid');  -- nutricion_repo.dart:80 (`as String`)
select col_type_is('public', 'meals', 'recipe_id', 'uuid', 'meals.recipe_id es uuid');  -- nutricion_repo.dart:83 (`as String?`)
select col_type_is('public', 'meal_alternatives', 'meal_id', 'uuid', 'meal_alternatives.meal_id es uuid');  -- nutricion_repo.dart:122 (`as String`)
select col_type_is('public', 'meal_alternatives', 'recipe_id', 'uuid', 'meal_alternatives.recipe_id es uuid');  -- nutricion_repo.dart:123 (`as String`)
select col_type_is('public', 'recipes', 'id', 'uuid', 'recipes.id es uuid');  -- nutricion_repo.dart:103 (`as String`)
select col_type_is('public', 'meal_logs', 'meal_id', 'uuid', 'meal_logs.meal_id es uuid');  -- nutricion_repo.dart:247 (`as String`)
select col_type_is('public', 'meal_logs', 'date', 'date', 'meal_logs.date es date');  -- nutricion_repo.dart:238 ('YYYY-MM-DD')
select col_type_is('public', 'progress_photos', 'id', 'uuid', 'progress_photos.id es uuid');  -- progreso_repo.dart:132 (`as String`)
select col_type_is('public', 'progress_photos', 'date', 'date', 'progress_photos.date es date');  -- progreso_repo.dart:134 ('YYYY-MM-DD')
select col_type_is('public', 'metric_defs', 'id', 'bigint', 'metric_defs.id es bigint');  -- progreso_repo.dart:15 (`as num`)
select col_type_is('public', 'client_metrics', 'id', 'bigint', 'client_metrics.id es bigint');  -- progreso_repo.dart:38 (`as num`)
select col_type_is('public', 'client_metrics', 'metric_id', 'bigint', 'client_metrics.metric_id es bigint');  -- progreso_repo.dart:39 (`as num`)
select col_type_is('public', 'client_metrics', 'date', 'date', 'client_metrics.date es date');  -- progreso_repo.dart:40, :283 ('YYYY-MM-DD')
select col_type_is('public', 'client_constraints', 'exercise_id', 'bigint', 'client_constraints.exercise_id es bigint');  -- progreso_repo.dart:56 (`as num?`)
select col_type_is('public', 'achievement_defs', 'id', 'text', 'achievement_defs.id es text');  -- progreso_repo.dart:83 (`as String`)
select col_type_is('public', 'client_achievements', 'achievement_id', 'text', 'client_achievements.achievement_id es text');  -- progreso_repo.dart:243 (`as String`)

-- 4. RLS activada en todas las tablas que lee o escribe ---------------------------------
-- La app no filtra por negocio: confía en que la RLS lo haga (plan_repo.dart:28-29).

select ok(coalesce((select relrowsecurity from pg_class where oid = to_regclass('public.clients')), false),
  'RLS activada en clients');  -- plan_repo.dart:68, perfil_screen.dart:53
select ok(coalesce((select relrowsecurity from pg_class where oid = to_regclass('public.client_sessions')), false),
  'RLS activada en client_sessions');  -- plan_repo.dart:72, wod_repo.dart:86-110, models.dart:46
select ok(coalesce((select relrowsecurity from pg_class where oid = to_regclass('public.exercises')), false),
  'RLS activada en exercises');  -- plan_repo.dart:86, wod_repo.dart:120, progreso_repo.dart:257, models.dart:221
select ok(coalesce((select relrowsecurity from pg_class where oid = to_regclass('public.set_logs')), false),
  'RLS activada en set_logs');  -- wod_repo.dart:121-131 (lee), wod_repo.dart:195 (upsert), cola_series.dart:45
select ok(coalesce((select relrowsecurity from pg_class where oid = to_regclass('public.chat_threads')), false),
  'RLS activada en chat_threads');  -- chat_repo.dart:102
select ok(coalesce((select relrowsecurity from pg_class where oid = to_regclass('public.chat_thread_messages')), false),
  'RLS activada en chat_thread_messages');  -- chat_repo.dart:115 (lee), :156 y :173 (inserta), :200 (realtime)
select ok(coalesce((select relrowsecurity from pg_class where oid = to_regclass('public.chat_reads')), false),
  'RLS activada en chat_reads');  -- chat_repo.dart:185 (upsert)
select ok(coalesce((select relrowsecurity from pg_class where oid = to_regclass('public.meal_plans')), false),
  'RLS activada en meal_plans');  -- nutricion_repo.dart:169
select ok(coalesce((select relrowsecurity from pg_class where oid = to_regclass('public.meal_plan_days')), false),
  'RLS activada en meal_plan_days');  -- nutricion_repo.dart:191
select ok(coalesce((select relrowsecurity from pg_class where oid = to_regclass('public.meals')), false),
  'RLS activada en meals');  -- nutricion_repo.dart:201
select ok(coalesce((select relrowsecurity from pg_class where oid = to_regclass('public.meal_alternatives')), false),
  'RLS activada en meal_alternatives');  -- nutricion_repo.dart:209
select ok(coalesce((select relrowsecurity from pg_class where oid = to_regclass('public.recipes')), false),
  'RLS activada en recipes');  -- nutricion_repo.dart:224
select ok(coalesce((select relrowsecurity from pg_class where oid = to_regclass('public.meal_logs')), false),
  'RLS activada en meal_logs');  -- nutricion_repo.dart:235 (lee), :265 (borra), :271 (inserta)
select ok(coalesce((select relrowsecurity from pg_class where oid = to_regclass('public.progress_photos')), false),
  'RLS activada en progress_photos');  -- progreso_repo.dart:145 (lee), :199 (inserta)
select ok(coalesce((select relrowsecurity from pg_class where oid = to_regclass('public.metric_defs')), false),
  'RLS activada en metric_defs');  -- progreso_repo.dart:213
select ok(coalesce((select relrowsecurity from pg_class where oid = to_regclass('public.client_metrics')), false),
  'RLS activada en client_metrics');  -- progreso_repo.dart:215 (lee), :280 (inserta)
select ok(coalesce((select relrowsecurity from pg_class where oid = to_regclass('public.client_constraints')), false),
  'RLS activada en client_constraints');  -- progreso_repo.dart:220
select ok(coalesce((select relrowsecurity from pg_class where oid = to_regclass('public.achievement_defs')), false),
  'RLS activada en achievement_defs');  -- progreso_repo.dart:224
select ok(coalesce((select relrowsecurity from pg_class where oid = to_regclass('public.client_achievements')), false),
  'RLS activada en client_achievements');  -- progreso_repo.dart:225

-- 5. Permisos de tabla para authenticated ----------------------------------------------
-- Si alguien hace `revoke … from authenticated` en una de estas (como se hizo con
-- stripe_events o onboarding_links), la app se queda sin poder leer o escribir. El array
-- resultante son las tablas a las que les falta el permiso: tiene que salir vacío.

select is(
  array(select t from unnest(array['clients', 'client_sessions', 'exercises', 'set_logs', 'chat_threads', 'chat_thread_messages', 'chat_reads', 'meal_plans', 'meal_plan_days', 'meals', 'meal_alternatives', 'recipes', 'meal_logs', 'progress_photos', 'metric_defs', 'client_metrics', 'client_constraints', 'achievement_defs', 'client_achievements']) t
         where not coalesce(has_table_privilege('authenticated', to_regclass('public.' || t), 'select'), false)),
  '{}'::text[],
  'authenticated tiene SELECT en las tablas que la app lee');  -- todos los repos de lib/

select is(
  array(select t from unnest(array['set_logs', 'chat_thread_messages', 'chat_reads', 'meal_logs', 'progress_photos', 'client_metrics']) t
         where not coalesce(has_table_privilege('authenticated', to_regclass('public.' || t), 'insert'), false)),
  '{}'::text[],
  'authenticated tiene INSERT en las tablas que la app escribe');  -- wod_repo.dart:195, chat_repo.dart:156/:173/:185, nutricion_repo.dart:271, progreso_repo.dart:199/:280

select is(
  array(select t from unnest(array['set_logs', 'chat_reads']) t
         where not coalesce(has_table_privilege('authenticated', to_regclass('public.' || t), 'update'), false)),
  '{}'::text[],
  'authenticated tiene UPDATE en las tablas que la app escribe');  -- upserts: wod_repo.dart:195, chat_repo.dart:185

select is(
  array(select t from unnest(array['meal_logs']) t
         where not coalesce(has_table_privilege('authenticated', to_regclass('public.' || t), 'delete'), false)),
  '{}'::text[],
  'authenticated tiene DELETE en las tablas que la app escribe');  -- nutricion_repo.dart:265

-- 6. Claves de conflicto de los upsert ----------------------------------------------------
-- onConflict necesita un índice único sobre EXACTAMENTE esas columnas; sin él, PostgREST
-- devuelve 42P10 y la cola offline de series no sube nunca (cola_series.dart:73).

select ok(exists (
  select 1 from pg_index i
   where i.indrelid = to_regclass('public.set_logs') and i.indisunique and i.indpred is null
     and array(select a.attname::text from pg_attribute a
                where a.attrelid = i.indrelid and a.attnum = any (i.indkey)
                order by 1) = array['block_index', 'exercise_index', 'session_id', 'set_no']::text[]),
  'set_logs tiene índice único en (block_index, exercise_index, session_id, set_no)');  -- wod_repo.dart:195-198, cola_series.dart:73
select ok(exists (
  select 1 from pg_index i
   where i.indrelid = to_regclass('public.chat_reads') and i.indisunique and i.indpred is null
     and array(select a.attname::text from pg_attribute a
                where a.attrelid = i.indrelid and a.attnum = any (i.indkey)
                order by 1) = array['thread_id', 'user_id']::text[]),
  'chat_reads tiene índice único en (thread_id, user_id)');  -- chat_repo.dart:191

-- 7. Realtime -----------------------------------------------------------------------------
-- Canal 'hilo-<id>': postgres_changes INSERT en public.chat_thread_messages filtrado por
-- thread_id. Sin la tabla en la publicación, el chat deja de llegar en vivo y no falla nada.

select ok(exists (select 1 from pg_publication_tables
                   where pubname = 'supabase_realtime' and schemaname = 'public'
                     and tablename = 'chat_thread_messages'),
  'chat_thread_messages está en la publicación supabase_realtime');  -- chat_repo.dart:199-211

-- 8. Storage ------------------------------------------------------------------------------
-- Los dos buckets los crean las migraciones (20260716000203 y 20260716000504). La app sube a
-- '<carpeta>/<ms>-<nombre>' y lee con URL firmada; las policies cuelgan de la carpeta.

-- fotos-progreso: carpeta = client_id
select ok(exists (select 1 from storage.buckets where id = 'fotos-progreso' and not public),
  'existe el bucket privado fotos-progreso');  -- progreso_repo.dart:166 (firma), :193 (sube)
select ok(exists (select 1 from pg_policies
                   where schemaname = 'storage' and tablename = 'objects'
                     and cmd = 'SELECT' and 'authenticated' = any (roles)
                     and qual like '%fotos-progreso%'),
  'authenticated puede leer (firmar) en fotos-progreso');  -- progreso_repo.dart:166 (firma), :193 (sube)
select ok(exists (select 1 from pg_policies
                   where schemaname = 'storage' and tablename = 'objects'
                     and cmd = 'INSERT' and 'authenticated' = any (roles)
                     and with_check like '%fotos-progreso%'),
  'authenticated puede subir a fotos-progreso');  -- progreso_repo.dart:166 (firma), :193 (sube)

-- adjuntos-chat: carpeta = thread_id
select ok(exists (select 1 from storage.buckets where id = 'adjuntos-chat' and not public),
  'existe el bucket privado adjuntos-chat');  -- chat_repo.dart:149 (sube), :221 (firma)
select ok(exists (select 1 from pg_policies
                   where schemaname = 'storage' and tablename = 'objects'
                     and cmd = 'SELECT' and 'authenticated' = any (roles)
                     and qual like '%adjuntos-chat%'),
  'authenticated puede leer (firmar) en adjuntos-chat');  -- chat_repo.dart:149 (sube), :221 (firma)
select ok(exists (select 1 from pg_policies
                   where schemaname = 'storage' and tablename = 'objects'
                     and cmd = 'INSERT' and 'authenticated' = any (roles)
                     and with_check like '%adjuntos-chat%'),
  'authenticated puede subir a adjuntos-chat');  -- chat_repo.dart:149 (sube), :221 (firma)

-- Los dos buckets reciben las fotos de la app con el content-type que pone _tipoPor. Si el
-- bucket tiene lista blanca de MIME (20261213220708), esos cuatro tienen que estar en ella;
-- NULL es sin lista, todo vale.
select ok(
  (select allowed_mime_types is null
          or allowed_mime_types @> array['image/jpeg', 'image/png', 'image/webp', 'image/heic']
     from storage.buckets where id = 'fotos-progreso'),
  'fotos-progreso acepta los cuatro tipos con los que sube la app');  -- subir_imagen.dart:90, :98-104; progreso_repo.dart:191
select ok(
  (select allowed_mime_types is null
          or allowed_mime_types @> array['image/jpeg', 'image/png', 'image/webp', 'image/heic']
     from storage.buckets where id = 'adjuntos-chat'),
  'adjuntos-chat acepta los cuatro tipos con los que sube la app');  -- subir_imagen.dart:90, :98-104; chat_repo.dart:147

-- 9. Versión mínima (kill switch) — 20261213202629_contrato_movil.sql -----------------
-- Todavía no la lee la app: este bloque fija lo que tendrá que poder leer, y antes del
-- login, o sea como anon. Tabla global (sin account_id): el meta-test 00 no la mira.

select has_table('public', 'app_versions', 'existe app_versions');  -- 20261213202629_contrato_movil.sql (la app aún no la usa)
select has_column('public', 'app_versions', 'platform', 'app_versions.platform');  -- 20261213202629_contrato_movil.sql (la app aún no la usa)
select has_column('public', 'app_versions', 'min_supported', 'app_versions.min_supported');  -- 20261213202629_contrato_movil.sql (la app aún no la usa)
select has_column('public', 'app_versions', 'latest', 'app_versions.latest');  -- 20261213202629_contrato_movil.sql (la app aún no la usa)
select has_column('public', 'app_versions', 'updated_at', 'app_versions.updated_at');  -- 20261213202629_contrato_movil.sql (la app aún no la usa)
select col_is_pk('public', 'app_versions', 'platform', 'una fila por plataforma');  -- 20261213202629_contrato_movil.sql (la app aún no la usa)
select ok(coalesce((select relrowsecurity from pg_class where oid = to_regclass('public.app_versions')), false),
  'RLS activada en app_versions');  -- 20261213202629_contrato_movil.sql (la app aún no la usa)
select is(
  (select count(*)::int from pg_policies
    where schemaname = 'public' and tablename = 'app_versions' and cmd <> 'SELECT'),
  0, 'app_versions no tiene policies de escritura');  -- 20261213202629_contrato_movil.sql (la app aún no la usa)
select ok(
  has_table_privilege('anon', 'public.app_versions', 'select')
  and has_table_privilege('authenticated', 'public.app_versions', 'select'),
  'anon y authenticated pueden leer app_versions');  -- 20261213202629_contrato_movil.sql (la app aún no la usa)
select ok(
  not has_table_privilege('anon', 'public.app_versions', 'insert, update, delete, truncate')
  and not has_table_privilege('authenticated', 'public.app_versions', 'insert, update, delete, truncate'),
  'ni anon ni authenticated pueden escribir app_versions');  -- 20261213202629_contrato_movil.sql (la app aún no la usa)
select is(
  array(select platform || ':' || min_supported from public.app_versions order by 1),
  array['android:0.0.0', 'ios:0.0.0'],
  'la semilla no bloquea a nadie (min_supported 0.0.0 en las dos plataformas)');  -- 20261213202629_contrato_movil.sql (la app aún no la usa)
select throws_ok(
  $$ update public.app_versions set min_supported = '9.0.0' where platform = 'ios' $$,
  '23514', null,
  'min_supported no puede superar a latest (dejaría fuera a todos sin versión a la que ir)');  -- 20261213202629_contrato_movil.sql (la app aún no la usa)
select throws_ok(
  $$ update public.app_versions set latest = '2.0' where platform = 'ios' $$,
  '23514', null,
  'las versiones son x.y.z');  -- 20261213202629_contrato_movil.sql (la app aún no la usa)
update public.app_versions set latest = '1.10.0' where platform = 'android';
select is((select updated_at from public.app_versions where platform = 'android'), now(),
  'updated_at lo pone el servidor al cambiar la fila');  -- 20261213202629_contrato_movil.sql (la app aún no la usa)
select lives_ok(
  $$ update public.app_versions set min_supported = '1.9.0' where platform = 'android' $$,
  'la comparación es numérica por componentes: 1.9.0 <= 1.10.0');  -- 20261213202629_contrato_movil.sql (la app aún no la usa)

-- 10. Lo que hace un cliente desde la app, de punta a punta ----------------------------
-- Los apartados de arriba miran la forma; estos miran que las policies dejan hacer a un
-- cliente lo que la app hace. Si alguien endurece una policy y se lleva por delante la
-- escritura del cliente, la web del coach sigue igual y solo se rompe el móvil.

-- Fixtures ---------------------------------------------------------------------------
set local session_replication_role = 'replica';

insert into public.accounts (id, name, slug) values
  ('c9000000-0000-0000-0000-000000000001', 'Contrato móvil', 'contratomovil');

insert into auth.users (id, email) values
  ('c9a00000-0000-0000-0000-00000000000a', 'cliente@contrato.test');

insert into public.clients (id, account_id, full_name, email, user_id) values
  ('c9c00000-0000-0000-0000-000000000001', 'c9000000-0000-0000-0000-000000000001',
   'Cliente App', 'cliente@contrato.test', 'c9a00000-0000-0000-0000-00000000000a');

insert into public.client_sessions (id, account_id, client_id, date, title) values
  ('c9500000-0000-0000-0000-000000000001', 'c9000000-0000-0000-0000-000000000001',
   'c9c00000-0000-0000-0000-000000000001', current_date, 'Pierna');

set local session_replication_role = 'origin';

-- Antes del login (anon) --------------------------------------------------------------
set local role anon;

select is((select count(*)::int from public.app_versions), 2,
  'anon lee la versión mínima de las dos plataformas');  -- 20261213202629_contrato_movil.sql (la app aún no la usa)
select throws_ok(
  $$ update public.app_versions set min_supported = '0.0.1' $$,
  '42501', null,
  'anon no puede tocar el interruptor');  -- 20261213202629_contrato_movil.sql (la app aún no la usa)

-- Cliente con sesión, como lo deja el login por OTP --------------------------------------
set local role authenticated;
set local request.jwt.claims to
  '{"sub":"c9a00000-0000-0000-0000-00000000000a","account_id":"c9000000-0000-0000-0000-000000000001","role":"authenticated"}';

select is(public.my_client_id(), 'c9c00000-0000-0000-0000-000000000001'::uuid,
  'my_client_id() devuelve la ficha del cliente');  -- main.dart:112
select ok(public.my_branding() ?& array['account_id', 'name', 'logo', 'color'],
  'my_branding() trae las cuatro claves que lee la app');  -- branding.dart:31-36

-- la cola offline sube con este upsert, tal cual lo genera PostgREST (wod_repo.dart:195)
select lives_ok($$
  insert into public.set_logs (client_id, session_id, exercise_id, block_index, exercise_index,
                               set_no, reps, weight, completed)
  values ('c9c00000-0000-0000-0000-000000000001', 'c9500000-0000-0000-0000-000000000001',
          null, 0, 0, 1, 8, 40, true)
  on conflict (session_id, block_index, exercise_index, set_no) do update
    set client_id = excluded.client_id, session_id = excluded.session_id,
        exercise_id = excluded.exercise_id, block_index = excluded.block_index,
        exercise_index = excluded.exercise_index, set_no = excluded.set_no,
        reps = excluded.reps, weight = excluded.weight, completed = excluded.completed
$$, 'el cliente sube una serie con el upsert de la app (insert)');  -- wod_repo.dart:195-198, cola_series.dart:45-55
select lives_ok($$
  insert into public.set_logs (client_id, session_id, exercise_id, block_index, exercise_index,
                               set_no, reps, weight, completed)
  values ('c9c00000-0000-0000-0000-000000000001', 'c9500000-0000-0000-0000-000000000001',
          null, 0, 0, 1, 10, 40, true)
  on conflict (session_id, block_index, exercise_index, set_no) do update
    set client_id = excluded.client_id, session_id = excluded.session_id,
        exercise_id = excluded.exercise_id, block_index = excluded.block_index,
        exercise_index = excluded.exercise_index, set_no = excluded.set_no,
        reps = excluded.reps, weight = excluded.weight, completed = excluded.completed
$$, 'el cliente sube una serie con el upsert de la app (conflicto: update)');  -- wod_repo.dart:195-198, cola_series.dart:45-55
select is(
  (select reps from public.set_logs
    where session_id = 'c9500000-0000-0000-0000-000000000001' and set_no = 1),
  10, 'y la segunda subida corrige la misma serie');  -- cola_series.dart:37-43

select lives_ok(
  $$ select public.complete_my_session('c9500000-0000-0000-0000-000000000001',
                                      'completada', 7, 0, 'bien') $$,
  'el cliente cierra su entreno');  -- wod_repo.dart:216
select is(
  (select status from public.client_sessions where id = 'c9500000-0000-0000-0000-000000000001'),
  'completada', 'y la sesión queda completada');  -- models.dart:15-19

select isnt(public.my_direct_thread(), null, 'my_direct_thread() da el hilo con el coach');  -- chat_repo.dart:98
select lives_ok(
  $$ insert into public.chat_thread_messages (thread_id, author_id, body, attachment_path, attachment_kind)
     values (public.my_direct_thread(), 'c9a00000-0000-0000-0000-00000000000a',
             '', public.my_direct_thread() || '/1-foto.jpg', 'imagen') $$,
  'el cliente manda una imagen al chat (attachment_kind = imagen)');  -- chat_repo.dart:156-163
select lives_ok(
  $$ insert into public.chat_reads (thread_id, user_id, last_read_at)
     values (public.my_direct_thread(), 'c9a00000-0000-0000-0000-00000000000a', now())
     on conflict (thread_id, user_id) do update
       set thread_id = excluded.thread_id, user_id = excluded.user_id,
           last_read_at = excluded.last_read_at $$,
  'el cliente marca el hilo como leído');  -- chat_repo.dart:185-192
select lives_ok(
  $$ insert into public.progress_photos (client_id, path)
     values ('c9c00000-0000-0000-0000-000000000001',
             'c9c00000-0000-0000-0000-000000000001/1-foto.jpg') $$,
  'el cliente registra una foto de progreso');  -- progreso_repo.dart:199-202

select throws_ok(
  $$ update public.app_versions set min_supported = '0.0.1' $$,
  '42501', null,
  'un cliente tampoco puede tocar el interruptor');  -- 20261213202629_contrato_movil.sql (la app aún no la usa)

-- Nutrición: un plan con una comida para el cliente. Desde 20261213220708 las policies de
-- meal_logs comprueban que la comida es de un plan suyo.
reset role;
set local session_replication_role = 'replica';

insert into public.meal_plans (id, account_id, client_id, name) values
  ('c9710000-0000-0000-0000-000000000001', 'c9000000-0000-0000-0000-000000000001',
   'c9c00000-0000-0000-0000-000000000001', 'Plan App');
insert into public.meal_plan_days (id, account_id, plan_id, day_index) values
  ('c9720000-0000-0000-0000-000000000001', 'c9000000-0000-0000-0000-000000000001',
   'c9710000-0000-0000-0000-000000000001', 1);
insert into public.meals (id, account_id, day_id, slot) values
  ('c9730000-0000-0000-0000-000000000001', 'c9000000-0000-0000-0000-000000000001',
   'c9720000-0000-0000-0000-000000000001', 'comida');

set local session_replication_role = 'origin';
set local role authenticated;

-- marcar y desmarcar una comida es insert y delete, nunca update
select lives_ok(
  $$ insert into public.meal_logs (client_id, meal_id, date)
     values ('c9c00000-0000-0000-0000-000000000001', 'c9730000-0000-0000-0000-000000000001',
             current_date) $$,
  'el cliente marca una comida de su plan');  -- nutricion_repo.dart:271-275
select is(
  (select count(*)::int from public.meal_logs
    where client_id = 'c9c00000-0000-0000-0000-000000000001'
      and meal_id = 'c9730000-0000-0000-0000-000000000001' and date = current_date),
  1, 'y la ve marcada');  -- nutricion_repo.dart:235
select lives_ok(
  $$ delete from public.meal_logs
      where client_id = 'c9c00000-0000-0000-0000-000000000001'
        and meal_id = 'c9730000-0000-0000-0000-000000000001' and date = current_date $$,
  'el cliente la desmarca');  -- nutricion_repo.dart:264-269
select is(
  (select count(*)::int from public.meal_logs
    where client_id = 'c9c00000-0000-0000-0000-000000000001'
      and meal_id = 'c9730000-0000-0000-0000-000000000001'),
  0, 'y deja de estar marcada');  -- nutricion_repo.dart:264-269

-- Push: alta del token al entrar y baja al cerrar sesión, con los parámetros de la app
select lives_ok(
  $$ select public.register_device_token('tok-contrato-movil', 'ios', '', '') $$,
  'el cliente registra su token de push');  -- push.dart:72-77
select is(
  (select count(*)::int from public.device_tokens where token = 'tok-contrato-movil'),
  1, 'y el token queda guardado a su nombre');  -- push.dart:72-77
select lives_ok(
  $$ select public.unregister_device_token('tok-contrato-movil') $$,
  'el cliente da de baja su token');  -- push.dart:91
select is(
  (select count(*)::int from public.device_tokens where token = 'tok-contrato-movil'),
  0, 'y el token desaparece');  -- push.dart:91

select * from finish();
rollback;

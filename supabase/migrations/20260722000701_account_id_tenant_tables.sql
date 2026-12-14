-- Multi-tenant Fase 1 — account_id en todas las tablas tenant (denormalizado)
-- Añade account_id (nullable de momento; pasa a NOT NULL en Fase 4 tras el ETL) +
-- índice a cada tabla de negocio. profiles y clients ya lo recibieron en la migración
-- 20260722000700. Quedan FUERA por ser globales: exercises y foods (account_id nullable
-- en la migración 20260722000702, con null = catálogo base compartido) y role_tabs
-- (config de navegación de la app, no dato de negocio de un coach).
-- La array de abajo es la lista canónica de tablas tenant: si añades una tabla nueva de
-- negocio, va aquí Y el meta-test estructural (pgTAP) fallará hasta que tenga account_id.

do $$
declare
  t text;
  tenant_tables text[] := array[
    'achievement_defs',
    'ai_rules',
    'appointments',
    'booking_settings',
    'calendly_settings',
    'chat_broadcasts',
    'chat_messages',
    'chat_reads',
    'chat_thread_messages',
    'chat_threads',
    'checkin_goal_values',
    'client_achievements',
    'client_checkins',
    'client_constraints',
    'client_goals',
    'client_metrics',
    'client_programs',
    'client_resources',
    'client_sessions',
    'closer_schedules',
    'community_posts',
    'content_ideas',
    'content_pieces',
    'content_weeks',
    'contracts',
    'course_lessons',
    'courses',
    'expenses',
    'form_requests',
    'form_submissions',
    'forms',
    'google_tokens',
    'group_sessions',
    'impersonations',
    'internal_resources',
    'invoices',
    'landing_config',
    'leads',
    'meal_alternatives',
    'meal_logs',
    'meal_plan_days',
    'meal_plans',
    'meals',
    'meeting_cases',
    'meetings',
    'member_terms',
    'message_templates',
    'metric_defs',
    'notifications',
    'pack_uses',
    'payment_failures',
    'payments',
    'personal_boards',
    'plan_checkpoints',
    'plans',
    'program_message_sends',
    'program_messages',
    'program_sessions',
    'programs',
    'progress_photos',
    'push_subscriptions',
    'recipe_ingredients',
    'recipes',
    'referral_settings',
    'routine_templates',
    'session_bookings',
    'session_packs',
    'session_waitlist',
    'set_logs',
    'success_stories',
    'tasks',
    'team_invoices',
    'vacations'
  ];
begin
  foreach t in array tenant_tables loop
    execute format(
      'alter table public.%I add column account_id uuid references public.accounts (id) on delete cascade',
      t
    );
    execute format(
      'create index %I on public.%I (account_id)',
      t || '_account_id_idx', t
    );
  end loop;
end $$;

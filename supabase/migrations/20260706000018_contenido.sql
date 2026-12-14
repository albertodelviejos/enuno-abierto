-- P3 CNT/ADS: contenido orgánico y anuncios

-- CNT-01: semanas temáticas
create table public.content_weeks (
  id uuid primary key default gen_random_uuid(),
  week_start date not null,
  kind text not null default '',        -- tipo de semana (captación, autoridad…)
  theme text not null default '',
  lead_magnet text not null default '',
  keyword text not null default '',     -- keyword de ManyChat
  strategy_url text not null default '',
  created_at timestamptz not null default now()
);

-- CNT-02 / CNT-07 / CNT-08 / ADS-01: piezas (posts, historias y anuncios)
create table public.content_pieces (
  id uuid primary key default gen_random_uuid(),
  week_id uuid references public.content_weeks (id) on delete set null,
  kind text not null default 'post' check (kind in ('post', 'historia', 'anuncio')),
  status text not null default 'idea' check (status in ('idea', 'guion', 'grabado', 'publicado')),
  title text not null,
  hook text not null default '',
  script text not null default '',
  campaign text not null default '',    -- anuncios: campaña
  angle text not null default '',       -- anuncios: ángulo
  editor_notes text not null default '',
  final_url text not null default '',
  caption text not null default '',
  reach int, likes int, saves int, comments int, dms int,
  created_at timestamptz not null default now()
);

create index content_pieces_week on public.content_pieces (week_id);
create index content_pieces_status on public.content_pieces (status);

-- CNT-04: reglas aprendidas que se inyectan en cada prompt
create table public.ai_rules (
  id bigint generated always as identity primary key,
  rule text not null,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

-- CNT-10: banco de recursos (ideas, ganchos, lead magnets)
create table public.content_ideas (
  id bigint generated always as identity primary key,
  kind text not null default 'idea' check (kind in ('idea', 'gancho', 'lead_magnet')),
  text text not null,
  tags text not null default '',
  used boolean not null default false,
  created_at timestamptz not null default now()
);

alter table public.content_weeks enable row level security;
alter table public.content_pieces enable row level security;
alter table public.ai_rules enable row level security;
alter table public.content_ideas enable row level security;

-- todo el equipo gestiona contenido
create policy "content_weeks: equipo" on public.content_weeks
  for all to authenticated
  using (public.my_role() is not null) with check (public.my_role() is not null);
create policy "content_pieces: equipo" on public.content_pieces
  for all to authenticated
  using (public.my_role() is not null) with check (public.my_role() is not null);
create policy "ai_rules: equipo" on public.ai_rules
  for all to authenticated
  using (public.my_role() is not null) with check (public.my_role() is not null);
create policy "content_ideas: equipo" on public.content_ideas
  for all to authenticated
  using (public.my_role() is not null) with check (public.my_role() is not null);

-- Pestaña Contenido (admin y comercial)
update public.role_tabs set position = position + 1
where role = 'admin' and position >= 5;
insert into public.role_tabs (role, tab_key, label, position)
values ('admin', 'contenido', 'Contenido', 5);
update public.role_tabs set position = position + 1
where role = 'comercial' and position >= 3;
insert into public.role_tabs (role, tab_key, label, position)
values ('comercial', 'contenido', 'Contenido', 3);

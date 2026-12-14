-- Multi-tenant Fase 1 — Provisioning + secretos por account
-- account_secrets: claves sensibles (Stripe) por account. RLS enabled + SOLO policy
-- restrictive (sin permissive) → authenticated/anon no leen nada; solo service_role
-- (bypass RLS) accede desde el servidor. Pasa el meta-test estructural (tiene account_id,
-- tenant_isolation restrictive y trigger) sin exponer los secretos.

create table public.account_secrets (
  account_id            uuid primary key references public.accounts (id) on delete cascade,
  stripe_secret_key     text,
  stripe_webhook_secret text
);

alter table public.account_secrets enable row level security;
create policy tenant_isolation on public.account_secrets
  as restrictive for all to authenticated
  using (account_id = public.current_account_id());
create trigger set_account_id before insert on public.account_secrets
  for each row execute function public.set_account_id_default();
-- (no hay policy permissive → sin acceso para authenticated/anon; solo service_role)

-- Alta de un coach nuevo: crea el account, siembra sus settings (una fila por tabla,
-- ya que dejaron de ser singleton) y deja la invitación del primer admin. Lo llama el
-- provisioning (service_role); no expuesto a anon/authenticated.
create function public.provision_account(
  p_name text,
  p_slug text,
  p_admin_email text,
  p_custom_domain text default null
) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_account uuid;
begin
  insert into public.accounts (name, slug, custom_domain)
  values (p_name, p_slug, p_custom_domain)
  returning id into v_account;

  insert into public.landing_config (account_id, data) values (v_account, '{}'::jsonb);
  insert into public.booking_settings (account_id) values (v_account);
  insert into public.referral_settings (account_id) values (v_account);
  insert into public.account_secrets (account_id) values (v_account);

  insert into public.account_invites (account_id, email, role)
  values (v_account, lower(p_admin_email), 'admin');

  return v_account;
end;
$$;
revoke execute on function public.provision_account(text, text, text, text)
  from anon, authenticated;

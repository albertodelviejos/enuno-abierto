-- Seguridad, fase 2 — referidos dentro de su negocio (docs/AUDITORIA-2026-12-13.md)
--
-- Aplicada en producción el 13-dic-2026, 17:55 UTC. Va con el resto de la fase 2: sin ella, una venta por
-- webhook de un lead referido falla (y Stripe la reintenta) en vez de completarse.
--
-- handle_client_referral() avisaba de un cliente referido a los admins de TODOS los
-- negocios (`where p.role = 'admin'`) y no sellaba account_id. Con sesión, el trigger
-- set_account_id ponía el negocio del actor; con service role (webhook de Stripe,
-- onboarding) no hay negocio y el NOT NULL tumbaba la conversión del lead.
-- Cuerpo copiado de 20260716000502_referidos.sql (comprobado igual en producción el
-- 13-dic); solo cambian el insert, el filtro de destinatarios y que el referidor tiene
-- que ser del mismo negocio (si no, su nombre saldría en el aviso de otro). Ojo: los
-- triggers BEFORE corren por orden alfabético y on_client_referral va ANTES que
-- set_account_id, así que con sesión new.account_id aún puede ser NULL: se usa el
-- negocio activo, que es lo que el otro trigger va a poner. Es una función de
-- trigger: no está en el contrato de la app Flutter y CREATE OR REPLACE conserva sus
-- permisos (sin EXECUTE para nadie desde la fase 1).

create or replace function public.handle_client_referral()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_ref uuid;
  v_referrer public.clients;
  v_account uuid := coalesce(new.account_id, public.current_account_id());
begin
  if new.lead_id is null or new.referred_by is not null then
    return new;
  end if;
  select l.referred_by into v_ref
  from public.leads l where l.id = new.lead_id;
  if v_ref is null then
    return new;
  end if;

  select * into v_referrer from public.clients
   where id = v_ref and account_id = v_account;
  if v_referrer.id is null then
    return new;
  end if;

  new.referred_by := v_ref;

  insert into public.notifications (account_id, user_id, title, body, link)
  select v_account,
         p.id,
         'Nuevo cliente referido 🎁',
         new.full_name || ' viene referido por ' || v_referrer.full_name
           || ' — recuerda aplicar la recompensa',
         '/referidos'
  from public.profiles p
  where p.account_id = v_account
    and (p.role = 'admin'
         or (p.role = 'coach' and p.id = v_referrer.coach_id));

  return new;
end;
$$;

# AUDIT — RPCs `security definer` bajo multi-tenant

> Compañero de la migración `20260722000705`. Los RPCs `security definer` son propiedad de
> `postgres` (superusuario) → **saltan RLS siempre**, incluso con FORCE. Por tanto la
> frontera restrictive de la migración 703 NO los cubre: cada uno necesita filtrar por
> `account_id` explícitamente. Esta es la lista completa con veredicto y fix exacto.
>
> Regla de oro del veredicto:
> - Guardado por `my_client_id()` / `user_id = auth.uid()` → **SAFE** (el cliente solo ve
>   lo suyo y su account es fijo).
> - Delegado en `can_manage_client` / `can_manage_meal_plan` (ya tenant-aware en 704) → **SAFE**.
> - Guardado solo por `my_role()` y escanea/inserta en tablas → **NEEDS-FIX**.

## A. SAFE — cliente (my_client_id / auth.uid)
`my_client_id`, `complete_my_session`, `update_my_profile`, `my_week_messages`,
`my_unread_messages`, `my_unread_by_thread`, `my_direct_thread`, `is_my_meal_plan`,
`my_referred_count`.
- `claim_client` — SAFE con matiz: enlaza por email global; si el mismo email es cliente de
  dos accounts podría enlazar la fila equivocada. Cubierto por la desambiguación por
  slug/host (§2.6 del plan). Sin cambio de código, pero anotado.

## B. SAFE — delegan en helpers ya blindados (704)
`can_manage_client`, `can_manage_meal_plan`, `assign_program`, `deactivate_assignment`,
y las escrituras hijas de meal-plan que pasan por `can_manage_meal_plan`.
> Verificar que `assign_program`/`deactivate_assignment` efectivamente llaman a
> `can_manage_client` antes de mutar (inventario dice que sí).

## C. NEEDS-FIX — agregación/reporting (guard solo `my_role()`)
Añadir `and account_id = public.current_account_id()` a cada escaneo de tabla.

| Función | Tabla(s) que escanea | Fix |
|---|---|---|
| `business_kpis` | payments, expenses, clients, leads… | filtrar cada subquery por account_id |
| `finance_summary` | payments, expenses | idem |
| `commercial_metrics` | leads, appointments | idem (¡además NO es security definer, es solo STABLE → hoy depende de RLS; revisar!) |
| `member_sales` | payments | `where … and account_id = current_account_id()` |
| `create_team_invoice` | payments (por miembro) | idem + set account_id en el insert de team_invoices |
| `ads_kpis` | ads_kpis/leads | filtrar por account_id |
| `group_stats` | client_sessions, clients | filtrar por account_id |
| `group_booking_metrics` | session_bookings, group_sessions | filtrar por account_id |
| `session_booked_counts` | session_bookings | filtrar por account_id |
| `register_vacation` | clients de p_user + client_sessions | guard: p_user y clientes en current_account_id() |

## D. NEEDS-FIX — cron / service_role (current_account_id() es NULL → el trigger auto-stamp NO ayuda)
Estas corren sin usuario autenticado: **deben poner account_id explícito** en cada insert,
derivándolo de la fila fuente (cliente/lead). Si no, las filas nacen con account_id null
(invisibles). Además, si iteran clientes, deben recorrer TODOS los tenants (son crons de
plataforma), estampando el account de cada cliente.

| Función | Origen | Fix |
|---|---|---|
| `evaluate_client_risk` | /api/cron/riesgo | update clients.at_risk por su account (iterar todos); sin fuga porque escribe por cliente |
| `evaluate_achievements` | /api/cron/logros | insert client_achievements con `account_id := <client>.account_id` |
| `send_broadcast` | equipo | insert de mensajes con account_id del emisor/hilo |
| `create_invoice` | webhook Stripe | insert invoices con account_id del payment/cliente |
| `handle_lead_sold` | trigger lead→cliente (a veces vía webhook) | el insert de clients hereda `account_id := <lead>.account_id` (no confiar en el trigger) |

## E. NEEDS-FIX — público / anon (no hay usuario → resolver account de un parámetro)
El account no puede salir del JWT (no hay). Debe venir del **slug del landing** o un id.

| Función | Fix |
|---|---|
| `available_slots` | añadir `p_account uuid` (resuelto desde el slug del landing) y filtrar calendly_settings/appointments por él |
| `book_slot` | idem: crear appointment con account_id del landing |
| `appointment_public` | validar que el appointment pertenece al account del landing |
| `profile_id_by_email` (Calendly) | hoy mapea email→profile global (cross-tenant); scopear a un account_id |

## F. NEEDS BODY-CONFIRMATION — booking/chat con id-param
Probablemente SAFE si delegan en `can_manage_client`/`my_client_id`/`can_access_thread`,
pero hay que leer cada cuerpo antes de decidir. Si guardan por `my_role()` sin account,
son NEEDS-FIX (guard de tenant sobre el id recibido).

`can_access_thread`, `direct_thread`, `thread_member_names`, `pick_client_pack`,
`book_group_session`, `cancel_group_booking`, `leave_session_waitlist`,
`available_group_sessions`, `session_roster`, `set_booking_attendance`,
`cancel_group_session`.

## Hallazgos transversales (más allá de los RPCs)

Surgidos durante el audit; afectan también al código de la app, no solo a las funciones:

1. **`landing_config` (y demás singletons) con `id = 1`.** El código asume un único registro
   por instancia (`where id = 1`). En el pool hay uno por account → todo acceso debe pasar a
   `where account_id = current_account_id()`. Ya corregido en `create_team_invoice` y
   `create_invoice`; **falta barrer el resto del código** (rutas API/UI que leen
   `landing_config`, y revisar `booking_settings`, `referral_settings`, `calendly_settings`,
   que eran singletons de negocio).
2. **`create_invoice` vía webhook de Stripe.** Si el webhook (service_role) lo invoca,
   `current_account_id()` es NULL y falla. Necesita una variante con `p_account` resuelto del
   payment, o que el webhook fije el contexto. Mismo patrón para cualquier RPC de escritura
   llamado desde `/api/*/webhook` o `/api/cron/*`.
3. **Numeración de facturas por account.** `invoices.seq` (y `team_invoices`) se calculaba
   global; ahora es por account (corregido en `create_invoice`). Revisar constraint único:
   `unique(year, seq)` debería ser `unique(account_id, year, seq)`.
4. **PK bigint en `exercises`, `foods`, y FKs `recipe_ingredients.food_id`.** Colisionan al
   fusionar instancias en el ETL → remapeo de ids (Fase 4). No afecta a RLS.
5. **`role_tabs` global** modificado por migraciones de producto: al ser compartido, un
   cambio de pestañas aplica a todos los coaches (deseado). Si algún coach quiere nav propia,
   haría falta override per-account.

## Estado de implementación

- **Hecho** (705/706): `finance_summary`, `create_team_invoice`, `evaluate_achievements`,
  `send_broadcast`, `member_sales`, `group_stats`, `register_vacation`, `create_invoice`,
  `handle_lead_sold`, `business_kpis`.
- **Hecho** (707 reservas): `pick_client_pack`, `book_group_session`,
  `cancel_group_booking`, `available_group_sessions`, `session_roster`,
  `session_booked_counts`, `set_booking_attendance`, `cancel_group_session`,
  `group_booking_metrics`.
- **Hecho** (708 chat/ads): `can_access_thread`, `thread_member_names`, `ads_kpis`.
- **Hecho** (709): settings singleton (`landing_config`/`booking_settings`/
  `referral_settings`/`calendly_settings`) → uno por account (PK account_id).
- **SAFE confirmado**: `commercial_metrics` (invoker), `complete_my_session`,
  `my_week_messages`, `update_my_profile`, `deactivate_assignment`, `assign_program`,
  `my_client_id`, `my_direct_thread`, `direct_thread`, `my_unread_messages`,
  `my_unread_by_thread`, `leave_session_waitlist`, `evaluate_client_risk`, y los `my_*`.
- **Pendiente = solo categoría E (booking público)**: `available_slots`, `book_slot`
  (necesitan `p_account` del slug + cambios en `/api/agenda/*`), `appointment_public`
  (por uuid, bajo riesgo), `profile_id_by_email` (Calendly, scope por account). Es
  DB+API acoplado. Además: read público de `landing_config`/`success_stories` para anon
  vía función definer con slug (la restrictive lo bloquea sin JWT), y barrido de `id = 1`
  en rutas API/UI.

> Validado: migraciones 700-709 aplican limpio en local (`supabase db reset`) y los tests
> pgTAP (estructural + aislamiento) PASAN (11/11).

## Nota sobre FORCE RLS
FORCE ROW LEVEL SECURITY **no** protege estos RPCs: postgres es superusuario y salta RLS
con o sin FORCE. El único control es el filtrado explícito de esta tabla. FORCE RLS se
mantiene en el plan solo como refuerzo frente al rol `authenticated` en accesos directos.

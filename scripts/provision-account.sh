#!/usr/bin/env bash
# Alta de un coach en el POOL multi-tenant. Este es el camino normal desde 2026-07-23.
#
# NO crea proyecto Supabase ni proyecto Vercel: el pool ya existe y el deploy único
# sirve todos los subdominios de *.enuno.app. Un alta son segundos, no minutos.
#
# Uso:
#   ./scripts/provision-account.sh <slug> <email-admin> [nombre-admin]
#
# Ejemplo:
#   ACCOUNT_NAME="Raúl Pérez Fitness" \
#     ./scripts/provision-account.sh raulfit raul@raulfit.com "Raúl Pérez"
#
# Variables opcionales:
#   ACCOUNT_NAME  nombre del negocio (por defecto, el slug)
#   POOL_REF      ref del pool (por defecto, el de producción)
#
# Requisitos: supabase CLI logueado (para leer la service key del pool) y jq.
#
# ¿Y scripts/provision.sh? Ese crea un Supabase + un Vercel por coach (modelo silo).
# Hoy es la EXCEPCIÓN premium para el coach que exija aislamiento físico, no el camino
# normal: cada silo nuevo es un esquema más que mantener y queda fuera del pool, así que
# sus clientes no entran en la app móvil única. Ver docs/INSTANCIAS.md.

set -euo pipefail

SLUG="${1:?uso: provision-account.sh <slug> <email-admin> [nombre-admin]}"
ADMIN_EMAIL="${2:?falta el email del admin}"
ADMIN_NAME="${3:-$ADMIN_EMAIL}"
ACCOUNT_NAME="${ACCOUNT_NAME:-$SLUG}"
POOL_REF="${POOL_REF:-dihrbbucnuicxexknacp}"
POOL_URL="https://${POOL_REF}.supabase.co"
APP_URL="https://${SLUG}.enuno.app"

command -v jq >/dev/null || { echo "ERROR: falta jq"; exit 1; }

# el slug acaba siendo un subdominio: minúsculas, dígitos y guiones interiores
[[ "$SLUG" =~ ^[a-z0-9]([a-z0-9-]*[a-z0-9])?$ ]] || {
  echo "ERROR: slug inválido '$SLUG' (minúsculas, dígitos y guiones; sin guion al principio ni al final)"
  exit 1
}

echo "==> Leyendo la service key del pool (${POOL_REF})…"
SERVICE_KEY=$(supabase projects api-keys --project-ref "$POOL_REF" -o json 2>/dev/null \
  | jq -r '.[] | select(.name=="service_role") | .api_key')
[ -n "$SERVICE_KEY" ] && [ "$SERVICE_KEY" != "null" ] || {
  echo "ERROR: no pude leer la service key de ${POOL_REF}. ¿Has hecho 'supabase login'?"
  exit 1
}

api() {
  curl -sf -H "apikey: $SERVICE_KEY" -H "Authorization: Bearer $SERVICE_KEY" "$@"
}

# El unique de accounts.slug ya lo impediría, pero el error de Postgres que sale por REST
# no dice nada útil; mejor fallar aquí con un mensaje legible.
EXISTING=$(api "${POOL_URL}/rest/v1/accounts?slug=eq.${SLUG}&select=id,name" || true)
EXISTING_ID=$(echo "$EXISTING" | jq -r '.[0].id // empty')
[ -z "$EXISTING_ID" ] || {
  echo "ERROR: ya existe un account con slug '$SLUG' → $EXISTING_ID ($(echo "$EXISTING" | jq -r '.[0].name'))"
  exit 1
}

# auth.users es GLOBAL en el pool: el mismo email no puede ser admin de dos accounts por
# esta vía. Si ya existe, handle_new_user no vuelve a dispararse y el perfil no se
# estamparía — mejor pararlo aquí que dejar el alta a medias (ver §2.6 de PLAN-MULTITENANT).
# El match se hace en jq por email exacto a propósito: si la Admin API ignorase el
# parámetro filter devolvería la lista entera, y fiarse de .users[0] bloquearía altas
# legítimas contra un usuario cualquiera.
DUP=$(api "${POOL_URL}/auth/v1/admin/users?filter=${ADMIN_EMAIL}" \
  | jq -r --arg e "$(echo "$ADMIN_EMAIL" | tr '[:upper:]' '[:lower:]')" \
      'first(.users[]? | select((.email // "") | ascii_downcase == $e) | .id) // empty' || true)
[ -z "$DUP" ] || {
  echo "ERROR: '$ADMIN_EMAIL' ya es usuario del pool (id $DUP)."
  echo "       Alta manual: crea el account, luego la fila en account_invites y estampa"
  echo "       profiles.account_id a mano. No lo hace este script."
  exit 1
}

echo "==> 1/3 Creando account '${ACCOUNT_NAME}' (slug: ${SLUG})…"
ACCOUNT_ID=$(api -X POST "${POOL_URL}/rest/v1/rpc/provision_account" \
  -H "Content-Type: application/json" \
  -d "{\"p_name\":\"$ACCOUNT_NAME\",\"p_slug\":\"$SLUG\",\"p_admin_email\":\"$ADMIN_EMAIL\"}" | jq -r .)
[ -n "$ACCOUNT_ID" ] && [ "$ACCOUNT_ID" != "null" ] || {
  echo "ERROR: provision_account no devolvió un account_id"; exit 1; }
echo "    account: $ACCOUNT_ID"

# El account tiene que existir ANTES que el usuario: handle_new_user busca la invitación
# para estampar profiles.account_id. Sin ella el perfil nace huérfano (account_id null) y
# la policy restrictive tenant_isolation lo hace invisible hasta para su propio dueño, así
# que (app)/layout.tsx lo toma por cliente y lo manda a /app — la cuenta queda inusable
# sin dar ningún error (lección instancia joanfitness, 2026-07-29).
echo "==> 2/3 Creando el usuario admin ${ADMIN_EMAIL}…"
ADMIN_PASSWORD=$(openssl rand -base64 12 | tr -d '/+=')
USER_ID=$(api -X POST "${POOL_URL}/auth/v1/admin/users" \
  -H "Content-Type: application/json" \
  -d "{\"email\":\"$ADMIN_EMAIL\",\"password\":\"$ADMIN_PASSWORD\",\"email_confirm\":true,\"user_metadata\":{\"full_name\":\"$ADMIN_NAME\"}}" \
  | jq -r .id)
[ -n "$USER_ID" ] && [ "$USER_ID" != "null" ] || { echo "ERROR: no se pudo crear el usuario"; exit 1; }

# handle_new_user consume la invitación y crea el perfil con rol admin + account_id;
# el PATCH solo reafirma nombre y rol
api -X PATCH "${POOL_URL}/rest/v1/profiles?id=eq.${USER_ID}" \
  -H "Content-Type: application/json" -H "Prefer: return=minimal" \
  -d "{\"role\":\"admin\",\"full_name\":\"$ADMIN_NAME\"}"

echo "==> 3/3 Verificando que el perfil quedó estampado…"
# Fallar aquí es mucho más barato que descubrirlo cuando el coach no puede entrar
STAMPED=$(api "${POOL_URL}/rest/v1/profiles?id=eq.${USER_ID}&select=account_id" \
  | jq -r '.[0].account_id')
[ "$STAMPED" = "$ACCOUNT_ID" ] || {
  echo "ERROR: el perfil admin quedó sin account (account_id=$STAMPED, esperado $ACCOUNT_ID)"
  echo "       El alta está a medias: revisa account_invites y handle_new_user."
  exit 1
}
echo "    OK"

echo "==> Añadiendo ${SLUG}.enuno.app al proyecto Vercel…"
# El DNS sí tiene wildcard *.enuno.app, pero el PROYECTO Vercel no: cada subdominio hay
# que darlo de alta explícitamente o Vercel responde DEPLOYMENT_NOT_FOUND aunque el DNS
# resuelva (comprobado 2026-08-03 dando de alta joanfitness).
VERCEL_AUTH="$HOME/Library/Application Support/com.vercel.cli/auth.json"
VERCEL_TOKEN="${VERCEL_TOKEN:-$(jq -r '.token // empty' "$VERCEL_AUTH" 2>/dev/null)}"
VERCEL_TEAM="${VERCEL_TEAM:-team_lr9Vm0w49fcdxVQmEdPjlKkZ}"
VERCEL_PROJECT="${VERCEL_PROJECT:-enuno}"

if [ -z "$VERCEL_TOKEN" ]; then
  echo "    AVISO: sin token de Vercel (¿'vercel login'?). Añádelo a mano:"
  echo "           vercel domains add ${SLUG}.enuno.app ${VERCEL_PROJECT}"
else
  RESP=$(curl -s -X POST -H "Authorization: Bearer $VERCEL_TOKEN" -H "Content-Type: application/json" \
    "https://api.vercel.com/v10/projects/${VERCEL_PROJECT}/domains?teamId=${VERCEL_TEAM}" \
    -d "{\"name\":\"${SLUG}.enuno.app\"}" || echo '{}')
  ERR=$(echo "$RESP" | jq -r '.error.code // empty')
  case "$ERR" in
    "")                    echo "    añadido" ;;
    domain_already_in_use) echo "    ya estaba añadido" ;;
    *)                     echo "    AVISO: no pude añadirlo ($ERR). A mano:"
                           echo "           vercel domains add ${SLUG}.enuno.app ${VERCEL_PROJECT}" ;;
  esac
fi

echo "==> Comprobando que ${APP_URL} responde…"
for i in $(seq 1 12); do
  CODE=$(curl -s -o /dev/null -w '%{http_code}' -m 15 "${APP_URL}/login" || echo 000)
  [ "$CODE" = "200" ] && { echo "    OK (HTTP 200)"; break; }
  [ "$i" = 12 ] && echo "    AVISO: sigue devolviendo HTTP $CODE tras 2 min; revísalo antes de dar acceso al coach"
  sleep 10
done

cat <<EOF

============================================================
Coach dado de alta en el pool: $APP_URL
  account_id:  $ACCOUNT_ID
  Supabase:    $POOL_REF (compartido — no se ha creado nada)
  Admin:       $ADMIN_EMAIL / $ADMIN_PASSWORD  (cámbiala al entrar)

Pendiente:
  1. Personalizar la marca: landing_config.data nace vacío ('{}'), así que la landing
     y el branding de la app de cliente salen con los valores por defecto hasta que el
     coach lo rellene en Recursos.
  2. Stripe (si cobra): sus claves van a account_secrets del account, y su webhook a
     ${APP_URL}/api/stripe/webhook/${ACCOUNT_ID}
  3. Calendly (opcional): lo conecta él en Ajustes → Integraciones.

Añade la fila a docs/INSTANCIAS.md (tabla del pool, no la de silos).
============================================================
EOF

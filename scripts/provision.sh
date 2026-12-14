#!/usr/bin/env bash
# Aprovisiona una instancia EnUno DEDICADA para un cliente (modelo silo).
# Crea proyecto Supabase + migraciones + admin, y proyecto Vercel + envs + deploy.
#
# ⚠️ NO ES EL CAMINO NORMAL desde 2026-07-23. El alta habitual de un coach va al pool
#    multi-tenant con  scripts/provision-account.sh  — segundos y cero infraestructura
#    nueva. Usa ESTE script solo como excepción premium, para el coach que exija
#    aislamiento físico de sus datos, sabiendo lo que cuesta: un esquema más que
#    mantener, un deploy que se queda congelado en el commit del día que se creó
#    (deploy-instancia.sh usa `git archive HEAD`, sin integración git), y unos clientes
#    que quedan fuera del pool y por tanto fuera de la app móvil única.
#
# Uso:
#   ANTHROPIC_API_KEY=sk-ant-... RESEND_API_KEY=re_... \
#   GOOGLE_CLIENT_ID=... GOOGLE_CLIENT_SECRET=... \
#   ./scripts/provision.sh <slug> <email-admin> [nombre-admin]
#
# Ejemplo: ./scripts/provision.sh raulfit raul@raulfit.com "Raúl Pérez"
#
# Requisitos: supabase CLI y vercel CLI logueados; jq; ejecutar desde la raíz del repo.
# Ver docs/PROVISIONING.md para los pasos manuales posteriores.

set -euo pipefail

SLUG="${1:?uso: provision.sh <slug> <email-admin> [nombre-admin]}"
ADMIN_EMAIL="${2:?falta el email del admin}"
ADMIN_NAME="${3:-$ADMIN_EMAIL}"
ACCOUNT_NAME="${ACCOUNT_NAME:-$SLUG}"   # nombre del negocio (tenant); por defecto, el slug
ORG_ID="${SUPABASE_ORG_ID:-zegiuaigddvklvdpojsm}"
REGION="${SUPABASE_REGION:-eu-west-1}"
PROJECT="enuno-${SLUG}"
APP_URL="https://${PROJECT}.vercel.app"
REPO_ROOT="$(cd "$(dirname "$0")/.." && pwd)"

for v in ANTHROPIC_API_KEY RESEND_API_KEY GOOGLE_CLIENT_ID GOOGLE_CLIENT_SECRET; do
  [ -n "${!v:-}" ] || { echo "ERROR: exporta $v (clave compartida de la plataforma)"; exit 1; }
done
command -v jq >/dev/null || { echo "ERROR: falta jq"; exit 1; }

DB_PASSWORD=$(openssl rand -hex 16)
# el CLI prefiere esta env var a --password; que apunte SIEMPRE a la instancia nueva
export SUPABASE_DB_PASSWORD="$DB_PASSWORD"
ADMIN_PASSWORD=$(openssl rand -base64 12 | tr -d '/+=')
CRON_SECRET=$(openssl rand -hex 16)

if supabase projects list -o json | jq -e ".[] | select(.name==\"$PROJECT\")" >/dev/null; then
  echo "ERROR: ya existe un proyecto Supabase llamado $PROJECT"; exit 1
fi

echo "==> 1/6 Creando proyecto Supabase ${PROJECT} (${REGION})…"
supabase projects create "$PROJECT" --org-id "$ORG_ID" --db-password "$DB_PASSWORD" --region "$REGION"
REF=$(supabase projects list -o json | jq -r ".[] | select(.name==\"$PROJECT\") | .id")
[ -n "$REF" ] && [ "$REF" != "null" ] || { echo "ERROR: no encuentro el ref del proyecto"; exit 1; }
echo "    ref: $REF"

# Persistir credenciales de recuperación: si un paso posterior falla, sin esto se
# pierde DB_PASSWORD (vive solo en este proceso) y el proyecto queda inservible
# para `db push`, porque el rol postgres de Supabase no puede auto-resetearla.
RECOVERY_FILE="${TMPDIR:-/tmp}/enuno-provision-${SLUG}.env"
( umask 177; cat > "$RECOVERY_FILE" <<EOF
SLUG=$SLUG
REF=$REF
PROJECT=$PROJECT
ADMIN_EMAIL=$ADMIN_EMAIL
SUPABASE_DB_PASSWORD=$DB_PASSWORD
EOF
)
echo "    credenciales de recuperación en $RECOVERY_FILE"

echo "==> Esperando a que el proyecto esté activo…"
for i in $(seq 1 60); do
  STATUS=$(supabase projects list -o json | jq -r ".[] | select(.id==\"$REF\") | .status")
  [ "$STATUS" = "ACTIVE_HEALTHY" ] && break
  sleep 10
done
[ "$STATUS" = "ACTIVE_HEALTHY" ] || { echo "ERROR: proyecto no activo tras 10 min ($STATUS)"; exit 1; }

echo "==> 2/6 Claves de API…"
KEYS=$(supabase projects api-keys --project-ref "$REF" -o json)
ANON_KEY=$(echo "$KEYS" | jq -r '.[] | select(.name=="anon") | .api_key')
SERVICE_KEY=$(echo "$KEYS" | jq -r '.[] | select(.name=="service_role") | .api_key')
SUPABASE_URL="https://${REF}.supabase.co"

echo "==> Esperando a que el schema de Storage esté listo…"
# El proyecto puede reportar ACTIVE_HEALTHY antes de que el servicio Storage haya
# creado su schema; migrar entonces peta en el primer INSERT en storage.buckets
# (lección instancia joanfitness, 2026-07-23). Esperamos a que exista.
ACCESS_TOKEN=$(cat "$HOME/.supabase/access-token" 2>/dev/null || true)
if [ -n "$ACCESS_TOKEN" ]; then
  for i in $(seq 1 30); do
    READY=$(curl -sf -X POST "https://api.supabase.com/v1/projects/${REF}/database/query" \
      -H "Authorization: Bearer $ACCESS_TOKEN" -H "Content-Type: application/json" \
      -d '{"query":"select to_regclass('"'"'storage.buckets'"'"') is not null as ok"}' \
      | jq -r '.[0].ok' 2>/dev/null || true)
    [ "$READY" = "true" ] && { echo "    storage OK"; break; }
    [ "$i" = 30 ] && echo "    AVISO: storage no listo tras 5 min; el push podría fallar"
    sleep 10
  done
fi

echo "==> 3/6 Aplicando migraciones…"
# link en un dir temporal para no tocar el link del repo principal
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT
cp -R "$REPO_ROOT/supabase" "$TMP/"
(cd "$TMP" && supabase link --project-ref "$REF" --password "$DB_PASSWORD" \
  && supabase db push --password "$DB_PASSWORD" --yes)

echo "==> Configurando auth (site_url)…"
# ponytail: Management API con el token del CLI; si falla, es paso manual del runbook
ACCESS_TOKEN=$(cat "$HOME/.supabase/access-token" 2>/dev/null || true)
if [ -n "$ACCESS_TOKEN" ]; then
  curl -sf -X PATCH "https://api.supabase.com/v1/projects/${REF}/config/auth" \
    -H "Authorization: Bearer $ACCESS_TOKEN" -H "Content-Type: application/json" \
    -d "{\"site_url\": \"$APP_URL\", \"uri_allow_list\": \"$APP_URL/**\"}" >/dev/null \
    && echo "    site_url = $APP_URL" || echo "    AVISO: configura site_url a mano (dashboard → Auth → URL config)"
fi

echo "==> 4/6 Creando account ${SLUG} y usuario admin ${ADMIN_EMAIL}…"
# El account tiene que existir ANTES que el usuario: handle_new_user busca una invitación
# para estampar profiles.account_id. Sin ella el perfil nace huérfano (account_id null) y
# la policy restrictive tenant_isolation lo hace invisible hasta para su propio dueño, así
# que (app)/layout.tsx lo toma por cliente y lo manda a /app — la instancia queda inusable
# sin dar ningún error (lección instancia joanfitness, 2026-07-29).
ACCOUNT_ID=$(curl -sf -X POST "${SUPABASE_URL}/rest/v1/rpc/provision_account" \
  -H "apikey: $SERVICE_KEY" -H "Authorization: Bearer $SERVICE_KEY" \
  -H "Content-Type: application/json" \
  -d "{\"p_name\":\"$ACCOUNT_NAME\",\"p_slug\":\"$SLUG\",\"p_admin_email\":\"$ADMIN_EMAIL\"}" | jq -r .)
[ -n "$ACCOUNT_ID" ] && [ "$ACCOUNT_ID" != "null" ] || { echo "ERROR: no se pudo crear el account"; exit 1; }
echo "    account: $ACCOUNT_ID"

# ojo: UID es readonly en bash/zsh — usar otro nombre
USER_ID=$(curl -sf -X POST "${SUPABASE_URL}/auth/v1/admin/users" \
  -H "apikey: $SERVICE_KEY" -H "Authorization: Bearer $SERVICE_KEY" \
  -H "Content-Type: application/json" \
  -d "{\"email\":\"$ADMIN_EMAIL\",\"password\":\"$ADMIN_PASSWORD\",\"email_confirm\":true,\"user_metadata\":{\"full_name\":\"$ADMIN_NAME\"}}" | jq -r .id)
# handle_new_user consume la invitación y crea el perfil con rol admin + account_id;
# el PATCH solo reafirma nombre y rol
curl -sf -X PATCH "${SUPABASE_URL}/rest/v1/profiles?id=eq.${USER_ID}" \
  -H "apikey: $SERVICE_KEY" -H "Authorization: Bearer $SERVICE_KEY" \
  -H "Content-Type: application/json" -H "Prefer: return=minimal" \
  -d "{\"role\":\"admin\",\"full_name\":\"$ADMIN_NAME\"}"

# Fallar aquí es mucho más barato que descubrirlo cuando el cliente no puede entrar
STAMPED=$(curl -sf "${SUPABASE_URL}/rest/v1/profiles?id=eq.${USER_ID}&select=account_id" \
  -H "apikey: $SERVICE_KEY" -H "Authorization: Bearer $SERVICE_KEY" | jq -r '.[0].account_id')
[ "$STAMPED" = "$ACCOUNT_ID" ] || {
  echo "ERROR: el perfil admin quedó sin account (account_id=$STAMPED, esperado $ACCOUNT_ID)"; exit 1; }

echo "==> 5/6 Proyecto Vercel ${PROJECT} + envs…"
DEPLOY_DIR=$(mktemp -d)
git -C "$REPO_ROOT" archive HEAD | tar -x -C "$DEPLOY_DIR"
cd "$DEPLOY_DIR"
vercel project add "$PROJECT" >/dev/null 2>&1 || true
# CRÍTICO: project add crea el proyecto sin framework -> Vercel lo sirve como
# estático y todo devuelve 404 pese a "Ready" (medio día de deuda pagada aquí)
echo '{"framework":"nextjs"}' | npx -y vercel@latest api "/v9/projects/${PROJECT}" -X PATCH --input - >/dev/null
vercel link --yes --project "$PROJECT" >/dev/null

env_add() { printf '%s' "$2" | vercel env add "$1" production >/dev/null; }
env_add NEXT_PUBLIC_SUPABASE_URL "$SUPABASE_URL"
env_add NEXT_PUBLIC_SUPABASE_ANON_KEY "$ANON_KEY"
env_add SUPABASE_SERVICE_ROLE_KEY "$SERVICE_KEY"
env_add APP_URL "$APP_URL"
env_add CRON_SECRET "$CRON_SECRET"
env_add ANTHROPIC_API_KEY "$ANTHROPIC_API_KEY"
env_add RESEND_API_KEY "$RESEND_API_KEY"
env_add GOOGLE_CLIENT_ID "$GOOGLE_CLIENT_ID"
env_add GOOGLE_CLIENT_SECRET "$GOOGLE_CLIENT_SECRET"
env_add GOOGLE_REDIRECT_URI "${APP_URL}/api/google/callback"
# Web push (CHT2-06): claves VAPID compartidas de la plataforma (o por instancia).
# Se generan una vez con `npx web-push generate-vapid-keys`. Si faltan, la app
# funciona igual (el push queda desactivado, no-op).
if [ -n "${NEXT_PUBLIC_VAPID_PUBLIC_KEY:-}" ] && [ -n "${VAPID_PRIVATE_KEY:-}" ]; then
  env_add NEXT_PUBLIC_VAPID_PUBLIC_KEY "$NEXT_PUBLIC_VAPID_PUBLIC_KEY"
  env_add VAPID_PRIVATE_KEY "$VAPID_PRIVATE_KEY"
  env_add VAPID_SUBJECT "${VAPID_SUBJECT:-mailto:$ADMIN_EMAIL}"
else
  echo "    AVISO: sin NEXT_PUBLIC_VAPID_PUBLIC_KEY/VAPID_PRIVATE_KEY — web push desactivado"
fi
# STRIPE_SECRET_KEY y STRIPE_WEBHOOK_SECRET: del cliente, se añaden después (runbook)

echo "==> 6/6 Deploy a producción…"
DEPLOY_URL=$(vercel --prod --yes 2>&1 | grep -oE 'https://[a-z0-9.-]+\.vercel\.app' | tail -1)
echo "    deployment: $DEPLOY_URL"
# el dominio <proyecto>.vercel.app no siempre queda asignado solo; forzarlo
vercel alias set "$DEPLOY_URL" "${PROJECT}.vercel.app" >/dev/null 2>&1 \
  || echo "    AVISO: no pude asignar ${PROJECT}.vercel.app (¿nombre cogido?); usa $DEPLOY_URL"
cd "$REPO_ROOT"; rm -rf "$DEPLOY_DIR"

echo "==> Verificando que ${APP_URL} sirve…"
# ponytail: si el subdominio vercel.app está retenido por la plataforma darán
# NOT_FOUND aunque todo diga READY — tocará recrear el proyecto con otro nombre
# (lección de la instancia demo, 2026-07-09).
for i in $(seq 1 15); do
  curl -s -m 10 "$APP_URL/agenda" | grep -q objetivo && { echo "    OK"; break; }
  [ "$i" = 15 ] && echo "    AVISO: ${APP_URL} aún no responde; comprueba dominio/propagación"
  sleep 10
done

# registro de instancias (sin secretos)
mkdir -p "$REPO_ROOT/docs"
printf '| %s | %s | %s | %s | %s |\n' "$SLUG" "$APP_URL" "$REF" "$ADMIN_EMAIL" "$(date +%F)" >> "$REPO_ROOT/docs/INSTANCIAS.md"

cat <<EOF

============================================================
Instancia lista: $APP_URL
  Supabase ref:  $REF
  Admin:         $ADMIN_EMAIL / $ADMIN_PASSWORD  (cámbiala al entrar)

Pasos manuales pendientes (ver docs/PROVISIONING.md):
  1. Google Cloud Console → añadir redirect URI:
     ${APP_URL}/api/google/callback
  2. Stripe del cliente → claves live + webhook checkout.session.completed
     → ${APP_URL}/api/stripe/webhook → vercel env add STRIPE_SECRET_KEY /
     STRIPE_WEBHOOK_SECRET en el proyecto ${PROJECT} y redeploy.
  3. Calendly (opcional): el cliente lo conecta en Ajustes → Integraciones.
  4. Personalizar landing_config (marca, video, textos) en Recursos.
============================================================
EOF

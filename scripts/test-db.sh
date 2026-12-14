#!/usr/bin/env bash
# Corre los tests pgTAP contra la base LOCAL, sin resetearla.
#
# ¿Por qué no `supabase test db` aquí? Porque puede recrear la base local y llevarse por
# delante los datos que tengas sembrados (el coach de pruebas, el plan de nutrición…).
# Esto ejecuta los mismos ficheros con psql sobre el contenedor que ya está corriendo, y
# cada test va dentro de su propia transacción con rollback, así que no deja rastro.
#
# En CI sí se usa `supabase test db` (.github/workflows/db-tests.yml), porque allí la base
# es efímera y limpia, y además así se comprueba que la cadena de migraciones aplica
# entera desde cero.
#
# Uso:  ./scripts/test-db.sh   (o  npm run test:db)

set -euo pipefail

CONTAINER="${SUPABASE_DB_CONTAINER:-supabase_db_todoenuno}"

docker ps --format '{{.Names}}' | grep -qx "$CONTAINER" || {
  echo "ERROR: no encuentro el contenedor '$CONTAINER'. ¿Has hecho 'supabase start'?"
  echo "       (si tu proyecto local se llama distinto: SUPABASE_DB_CONTAINER=... $0)"
  exit 1
}

# pgTAP no viene instalado de serie en la base local: sin esto, plan()/is() no existen y
# todos los ficheros fallan con "function plan(integer) does not exist".
# client-min-messages=warning en vez de 2>/dev/null: silencia el NOTICE de "ya existe"
# sin tragarse un error de verdad
docker exec -i -e PGOPTIONS='--client-min-messages=warning' "$CONTAINER" \
  psql -U postgres -d postgres -q \
  -c "create extension if not exists pgtap with schema extensions;" >/dev/null

FAIL=0
TOTAL_OK=0
for f in supabase/tests/*.sql; do
  OUT=$(docker exec -i "$CONTAINER" psql -U postgres -d postgres -q -t -A \
        -c "set search_path to public, extensions;" -f - < "$f" 2>&1 || true)
  OK=$(printf '%s' "$OUT" | grep -c '^ok' || true)
  NOK=$(printf '%s' "$OUT" | grep -c '^not ok' || true)
  TOTAL_OK=$((TOTAL_OK + OK))
  printf '  %-36s ok=%-4s fallos=%s\n' "$(basename "$f")" "$OK" "$NOK"
  if [ "$NOK" != "0" ] || [ "$OK" = "0" ]; then
    printf '%s' "$OUT" | grep -E '^(not ok|#|ERROR|psql)' | head -10 | sed 's/^/       /'
    FAIL=1
  fi
done

echo
if [ "$FAIL" = "0" ]; then
  echo "  TODO OK — $TOTAL_OK asserts en verde"
else
  echo "  HAY FALLOS (arriba el detalle)"
  exit 1
fi

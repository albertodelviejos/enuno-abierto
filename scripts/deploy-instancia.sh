#!/bin/bash
# Despliega HEAD del repo a una instancia Vercel (mismo patrón que provision.sh).
# Uso: scripts/deploy-instancia.sh <proyecto-vercel>   p. ej. enuno-alejandro
# Las instancias con integración git (demo-enuno) NO necesitan esto: se
# despliegan solas al hacer push a main.
set -euo pipefail
PROJECT="${1:?uso: deploy-instancia.sh <proyecto-vercel>}"
SCOPE="${VERCEL_SCOPE:-team_lr9Vm0w49fcdxVQmEdPjlKkZ}"
REPO_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
D=$(mktemp -d)
trap 'rm -rf "$D"' EXIT
git -C "$REPO_ROOT" archive HEAD | tar -x -C "$D"
cd "$D"
vercel link --yes --project "$PROJECT" --scope "$SCOPE" >/dev/null
vercel --prod --yes

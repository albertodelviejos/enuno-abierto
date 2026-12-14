# El contrato que agent-runner espera de cada repo: setup, check, preview.
#
# Son los tres comandos que el runner conoce, para que sea agnóstico al stack.
# Lo que hay detrás puede cambiar sin tocar el runner.

.PHONY: setup check lint preview

# Idempotente. `npm ci` y no `npm install` a propósito: install reescribe
# package-lock.json y ese cambio acababa colándose en cada pull request como
# una modificación que nadie hizo.
setup:
	npm ci --no-audit --no-fund

# La puerta que el agente tiene que pasar antes de entregar. Es lo mismo que
# comprueba .github/workflows/ci.yml en cada PR, menos el build.
#
# - typecheck;
# - lint, que desde diciembre de 2026 sale limpio: un error nuevo es tuyo;
# - `npm test`, que ejecuta todos los scripts/test-*.mjs (harnesses con
#   mocks, sin base de datos ni red). Un test nuevo se añade con ese nombre y
#   entra solo, aquí y en CI.
#
# Sigue siendo una puerta floja: los harnesses cubren unos pocos flujos y lo
# demás lo ve Alberto abriendo el preview. Los tests de base de datos (pgTAP)
# no están aquí porque necesitan Docker: `npm run test:db` o el workflow
# db-tests.yml.
check:
	npx tsc --noEmit
	npm run lint
	npm test

lint:
	npm run lint

# Vercel construye el preview desde la rama en cuanto se hace push. Un worker
# con credenciales de despliegue es un worker que puede romper producción
# desde un run malo.
preview:
	@echo "El preview lo publica Vercel al empujar la rama; aquí no hay nada que hacer."

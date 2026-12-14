# Migraciones: cómo se aplican y cómo saber qué hay aplicado

Hay **una sola base** (el pool, ver `docs/INSTANCIAS.md`) para todos los negocios y para la
app Flutter. Aplicar una migración es una decisión con testigos (`CLAUDE.md`): nunca se
aplica sola, ni desde un agente.

## Aplicar una migración

1. Escribe el fichero en `supabase/migrations/AAAAMMDDhhmmss_nombre.sql`. El prefijo es la
   versión: tiene que ser mayor que la del último fichero.
2. Sube `SCHEMA_EXPECTED` en `src/lib/schema-expected.ts` a ese mismo prefijo, en el mismo
   commit. Si no, `node scripts/test-schema-expected.mjs` falla.
3. Si cambia algo que use la app móvil, `supabase/tests/09_contrato_movil_test.sql` se pone
   rojo. Añadir es seguro; cambiar o quitar, no (`AGENTS.md`).
4. PR. CI pasa los tests pgTAP sobre una base limpia (`db-tests.yml`).
5. Aplica **antes** de mergear la web que la usa: Actions → *Aplicar migraciones a
   producción* → Run workflow.
   - Sin marcar «aplicar», enseña qué entraría (dry run).
   - Marcando «aplicar», lo aplica.
   - Las dos ejecuciones esperan la aprobación de un revisor del entorno `produccion`.

   Si el repo no puede tener ese entorno con revisores, aplícala a mano: ver
   [Sin revisores: aplicar a mano](#sin-revisores-aplicar-a-mano).
6. Mergea. Tras el despliegue, `post-deploy.yml` comprueba que la base no va por detrás.
   - Si mergeas antes de aplicar, `/api/health` responde 503 hasta que se aplique.

> **Aviso: el nombre del fichero tiene que coincidir con la versión registrada.** Hasta ahora
> las migraciones se han aplicado con `apply_migration` desde el MCP de Supabase. Esa vía
> registra en `supabase_migrations.schema_migrations` una versión **distinta** a la del
> fichero: la hora a la que se aplicó. Por eso se renombra el fichero después, con la versión
> que quedó registrada (ver `20261213175404_stripe_eventos.sql` y los dos siguientes).
>
> Si alguien vuelve a aplicar por el MCP y no renombra, `supabase db push` falla con
> «Remote migration versions not found in local migrations directory». Y si se fuerza, la
> intentaría aplicar otra vez. Se arregla renombrando el fichero o con
> `supabase migration repair`.

## Saber qué hay aplicado

| Cómo | Qué dice |
|---|---|
| `curl -H "Authorization: Bearer $CRON_SECRET" https://enuno.app/api/health` | versión esperada por el código desplegado, versión de la base y si va al día |
| `curl https://enuno.app/api/health` | solo `{ ok }`: 200 al día o por delante, 503 por detrás o sin respuesta |
| `select public.schema_version();` (SQL editor) | la versión **más alta** aplicada |
| `supabase migration list --linked` | la lista entera, local contra remoto. Es la única que ve un hueco: una migración intermedia sin aplicar |

## Los workflows

- **`db-tests.yml`** se lanza en cada push o PR que toque `supabase/`. Levanta Supabase con
  CLI 2.117.0, aplica todas las migraciones desde cero y pasa `supabase/tests/`. No toca
  producción.
- **`db-push.yml`** se lanza solo a mano y va en el entorno `produccion`.
  1. `supabase link`.
  2. `supabase db push --dry-run`, que enseña lo que aplicaría.
  3. Si se marcó «aplicar», `supabase db push` y el historial resultante.
  - Usa la misma versión del CLI que los tests.
  - Si se lanza desde una rama que no es `main`, avisa.
- **`post-deploy.yml`** se lanza tras cada despliegue de producción de Vercel
  (`deployment_status`).
  - Llama a `/api/health` del despliegue y falla si responde 503 o no se puede comprobar.
  - No arregla nada: avisa de que la web desplegada espera una migración que no está.

## Lo que hay que configurar en GitHub

> **Necesita un repo público o un plan de pago de GitHub** (Pro, Team o Enterprise). En un repo
> privado de una cuenta gratuita, GitHub no deja:
> - poner revisores obligatorios a un entorno (responde 422, por el plan);
> - proteger ramas ni crear *rulesets* (responde 403, «Upgrade to GitHub Pro»), así que
>   tampoco hay checks obligatorios en `main`.
>
> En ese caso **no crees el entorno `produccion`**. Sin revisores no hay testigo: cualquiera
> con escritura en el repo, o un agente con tu sesión de `gh`, podría aplicar migraciones sin
> que nadie lo apruebe. Aplica a mano, como se explica en la sección siguiente.

Entorno **`produccion`** (Settings → Environments → New environment):
- **Required reviewers**: tú, y quien deba ser testigo. Sin revisores, el workflow aplica sin
  aprobación y se pierde el sentido.
- Opcional: *Deployment branches* → solo `main`. Impide aplicar migraciones de una rama sin
  mergear, pero entonces la migración tiene que mergearse antes que la web, en su propio PR.
- **Secretos del entorno**. Sin ellos, `db-push.yml` falla en el primer paso sin tocar nada:
  - `SUPABASE_ACCESS_TOKEN`: token personal de Supabase (Account → Access Tokens).
  - `SUPABASE_DB_PASSWORD`: contraseña de Postgres del proyecto.
  - `SUPABASE_PROJECT_REF`: el ref del pool.

Secretos y variables **del repositorio**, para `post-deploy.yml`. Todos son opcionales:
- Secreto `CRON_SECRET`: el mismo valor que en Vercel. Sin él, el job solo sabe si la base
  va bien o mal, sin versiones.
- Secreto `VERCEL_AUTOMATION_BYPASS_SECRET`: si la protección de despliegues de Vercel tapa
  la URL del despliegue. Se ve porque el job falla con 401 o 302.
- Variable `HEALTH_BASE_URL` (p. ej. `https://enuno.app`): la otra salida para el mismo caso.
  Llama al dominio de producción en vez de a la URL del despliegue.

## Sin revisores: aplicar a mano

Si el repo no puede tener el entorno `produccion` con revisores (sección anterior), la
migración la aplica a mano una persona desde su máquina, con el CLI de Supabase. El testigo es
quien la lanza, así que deja constancia en el PR: quién la aplicó y cuándo.

Desde la rama del PR, **antes** de mergear:

```bash
supabase link --project-ref <ref del pool>
supabase db push --dry-run   # qué migraciones entrarían
supabase db push             # las aplica
```

- Usa la misma versión del CLI que `db-tests.yml` (2.117.0): lo que se aplica es lo que se
  probó.
- `supabase db push` pide la contraseña de Postgres del proyecto, o la lee de
  `SUPABASE_DB_PASSWORD`.
- Registra la versión **del fichero**. A diferencia de `apply_migration` del MCP (ver el aviso
  de arriba), no hay que renombrar nada después.
- Después, comprueba que la base va al día con `/api/health` o con
  `supabase migration list --linked` (ver [Saber qué hay aplicado](#saber-qué-hay-aplicado)).
  Ya puedes mergear.

## Staging (opción, no creada)

Hoy no hay base de staging, y no está claro contra qué base trabajan los previews de Vercel.
Depende de las variables del entorno *Preview* en Vercel. Si son las de producción, un
preview escribe en la base real.

Opciones, con su coste. Los precios son orientativos: compruébalos en supabase.com/pricing.
- **Un segundo proyecto Supabase para previews.** Se aplican ahí las migraciones primero, con
  este mismo workflow y otro entorno, y Vercel *Preview* apunta a él.
  - En el plan gratuito no cuesta dinero, pero se pausa tras unos días sin uso.
  - En Pro son unos 10 $/mes de cómputo.
  - El coste real es mantenerlo: datos de prueba, migraciones aplicadas dos veces y
    secretos duplicados.
- **Supabase Branching.** Crea una base efímera por PR a partir de `supabase/migrations/`.
  - Es lo más automático.
  - Necesita plan de pago, se cobra por horas de rama y hay que integrarlo con Vercel.
- **Nada**, como ahora. La red es `db-tests.yml` (base limpia en CI) y la aprobación manual.
  Es barato, pero ningún preview prueba la migración contra datos reales.

@AGENTS.md

## Protocolo de agente autónomo

Cuando te ejecuten en modo headless sobre una tarea, no hay nadie al otro
lado para responderte en tiempo real. Reglas:

1. Trabaja en la rama actual. Haz commits pequeños y frecuentes.
2. Antes de terminar ejecuta `make check`. Si falla, arréglalo o reporta `failed`.
3. **Siempre** escribe `.agent-result.json` en la raíz antes de salir —
   también si fallas o te bloqueas. Un run sin ese fichero es un run perdido.
4. Antes de escribir `.agent-result.json`, commitea todo lo que tengas,
   aunque esté incompleto.
5. Si necesitas una decisión de producto o información que no está en el
   repo, no la inventes: reporta `needs_input` con una pregunta concreta
   y cerrada, y sal.
6. Nunca hagas merge a la rama por defecto. Nunca hagas push forzado.
   Nunca toques ficheros fuera del `file_scope` de la tarea.
7. No añadas dependencias nuevas sin declararlo en el `summary`.

### La base de datos no se toca

En este proyecto las migraciones se aplican **a mano**, y la de producción no
se parece a la de `.env.local`. Escribe el `.sql` en `supabase/migrations/`,
explica en `notes` qué hace y qué habría que revisar, y ahí te paras. No la
ejecutes: ni contra producción, ni contra la instancia local, ni "sólo para
comprobar que funciona". Aplicarla es una decisión con testigos.

Lo mismo con cualquier script que escriba en Supabase o mande correos.

### Sobre `make check`

Es `tsc --noEmit` + `npm run lint` + `npm test`, lo mismo que el CI de la app
(`.github/workflows/ci.yml`). Lint está en 0 errores: si tu cambio mete uno,
arréglalo; no lo desactives. `npm test` ejecuta los `scripts/test-*.mjs`, pruebas
con mocks sin red ni base de datos; uno nuevo entra solo si sigue ese nombre.
Los tests pgTAP de `supabase/tests/` no están aquí: solo corren en CI
(`db-tests.yml`), porque necesitan levantar Supabase.

Sigue siendo una puerta parcial: no hay tests de interfaz ni de extremo a
extremo. Di en `summary` cómo probar el cambio a mano.

### El fichero .agent-result.json

```json
{
  "status": "to_test",
  "summary": "Qué hiciste, cómo, y cómo probarlo a mano. Markdown.",
  "branch": "task/1a2b-lo-que-sea",
  "files_changed": ["src/..."],
  "checks_passed": true,
  "notes": "deuda, riesgos, dependencias nuevas"
}
```

`status` es `to_test`, `needs_input` o `failed`. Con `needs_input` el campo
`question` es obligatorio y `summary` no; con los otros dos, al revés. Un
fichero ausente o que no valide se trata como run fallido.

// Errores de Supabase que no se pueden tragar.
//
// Una consulta de supabase-js no lanza: devuelve { data, error }. Si nadie mira `error`,
// un fallo (RLS, una columna que no existe, la base caída) se convierte en `data: null`
// y de ahí en «vacío» (`?? []`), que en un KPI, una lista de pagos o una escritura
// significa otra cosa. Aquí hay dos formas de no perderlo:
//
// - `must(resultado, contexto)`, en servidor: devuelve `data` o LANZA. En un server
//   component lo pinta el error.tsx más cercano (con la referencia del digest) y lo
//   registra src/instrumentation.ts. En una ruta API se prefiere responder el 500 a mano
//   (`if (error) …`) cuando la ruta ya tiene su formato de error.
// - `mutate(consulta, mensaje)`, en el navegador: para escrituras desde componentes de
//   cliente. No lanza; devuelve `{ error }` con un texto para enseñar con el patrón de
//   avisos de la UI (`setError(...)` + `<p className="text-sm text-danger">`) en vez de
//   dar el cambio por hecho.
//
// Sin "server-only": lo importan los dos lados.

// Lo que tienen en común PostgrestError, StorageError y AuthError.
type ErrorLike = { message: string; code?: string };

type Result = { data: unknown; error: ErrorLike | null };

// El `data` de la rama sin error. Se saca del tipo entero (no se infiere un T suelto):
// con la unión éxito | fallo de supabase-js, inferir T desde las dos ramas da `{}` en
// cuanto `data` puede ser null (maybeSingle). Si el tipo no está discriminado por
// `error`, queda el `data` tal cual.
type DataOf<R> = R extends { data: infer D; error: infer E }
  ? null extends E
    ? D
    : never
  : never;

export class SupabaseError extends Error {
  readonly code: string | undefined;

  constructor(context: string, cause: ErrorLike) {
    super(`${context}: ${cause.message}`, { cause });
    this.name = "SupabaseError";
    this.code = cause.code;
  }
}

export function must<R extends Result>(result: R, context: string): DataOf<R> {
  if (result.error !== null) throw new SupabaseError(context, result.error);
  return result.data as DataOf<R>;
}

// Para consultas con { count: "exact", head: true }, donde lo que importa es count.
export function mustCount(
  result: { count: number | null; error: ErrorLike | null },
  context: string
): number {
  if (result.error) throw new SupabaseError(context, result.error);
  return result.count ?? 0;
}

export const SAVE_FAILED = "No se pudo guardar. Inténtalo de nuevo.";

export type Mutation<T> =
  | { data: T; error: null }
  | { data: null; error: string };

// Ejecuta una escritura (o RPC) desde el navegador y traduce el fallo a un mensaje para
// el usuario. El detalle de PostgREST va a la consola (el usuario no gana nada leyendo
// «violates row-level security policy»). Uso:
//
//   const { error } = await mutate(supabase.from("x").update(p).eq("id", id));
//   if (error) return setError(error);
export async function mutate<R extends Result>(
  query: PromiseLike<R>,
  message: string = SAVE_FAILED
): Promise<Mutation<DataOf<R>>> {
  const result = await query;
  if (result.error !== null) {
    console.error(message, result.error);
    return { data: null, error: message };
  }
  return { data: result.data as DataOf<R>, error: null };
}

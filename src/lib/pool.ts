/**
 * `fn` sobre cada elemento, con como mucho `limit` llamadas en vuelo a la vez. Devuelve
 * los resultados en el orden de entrada. Si `fn` lanza, se propaga (como Promise.all):
 * quien quiera seguir con los demás captura dentro de `fn`.
 *
 * Para los crons: en serie, cada elemento esperaba a que el anterior terminase sus
 * viajes a Supabase o al push; todos a la vez, mil elementos serían mil conexiones.
 */
export async function mapPool<T, R>(
  items: readonly T[],
  limit: number,
  fn: (item: T, index: number) => Promise<R>
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      results[i] = await fn(items[i], i);
    }
  };
  await Promise.all(
    Array.from({ length: Math.min(Math.max(1, limit), items.length) }, worker)
  );
  return results;
}

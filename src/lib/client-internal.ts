import type { Tables } from "@/lib/supabase/database.types";

// Lo que el equipo escribe sobre un cliente (notas, anamnesis, semáforo, alertas
// comerciales y de riesgo) vive en client_internal, una tabla 1:1 con clients que el
// cliente no puede leer (migración 20261214105227_permisos_internos). Las columnas del
// mismo nombre siguen en clients por compatibilidad con la app Flutter, pero están
// siempre vacías: un trigger desvía a client_internal lo que se escriba en ellas.
//
// Para leer: embeber la tabla en la consulta de clients («*, client_internal(*)») y pasar
// la fila por withInternal(), que pone los valores de verdad donde los componentes los
// esperan (client.notes, client.health_level…).
// Para escribir: actualizar client_internal por client_id, nunca clients.

export type ClientInternal = Tables<"client_internal">;

type Embedded = { client_internal: ClientInternal | null };

/**
 * Superpone a la fila de clients los campos de su fila de client_internal embebida.
 * Sin fila embebida (no debería pasar: la base la crea con el cliente) se quedan los
 * valores vacíos de clients.
 */
export function withInternal<T extends Embedded>(row: T): Omit<T, "client_internal"> {
  const { client_internal: internal, ...rest } = row;
  if (!internal) return rest;
  // client_id y account_id son los de la ficha: no hace falta copiarlos
  const fields: Partial<ClientInternal> = { ...internal };
  delete fields.client_id;
  delete fields.account_id;
  return { ...rest, ...fields };
}

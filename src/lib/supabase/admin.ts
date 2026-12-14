import "server-only";
import { createClient } from "@supabase/supabase-js";
import type { AppDatabase } from "./app-database";
import { publicEnv, serverEnv } from "@/lib/env";

// Cliente con la service role key: se salta la RLS y NO lleva la sesión del usuario,
// así que current_account_id() es NULL y el trigger set_account_id no puede sellar el
// negocio. Quien lo use tiene que:
//   · validar antes a quién pertenece cada recurso (negocio del actor, del token, de
//     la firma del webhook…) y filtrar TODAS las lecturas por ese account_id;
//   · escribir account_id explícito en cada insert/upsert;
//   · comprobar el error de cada escritura.
// "server-only" hace que importarlo desde un componente de cliente rompa el build, en
// vez de mandar la clave al navegador. Antes vivía en lib/google.ts (auditoría A7).
export function adminClient() {
  return createClient<AppDatabase>(
    publicEnv.supabaseUrl,
    serverEnv.supabaseServiceRoleKey
  );
}

export type AdminClient = ReturnType<typeof adminClient>;

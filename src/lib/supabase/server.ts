import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import type { SessionDatabase } from "./app-database";
import { publicEnv } from "@/lib/env-public";

export async function createClient() {
  const cookieStore = await cookies();

  return createServerClient<SessionDatabase>(
    publicEnv.supabaseUrl,
    publicEnv.supabaseAnonKey,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options)
            );
          } catch {
            // Llamado desde un Server Component: el proxy refresca la sesión
          }
        },
      },
    }
  );
}

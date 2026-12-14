import { createBrowserClient } from "@supabase/ssr";
import type { SessionDatabase } from "./app-database";
import { publicEnv } from "@/lib/env-public";

export function createClient() {
  return createBrowserClient<SessionDatabase>(
    publicEnv.supabaseUrl,
    publicEnv.supabaseAnonKey
  );
}

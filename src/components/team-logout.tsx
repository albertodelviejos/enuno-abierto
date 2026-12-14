"use client";

import { createClient } from "@/lib/supabase/client";
import { useRouter } from "next/navigation";

export function TeamLogout() {
  const router = useRouter();
  return (
    <button
      onClick={async () => {
        await createClient().auth.signOut();
        router.push("/login");
        router.refresh();
      }}
      className="text-xs opacity-60 hover:opacity-100"
    >
      Cerrar sesión
    </button>
  );
}

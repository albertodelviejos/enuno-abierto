"use client";

import { createClient } from "@/lib/supabase/client";
import { usePathname, useRouter } from "next/navigation";

export function LogoutButton() {
  const router = useRouter();
  const pathname = usePathname();
  if (pathname.startsWith("/app/login")) return null;
  return (
    <button
      onClick={async () => {
        await createClient().auth.signOut();
        router.push("/app/login");
        router.refresh();
      }}
      className="text-xs opacity-60 hover:opacity-100"
    >
      Salir
    </button>
  );
}

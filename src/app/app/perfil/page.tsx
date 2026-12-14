import { createClient } from "@/lib/supabase/server";
import { requireClient } from "@/lib/auth";
import type { Client } from "@/lib/types";
import { AppPerfilForm } from "@/components/app-perfil-form";
import { PushOptIn } from "@/components/push-optin";

export default async function MiPerfilPage() {
  // sin ficha de cliente en el negocio activo, a /app, que lo explica
  const { clientId } = await requireClient();
  const supabase = await createClient();
  const { data: client } = await supabase
    .from("clients")
    .select("*")
    .eq("id", clientId)
    .single();

  if (!client) return null;
  const p = client as Client;

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">Tu perfil</h1>
      <div className="rounded-xl border border-border p-4 text-sm">
        <p className="font-medium">{p.full_name}</p>
        <p className="opacity-60">{p.email}</p>
        {p.program && (
          <p className="mt-1 opacity-60">
            {p.program}
            {p.period_end &&
              ` · hasta ${new Date(p.period_end).toLocaleDateString("es-ES")}`}
          </p>
        )}
      </div>
      <PushOptIn />
      <AppPerfilForm client={p} />
    </div>
  );
}

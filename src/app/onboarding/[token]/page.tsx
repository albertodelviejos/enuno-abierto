import { adminClient } from "@/lib/supabase/admin";
import { OnboardingForm } from "@/components/onboarding-form";
import { Check, Link2Off } from "lucide-react";
import { IconTile } from "@/components/icon-tile";
import { cargarEnlace } from "../enlace";

// el estado del enlace cambia al usarlo: nada de servir una copia guardada
export const dynamic = "force-dynamic";

// Página pública del onboarding. El segmento es el token de onboarding_links (aleatorio,
// de un solo uso y con caducidad). Los enlaces viejos llevaban el id del cliente: ya no
// existen como token y caen en "pide uno nuevo", sin decir si el id era de alguien.
export default async function OnboardingPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const admin = adminClient();
  const enlace = await cargarEnlace(admin, token);

  if (enlace.estado === "invalido" || enlace.estado === "caducado") {
    return (
      <main className="flex flex-1 items-center justify-center px-4 py-10">
        <div className="max-w-md text-center space-y-3">
          <IconTile icon={Link2Off} />
          <h1 className="text-2xl font-semibold">
            {enlace.estado === "caducado"
              ? "Este enlace ha caducado"
              : "Este enlace ya no es válido"}
          </h1>
          <p className="opacity-70">
            Pide a tu coach un enlace nuevo para rellenar el cuestionario y firmar
            el contrato.
          </p>
        </div>
      </main>
    );
  }

  if (enlace.estado === "hecho") {
    const firstName = enlace.nombre.split(" ")[0];
    return (
      <main className="flex flex-1 items-center justify-center px-4 py-10">
        <div className="max-w-md text-center space-y-3">
          <IconTile icon={Check} tone="success" />
          <h1 className="text-3xl font-semibold">¡Todo listo, {firstName}!</h1>
          <p className="opacity-70">
            Tu cuestionario y contrato ya están enviados. Tu coach se pondrá en
            contacto contigo muy pronto.
          </p>
        </div>
      </main>
    );
  }

  const { client, form, firmado } = enlace;
  const { data: config, error } = await admin
    .from("landing_config")
    .select("data")
    .eq("account_id", client.account_id)
    .maybeSingle();
  if (error) throw new Error(`landing_config: ${error.message}`);
  const firstName = client.full_name.split(" ")[0];

  return (
    <main className="flex-1 px-4 py-10">
      <div className="mx-auto max-w-xl space-y-6">
        <div className="space-y-1 text-center">
          <h1 className="text-3xl font-semibold">
            ¡Bienvenido/a, {firstName}!
          </h1>
          <p className="text-sm opacity-70">
            {firmado
              ? "Tu contrato ya está firmado. Solo falta el cuestionario para que tu coach prepare tu programa."
              : "Rellena este cuestionario y firma el contrato para que tu coach prepare tu programa. Te llevará 2 minutos."}
          </p>
        </div>
        <OnboardingForm
          token={token}
          form={form}
          firmado={firmado}
          contractText={
            ((config?.data as Record<string, string>) ?? {}).contract ?? ""
          }
        />
      </div>
    </main>
  );
}

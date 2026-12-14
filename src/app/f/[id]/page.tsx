import { adminClient } from "@/lib/supabase/admin";
import { notFound } from "next/navigation";
import type { AppForm } from "@/lib/types";
import { PublicForm } from "@/components/public-form";
import { Check } from "lucide-react";
import { IconTile } from "@/components/icon-tile";

// Página pública de relleno (estilo Google Forms). El id de la petición es
// el token: quien tiene el link puede responder, sin login.
export default async function PublicFormPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();

  const admin = adminClient();
  const { data: request } = await admin
    .from("form_requests")
    .select("id, submitted_at, form_id, client_id, account_id")
    .eq("id", id)
    .maybeSingle();
  if (!request) notFound();

  const [{ data: form }, { data: client }, { data: landing }] =
    await Promise.all([
      admin.from("forms").select("*").eq("id", request.form_id).single(),
      admin
        .from("clients")
        .select("full_name")
        .eq("id", request.client_id)
        .single(),
      admin
        .from("landing_config")
        .select("data")
        .eq("account_id", request.account_id)
        .maybeSingle(),
    ]);
  if (!form || !client) notFound();

  const firstName = client.full_name.split(" ")[0];
  const brand =
    ((landing?.data as Record<string, unknown>)?.brand as {
      name?: string;
      logo?: string;
    }) ?? {};
  const brandHeader = (brand.name || brand.logo) && (
    <div className="flex items-center gap-2 text-sm opacity-70">
      {brand.logo && (
        // eslint-disable-next-line @next/next/no-img-element -- data URL
        <img
          src={brand.logo}
          alt=""
          className="h-8 w-8 rounded-lg object-contain"
        />
      )}
      {brand.name && <span className="font-medium">{brand.name}</span>}
    </div>
  );

  if (request.submitted_at) {
    return (
      <main className="flex flex-1 items-center justify-center px-4 py-10">
        <div className="max-w-md space-y-3 text-center">
          {brandHeader && <div className="flex justify-center">{brandHeader}</div>}
          <IconTile icon={Check} tone="success" />
          <h1 className="text-3xl font-semibold">¡Gracias, {firstName}!</h1>
          <p className="opacity-70">
            Ya enviaste «{(form as AppForm).name}». Tu coach lo tiene.
          </p>
        </div>
      </main>
    );
  }

  return (
    <main className="flex flex-1 justify-center px-4 py-10">
      <div className="w-full max-w-md space-y-5">
        {brandHeader}
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold">{(form as AppForm).name}</h1>
          <p className="text-sm opacity-60">
            Hola {firstName} rellénalo y dale a enviar; tu coach lo recibe
            al momento.
          </p>
        </div>
        <PublicForm requestId={request.id} form={form as AppForm} />
      </div>
    </main>
  );
}

import { createClient } from "@/lib/supabase/server";
import { fmtDate, fmtTime } from "@/lib/crm";
import { notFound } from "next/navigation";
import { headers } from "next/headers";
import { Check } from "lucide-react";
import { IconTile } from "@/components/icon-tile";

export default async function ConfirmacionPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const host = (await headers()).get("host") ?? "";
  const supabase = await createClient();
  const [{ data: appt }, { data: landing }] = await Promise.all([
    supabase.rpc("appointment_public", { p_id: id }).single(),
    supabase.rpc("landing_by_host", { p_host: host }),
  ]);

  if (!appt) notFound();
  const { starts_at, closer_name } = appt;
  const cfg = (landing as { config?: Record<string, string> } | null)?.config ??
    {};

  return (
    <main className="flex-1 px-4 py-10">
      <div className="mx-auto max-w-xl space-y-6 text-center">
        <IconTile icon={Check} tone="success" />
        <h1 className="text-3xl font-semibold">¡Cita confirmada!</h1>
        <p className="text-lg">
          Nos vemos el <strong className="capitalize">{fmtDate(starts_at)}</strong> a
          las <strong>{fmtTime(starts_at)}</strong> con {closer_name}.
        </p>

        {cfg.video_url && (
          <div className="aspect-video overflow-hidden rounded-xl border border-border">
            <iframe
              src={cfg.video_url}
              className="h-full w-full"
              allowFullScreen
            />
          </div>
        )}

        <div className="space-y-4 rounded-xl border border-border p-5 text-left text-sm">
          {cfg.prep && (
            <div>
              <h2 className="font-medium">Antes de la llamada</h2>
              <p className="opacity-70">{cfg.prep}</p>
            </div>
          )}
          {cfg.cancel_policy && (
            <div>
              <h2 className="font-medium">Política de cancelación</h2>
              <p className="opacity-70">{cfg.cancel_policy}</p>
            </div>
          )}
          {cfg.contact && (
            <div>
              <h2 className="font-medium">¿Dudas?</h2>
              <p className="opacity-70">{cfg.contact}</p>
            </div>
          )}
        </div>
      </div>
    </main>
  );
}

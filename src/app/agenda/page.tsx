import { createClient } from "@/lib/supabase/server";
import type { SuccessStory } from "@/lib/types";
import { BookingForm } from "@/components/booking-form";
import { headers } from "next/headers";

export const dynamic = "force-dynamic";

export default async function AgendaPage({
  searchParams,
}: {
  searchParams: Promise<{ ref?: string }>;
}) {
  // RET-03: ?ref=CODIGO — el enlace de referido de un cliente
  const { ref } = await searchParams;
  // multi-tenant: el account sale del host (<slug>.enuno.app o dominio propio).
  // La RLS restrictive bloquea el read directo de landing/casos sin JWT, así que
  // branding + config + casos vienen de landing_by_host (security definer, anon).
  const host = (await headers()).get("host") ?? "";
  const supabase = await createClient();
  // página pública: si falla se enseña la landing por defecto, pero queda en el log
  const { data: landingData, error: landingError } = await supabase.rpc("landing_by_host", {
    p_host: host,
  });
  if (landingError) console.error("landing_by_host", landingError.message);
  const landing = (landingData ?? null) as {
    config?: Record<string, string>;
    stories?: SuccessStory[];
  } | null;

  const cfg = landing?.config ?? {};
  const stories = landing?.stories ?? [];

  return (
    <main className="flex-1 px-4 py-10">
      <div className="mx-auto max-w-xl space-y-8">
        <div className="space-y-2 text-center">
          <h1 className="text-3xl font-semibold">
            {cfg.headline || "Agenda tu llamada"}
          </h1>
          {cfg.subheadline && (
            <p className="text-sm opacity-70">{cfg.subheadline}</p>
          )}
        </div>

        {cfg.video_url && (
          <div className="aspect-video overflow-hidden rounded-xl border border-border">
            <iframe
              src={cfg.video_url}
              className="h-full w-full"
              allowFullScreen
            />
          </div>
        )}

        <BookingForm refCode={ref} />

        {stories.length ? (
          <section className="space-y-3">
            <h2 className="text-lg font-medium">Casos de éxito</h2>
            {stories.map((s) => (
              <div
                key={s.id}
                className="rounded-xl border border-border p-4 text-sm"
              >
                <p className="font-medium">{s.name}</p>
                <p className="opacity-70">{s.problem}</p>
                {s.video_url && (
                  <a
                    href={s.video_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="underline opacity-80"
                  >
                    Ver su historia
                  </a>
                )}
              </div>
            ))}
          </section>
        ) : null}
      </div>
    </main>
  );
}

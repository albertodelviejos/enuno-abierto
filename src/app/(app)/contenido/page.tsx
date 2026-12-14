import { createClient } from "@/lib/supabase/server";
import type { AiRule, ContentIdea, ContentPiece } from "@/lib/types";
import { ContentWeeks } from "@/components/content-weeks";
import { ContentBoard } from "@/components/content-board";
import { ContentBank } from "@/components/content-bank";
import { AiRulesSettings } from "@/components/ai-rules-settings";


export default async function ContenidoPage() {
  const supabase = await createClient();
  const [
    { data: weeks },
    { data: pieces },
    { data: rules },
    { data: ideas },
    { data: landing },
    { data: team },
  ] = await Promise.all([
    supabase.from("content_weeks").select("*").order("week_start", { ascending: false }),
    supabase.from("content_pieces").select("*").order("created_at", { ascending: false }),
    supabase.from("ai_rules").select("*").eq("scope", "contenido").order("id"),
    supabase.from("content_ideas").select("*").order("created_at", { ascending: false }),
    supabase.from("landing_config").select("data").maybeSingle(),
    supabase.from("profiles").select("*").eq("active", true).order("full_name"),
  ]);

  return (
    <div className="max-w-3xl space-y-10">
      <h1 className="text-xl font-semibold">Contenido</h1>
      <ContentWeeks weeks={weeks ?? []} />
      <ContentBoard
        pieces={(pieces as ContentPiece[]) ?? []}
        weeks={weeks ?? []}
        team={team ?? []}
      />
      <ContentBank ideas={(ideas as ContentIdea[]) ?? []} />
      <AiRulesSettings
        scope="contenido"
        briefKey="brand_brief"
        title="Marca e IA"
        description="El brief y las reglas se inyectan en cada guión que genera la IA."
        briefLabel="Brief de marca (voz, tono, filosofía, a quién hablamos, qué no decir)"
        briefPlaceholder="Ej. Hablamos claro y sin miedo al movimiento. Nada de reposo como solución. Tuteamos. Público: 30-50 años con dolor crónico que ya probó de todo…"
        rulePlaceholder='Nueva regla (ej. "nunca prometer curas, hablar de mejorar")'
        data={(landing?.data as Record<string, unknown>) ?? {}}
        rules={(rules as AiRule[]) ?? []}
      />
    </div>
  );
}

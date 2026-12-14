import { adminClient } from "@/lib/supabase/admin";

// EXT-03: volcado de leads a la herramienta de setter IA (webhook saliente).
// 'lead.new' = lead sin cita (que lo trabaje el setter);
// 'lead.booked' = ya agendó (el setter desactiva su automatización).
export async function notifySetter(
  event: "lead.new" | "lead.booked",
  lead: {
    id: string;
    full_name: string;
    email: string;
    phone: string;
    account_id: string;
  }
) {
  try {
    const { data, error } = await adminClient()
      .from("landing_config")
      .select("data")
      .eq("account_id", lead.account_id)
      .maybeSingle();
    // no bloquea, pero un lead que no llega al setter tiene que verse en algún sitio
    if (error) {
      console.error("notifySetter landing_config", error.message);
      return;
    }
    const url = (data?.data as { setter_webhook_url?: string } | null)
      ?.setter_webhook_url;
    if (!url) return;
    await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ event, lead }),
      signal: AbortSignal.timeout(5000),
    });
  } catch {
    // ponytail: fire-and-forget; si el setter no responde, no bloquea el flujo
  }
}

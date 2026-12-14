import type { adminClient } from "@/lib/supabase/admin";
import type { AppForm } from "@/lib/types";

// Estado de un enlace de onboarding (/onboarding/<token>). Lo usan la página y la ruta
// de envío para decidir lo mismo con las mismas reglas; complete_onboarding() lo vuelve
// a comprobar todo dentro de la transacción.
//
// El token es onboarding_links.id: aleatorio, de un solo uso y con caducidad. Antes el
// enlace llevaba el id del cliente, el mismo que sale en las URLs del panel (N13).

type Admin = ReturnType<typeof adminClient>;

export const TOKEN_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type Enlace =
  // no existe: entre otros, todos los enlaces viejos con el id del cliente
  | { estado: "invalido" }
  | { estado: "caducado" }
  // ya enviado, o nada pendiente
  | { estado: "hecho"; nombre: string }
  | {
      estado: "pendiente";
      client: { id: string; full_name: string; account_id: string };
      form: AppForm | null;
      // contrato ya firmado y falta el cuestionario: solo se pide eso
      firmado: boolean;
    };

export async function cargarEnlace(admin: Admin, token: string): Promise<Enlace> {
  if (!TOKEN_RE.test(token)) return { estado: "invalido" };

  const { data: link, error } = await admin
    .from("onboarding_links")
    .select("client_id, account_id, expires_at, used_at")
    .eq("id", token)
    .maybeSingle();
  if (error) throw new Error(`onboarding_links: ${error.message}`);
  if (!link) return { estado: "invalido" };

  // el account sale del enlace, y la ficha tiene que ser de ese mismo negocio
  const { data: client, error: clientError } = await admin
    .from("clients")
    .select("id, full_name, account_id")
    .eq("id", link.client_id)
    .eq("account_id", link.account_id)
    .maybeSingle();
  if (clientError) throw new Error(`clients: ${clientError.message}`);
  if (!client) return { estado: "invalido" };

  if (link.used_at) return { estado: "hecho", nombre: client.full_name };
  if (new Date(link.expires_at).getTime() <= Date.now()) {
    return { estado: "caducado" };
  }

  const [formRes, contractRes] = await Promise.all([
    admin
      .from("forms")
      .select("*")
      .eq("account_id", link.account_id)
      .eq("kind", "onboarding")
      .eq("active", true)
      .order("created_at")
      .limit(1)
      .maybeSingle(),
    admin
      .from("contracts")
      .select("client_id")
      .eq("client_id", client.id)
      .maybeSingle(),
  ]);
  if (formRes.error) throw new Error(`forms: ${formRes.error.message}`);
  if (contractRes.error) throw new Error(`contracts: ${contractRes.error.message}`);
  const form = (formRes.data as AppForm | null) ?? null;
  const firmado = Boolean(contractRes.data);

  if (firmado) {
    // contratos de cuando el cuestionario fallaba al guardarse (§6): si falta, se pide
    if (!form) return { estado: "hecho", nombre: client.full_name };
    const { data: sub, error: subError } = await admin
      .from("form_submissions")
      .select("id")
      .eq("client_id", client.id)
      .eq("form_id", form.id)
      .limit(1)
      .maybeSingle();
    if (subError) throw new Error(`form_submissions: ${subError.message}`);
    if (sub) return { estado: "hecho", nombre: client.full_name };
  }

  return { estado: "pendiente", client, form, firmado };
}

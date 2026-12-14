import { headers } from "next/headers";
import { adminClient } from "@/lib/supabase/admin";

// Branding del coach resuelto por el Host (subdominio o dominio propio), vía
// branding_by_host (security definer, anon). Sirve al manifest dinámico de la PWA y a la
// cabecera de /app. Cae a EnUno si el host no resuelve (p.ej. localhost).
//
// La cadena de fallbacks (landing_config.data.brand -> accounts -> literales) vive en SQL,
// dentro de branding_for_account (20260803010000_branding_sin_host.sql). La app nativa no
// tiene Host y llama a my_branding(), que comparte esa misma función: así web y móvil
// pintan exactamente la misma marca en vez de mantener dos copias de la lógica.
//
// Los valores por defecto de aquí abajo NO son una segunda copia de esa cadena: cubren el
// caso en que la RPC devuelve null (host desconocido, localhost) o falla.
export type Branding = {
  name: string;
  logo: string | null; // data URL o URL del logo del coach
  color: string;
  accountId: string | null;
};

type BrandingRow = {
  account_id?: string;
  name?: string;
  logo?: string | null;
  color?: string;
} | null;

export async function getBranding(): Promise<Branding> {
  const host = (await headers()).get("host") ?? "";
  let b: BrandingRow = null;
  try {
    const { data } = await adminClient().rpc("branding_by_host", { p_host: host });
    b = (data ?? null) as BrandingRow;
  } catch {
    b = null;
  }
  return {
    name: b?.name || "enuno",
    logo: b?.logo || null,
    color: b?.color || "#326cf5",
    accountId: b?.account_id ?? null,
  };
}

import "server-only";
import { adminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { accountOrigin, accountUrl, type AccountHost } from "@/lib/account-url";

// accountUrl() con el negocio leído de la base. Si la lectura falla, el enlace cae a
// SITE_URL (sigue funcionando, sin la marca del negocio) y el fallo queda en el log: un
// correo o un enlace de pago no deben dejar de salir por esto.

// Negocio por id, con service role. Solo para un id que la ruta ya ha verificado (el
// negocio del actor, el de la fila que se acaba de tocar), nunca para uno que mande el
// navegador.
export async function accountHostById(
  accountId: string | null | undefined
): Promise<AccountHost | null> {
  if (!accountId) return null;
  const { data, error } = await adminClient()
    .from("accounts")
    .select("slug, custom_domain")
    .eq("id", accountId)
    .maybeSingle();
  if (error) {
    console.error("accountUrl: negocio sin leer", accountId, error.message);
    return null;
  }
  return data;
}

export async function accountUrlById(
  accountId: string | null | undefined,
  path = "/"
): Promise<string> {
  return accountUrl(await accountHostById(accountId), path);
}

// Origen del negocio activo de la sesión, para las páginas del panel que pasan enlaces
// a componentes de cliente. La RLS de accounts («ver la propia») deja ver solo ese.
export async function myAccountOrigin(): Promise<string> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("accounts")
    .select("slug, custom_domain")
    .maybeSingle();
  if (error) console.error("accountUrl: negocio de la sesión sin leer", error.message);
  return accountOrigin(data);
}

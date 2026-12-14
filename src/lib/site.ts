import { headers } from "next/headers";
import { PLATFORM_DOMAIN, SITE_URL } from "@/lib/account-url";

// enuno.app es el dominio comercial. Los demás hosts que sirve este mismo repo son de
// coaches (subdominios tipo demo.enuno.app y dominios propios), y responden el MISMO HTML
// en /, /privacidad y /terminos. Si Google los indexa ve N copias de la landing y reparte
// la autoridad entre todas. De ahí que robots, sitemap y las canónicas se decidan por Host.
// SITE_URL vive con accountUrl() en lib/account-url.ts; se reexporta para no cambiar a
// quien ya lo importaba de aquí.
export { SITE_URL };

const HOSTS_ENUNO = new Set([PLATFORM_DOMAIN, `www.${PLATFORM_DOMAIN}`]);

// Vale también como interruptor de entornos: ni localhost ni los previews de Vercel son
// enuno.app, así que ahí no se indexa nada ni se dispara analítica.
export async function isEnunoHost() {
  const host = ((await headers()).get("host") ?? "").split(":")[0].toLowerCase();
  return HOSTS_ENUNO.has(host);
}

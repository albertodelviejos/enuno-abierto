import type { MetadataRoute } from "next";
import { SITE_URL, isEnunoHost } from "@/lib/site";

// Dinámico por Host (isEnunoHost lee headers()): bajo el dominio de un coach se responde
// un "Disallow: /" entero, porque su copia de la landing no debe competir con la nuestra
// y el resto de su sitio es privado. Ver src/lib/site.ts.
export default async function robots(): Promise<MetadataRoute.Robots> {
  if (!(await isEnunoHost())) {
    return { rules: { userAgent: "*", disallow: "/" } };
  }
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      // Todo esto está detrás de sesión o es de un cliente concreto: rastrearlo sólo gasta
      // presupuesto de crawl para acabar en el login.
      disallow: [
        "/api/",
        "/app/",
        "/panel",
        "/login",
        "/auth/",
        "/agenda/",
        "/onboarding/",
        "/pago/",
        "/f/",
        "/borrar-datos",
      ],
    },
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}

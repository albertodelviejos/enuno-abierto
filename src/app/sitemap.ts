import type { MetadataRoute } from "next";
import { SITE_URL, isEnunoHost } from "@/lib/site";

// Sin lastModified a propósito: sería new Date() en cada petición, o sea "modificado ahora"
// en cada rastreo. Mentirle a Google sobre la frescura se paga con crawl budget.
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  if (!(await isEnunoHost())) return [];
  return [
    { url: SITE_URL, changeFrequency: "weekly", priority: 1 },
    { url: `${SITE_URL}/privacidad`, changeFrequency: "yearly", priority: 0.3 },
    { url: `${SITE_URL}/terminos`, changeFrequency: "yearly", priority: 0.3 },
  ];
}

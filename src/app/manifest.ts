import type { MetadataRoute } from "next";
import { getBranding } from "@/lib/branding";

// Manifest dinámico por host: cada coach instala la PWA con SU nombre, color e icono.
// getBranding() usa headers() → esto se renderiza por petición (dinámico).
export default async function manifest(): Promise<MetadataRoute.Manifest> {
  const b = await getBranding();
  const icons: MetadataRoute.Manifest["icons"] = b.logo
    ? [
        { src: b.logo, sizes: "192x192" },
        { src: b.logo, sizes: "512x512" },
      ]
    : [
        { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
        { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
        {
          src: "/icon-512.png",
          sizes: "512x512",
          type: "image/png",
          purpose: "maskable",
        },
      ];
  return {
    name: b.name,
    short_name: b.name.slice(0, 12),
    description: "Tu entrenamiento, en un sitio",
    start_url: "/app",
    display: "standalone",
    background_color: "#0a0a0a",
    theme_color: b.color,
    icons,
  };
}

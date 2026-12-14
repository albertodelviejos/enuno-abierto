import type { NextConfig } from "next";

// Cabeceras de seguridad para todas las respuestas: páginas, rutas API y /public.
// (P3 de la auditoría de diciembre de 2026.)
//
// - Ninguna página está pensada para ir dentro de un iframe ajeno: ni la landing de
//   agendado (/agenda), ni el pago, ni los formularios públicos. Por eso el marco se
//   prohíbe en todo el sitio, con CSP (frame-ancestors) y con X-Frame-Options para los
//   navegadores que no la entienden. Si algún día se ofrece un widget embebible, hay que
//   excluir su ruta aquí, no relajar la regla general.
// - La CSP lleva SOLO frame-ancestors. Una política de script-src rompería Next (scripts
//   en línea de hidratación, el tema en layout.tsx, Turnstile, píxeles de marketing) y
//   pide nonces por petición: es otro trabajo.
// - Permissions-Policy mínima: el micrófono lo usan las notas de voz del chat y la
//   cámara el input de fotos (capture), los dos solo en el propio origen. Pantalla
//   completa queda libre: la piden los vídeos de YouTube incrustados.
// - HSTS sin preload (es irreversible en la práctica) y sin includeSubDomains: los
//   coaches pueden servir la app desde su dominio propio, y la cabecera no debe obligar
//   a HTTPS al resto de subdominios de ese dominio, que no son nuestros.
const securityHeaders = [
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    key: "Permissions-Policy",
    value:
      "camera=(self), microphone=(self), geolocation=(), payment=(), usb=(), browsing-topics=()",
  },
  { key: "Strict-Transport-Security", value: "max-age=63072000" },
];

const nextConfig: NextConfig = {
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;

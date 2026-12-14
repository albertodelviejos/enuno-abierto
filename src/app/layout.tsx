import type { Metadata } from "next";
import { RevealObserver } from "@/components/reveal";
import { SITE_URL } from "@/lib/site";
import "./globals.css";

// Satoshi es la tipografía del design system y vive en Fontshare, que no está
// en next/font/google. El stack de respaldo (SF Pro Display → system-ui) está
// en --brand-font-family, así que si el CDN falla la UI no se descoloca.
const SATOSHI_CSS =
  "https://api.fontshare.com/v2/css?f[]=satoshi@400,500,700,900&display=swap";

export const metadata: Metadata = {
  // Sin metadataBase, las canónicas y las og:image relativas no se resuelven a absolutas y
  // Next avisa en build. Fijo a enuno.app: es el único host que queremos ver indexado, así
  // que la copia servida bajo el dominio de un coach se autocanoniza hacia aquí.
  metadataBase: new URL(SITE_URL),
  title: "EnUno",
  description: "El negocio al completo en un solo panel",
};

const themeInit = `try{const t=localStorage.getItem("theme");if(t==="dark"||(!t&&matchMedia("(prefers-color-scheme: dark)").matches))document.documentElement.classList.add("dark")}catch{}`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="es"
      className="h-full antialiased"
      // globals.css pone scroll-behavior: smooth; sin esto Next avisa en cada
      // navegación de que no puede desactivarlo durante las transiciones
      data-scroll-behavior="smooth"
      suppressHydrationWarning
    >
      <head>
        <link rel="preconnect" href="https://api.fontshare.com" />
        <link rel="stylesheet" href={SATOSHI_CSS} />
        <script dangerouslySetInnerHTML={{ __html: themeInit }} />
        <noscript>
          <style>{`.reveal{opacity:1!important;transform:none!important}`}</style>
        </noscript>
      </head>
      <body className="min-h-full flex flex-col">
        <RevealObserver />
        {children}
      </body>
    </html>
  );
}

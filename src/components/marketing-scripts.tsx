import Script from "next/script";
import { isEnunoHost } from "@/lib/site";

// Analítica de EnUno —el SaaS—, no la de ningún coach: GA4 y el píxel de Meta.
//
// Importa dónde se monta. Este repo sirve tres cosas distintas desde el mismo layout raíz: la
// web comercial de EnUno, el panel del coach ((app)) y la PWA del cliente (/app). Y responde
// además bajo el dominio de cada coach (demo.enuno.app, joanfitness.enuno.app, dominios
// propios). Colgado del layout raíz, mandaría a Google y a Meta la navegación de los clientes
// finales de los coaches, rutas de salud incluidas —/app/progreso, /app/nutricion, dolor y
// RPE—, que son categoría especial del art. 9 del RGPD. De ahí las dos barreras:
//
//   1. Se monta a mano solo en lo comercial (/, /privacidad, /terminos, /login). Nunca en el
//      layout raíz, ni por debajo de (app) o /app.
//   2. Aun así se mira el Host, porque esas mismas rutas responden también bajo el dominio de
//      un coach: si no es el de EnUno, no se pinta nada. Eso deja fuera de paso a localhost y
//      a los previews de Vercel, que tampoco disparan eventos.
//
// Los dos no cubren lo mismo: el píxel va en las cuatro rutas del embudo, GA4 sólo en la
// landing (`ga`), que es lo único que se quiere medir en Google.
const GA_ID = "G-71GZD9JLQ8";

export async function MarketingScripts({ ga = false }: { ga?: boolean }) {
  if (!(await isEnunoHost())) return null;

  // El píxel de Meta sí es opcional: sin la env no se pinta, GA4 sigue.
  const pixelId = process.env.NEXT_PUBLIC_META_PIXEL_ID;
  // Los IDs de píxel son numéricos. Si llega otra cosa no la interpolamos dentro del <script>.
  const meta = pixelId && /^\d+$/.test(pixelId) ? pixelId : null;

  return (
    <>
      {ga && (
        <>
          <Script
            src={`https://www.googletagmanager.com/gtag/js?id=${GA_ID}`}
            strategy="afterInteractive"
          />
          <Script id="ga4" strategy="afterInteractive">
            {`window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments)}
gtag('js',new Date());gtag('config','${GA_ID}');`}
          </Script>
        </>
      )}
      {meta && (
        <Script id="meta-pixel" strategy="afterInteractive">
          {`!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?
n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;
n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;
t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,
document,'script','https://connect.facebook.net/en_US/fbevents.js');
fbq('init','${meta}');fbq('track','PageView');`}
        </Script>
      )}
    </>
  );
}

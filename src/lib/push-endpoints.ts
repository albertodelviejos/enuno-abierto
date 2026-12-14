// Lista blanca de servicios de web push (P3 de la auditoría de diciembre de 2026).
//
// push_subscriptions.endpoint lo escribe el navegador del usuario (push-optin.tsx hace
// upsert con su sesión), y lib/push.ts le hace un POST desde el servidor. Sin filtro,
// cualquiera con sesión podía guardar una URL interna o de un tercero y hacer que
// nuestro servidor la llamara (SSRF ciego). Un endpoint legítimo siempre es de uno de
// estos servicios, por HTTPS y en el puerto por defecto.
//
// Puro, sin dependencias: lo prueba scripts/test-push.mjs.

// Host exacto.
const PUSH_HOSTS = new Set([
  // Chrome, Edge en Android, Opera, Samsung Internet, Brave… (Firebase Cloud Messaging)
  "fcm.googleapis.com",
]);

// Cualquier subdominio de estos (los servicios reparten por región o por clúster).
const PUSH_HOST_SUFFIXES = [
  // Firefox: autopush de Mozilla (updates.push.services.mozilla.com)
  ".push.services.mozilla.com",
  // Safari en macOS e iOS (web.push.apple.com)
  ".push.apple.com",
  // Edge en Windows: Windows Push Notification Services (wns2-*.notify.windows.com)
  ".notify.windows.com",
];

export function isAllowedPushEndpoint(endpoint: unknown): boolean {
  if (typeof endpoint !== "string") return false;
  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    return false;
  }
  if (url.protocol !== "https:" || url.username || url.password || url.port) return false;
  const host = url.hostname.toLowerCase();
  return PUSH_HOSTS.has(host) || PUSH_HOST_SUFFIXES.some((s) => host.endsWith(s));
}

// Solo el host, para el log: la ruta del endpoint es el token de la suscripción.
export function endpointHost(endpoint: unknown): string {
  try {
    return new URL(String(endpoint)).host || "?";
  } catch {
    return "?";
  }
}

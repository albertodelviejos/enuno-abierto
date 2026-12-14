// CHT2-06: envío de web push a la PWA del cliente. Best effort como resend.ts:
// sin envs VAPID (instancias antiguas) es un no-op con aviso en el log.
// Las suscripciones que el push service da por muertas (404/410) se borran, y también
// las que no apuntan a un servicio de push conocido (lib/push-endpoints.ts): a esas no
// se les hace ni una petición.
// web-push 4 es ESM sin export por defecto: solo exports con nombre. `import webpush from`
// pasa tsc (esModuleInterop) pero rompe el build de Turbopack.
import * as webpush from "web-push";
import { adminClient } from "@/lib/supabase/admin";
import { endpointHost, isAllowedPushEndpoint } from "@/lib/push-endpoints";

export type PushPayload = {
  title: string;
  body: string;
  // ruta de la app a abrir al tocar la notificación (p. ej. "/app/mensajes")
  url: string;
  // notificaciones con el mismo tag se colapsan (p. ej. "hilo-<id>")
  tag?: string;
};

let warned = false;

function vapidReady(): boolean {
  const pub = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const priv = process.env.VAPID_PRIVATE_KEY;
  if (!pub || !priv) {
    if (!warned) {
      console.warn("push: sin claves VAPID, web push desactivado (no-op)");
      warned = true;
    }
    return false;
  }
  webpush.setVapidDetails(process.env.VAPID_SUBJECT || "mailto:enuno@entellya.com", pub, priv);
  return true;
}

// Envía a todas las suscripciones de los usuarios dados. Devuelve nº enviadas.
export async function sendPushToUsers(
  userIds: string[],
  payload: PushPayload
): Promise<number> {
  const ids = [...new Set(userIds.filter(Boolean))];
  if (!ids.length || !vapidReady()) return 0;

  const admin = adminClient();
  // Sin lanzar: lo llaman los crons dentro de sus bucles y un aviso que no sale no debe
  // parar el resto. Pero queda en el log en vez de parecer «no tiene suscripciones».
  const { data, error } = await admin
    .from("push_subscriptions")
    .select("*")
    .in("user_id", ids);
  if (error) {
    console.error("push: suscripciones", error.message);
    return 0;
  }
  if (!data.length) return 0;

  // SSRF: el endpoint lo escribe el navegador del usuario. Fuera de la lista blanca no
  // se envía nada y la suscripción se borra (una legítima nunca está ahí).
  const gone: string[] = [];
  const subs = data.filter((s) => {
    if (isAllowedPushEndpoint(s.endpoint)) return true;
    console.warn(`push: endpoint fuera de la lista blanca (${endpointHost(s.endpoint)}), se borra`);
    gone.push(s.id);
    return false;
  });

  const body = JSON.stringify(payload);
  const used: string[] = [];
  await Promise.all(
    subs.map(async (s) => {
      try {
        await webpush.sendNotification(
          { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
          body
        );
        used.push(s.id);
      } catch (err) {
        const status = (err as { statusCode?: number }).statusCode;
        if (status === 404 || status === 410) gone.push(s.id);
        else console.warn(`push: fallo al enviar (${status ?? "?"})`);
      }
    })
  );

  if (gone.length) {
    const { error } = await admin.from("push_subscriptions").delete().in("id", gone);
    if (error) console.error("push: suscripciones caducadas o no válidas sin borrar", error.message);
  }
  if (used.length) {
    const { error } = await admin
      .from("push_subscriptions")
      .update({ last_used_at: new Date().toISOString() })
      .in("id", used);
    if (error) console.error("push: last_used_at", error.message);
  }
  return used.length;
}

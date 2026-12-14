"use client";

import { createClient } from "@/lib/supabase/client";
import { publicEnv, requiredEnv } from "@/lib/env-public";
import { useEffect, useState, useSyncExternalStore } from "react";
import { Bell, X } from "lucide-react";

// CHT2-06: alta/baja de web push en la PWA del cliente. El SW vive en
// /sw.js (estático en public/) y se registra con alcance /app. En Safari
// iOS el push solo existe con la app instalada (A2HS): en ese caso se
// muestra el aviso de instalación en lugar del botón.

function urlBase64ToUint8Array(base64String: string) {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

type PushState =
  | "loading"
  | "unsupported"
  | "ios-install"
  | "denied"
  | "off"
  | "on";

// Lo que el navegador permite se sabe sin esperar a nada y no cambia con la página
// abierta: se lee con useSyncExternalStore en vez de copiarlo a un estado desde un
// efecto. En el servidor (y al hidratar) es null y se pinta como "loading", igual que antes.
const subscribeNever = () => () => {};

function readPushSupport(): "ios-install" | "unsupported" | "ok" {
  const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent);
  const standalone =
    (window.navigator as { standalone?: boolean }).standalone === true;
  if (isIOS && !standalone) return "ios-install";
  if (
    !publicEnv.vapidPublicKey ||
    !("serviceWorker" in navigator) ||
    !("PushManager" in window)
  ) {
    return "unsupported";
  }
  return "ok";
}

function usePush() {
  const support = useSyncExternalStore(subscribeNever, readPushSupport, () => null);
  // Estado de la suscripción en este dispositivo; solo cuenta si support es "ok".
  const [subState, setSubState] = useState<PushState>("loading");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (support !== "ok") return;
    navigator.serviceWorker
      .register("/sw.js", { scope: "/app", updateViaCache: "none" })
      .then((reg) => reg.pushManager.getSubscription())
      .then((sub) => {
        if (sub) setSubState("on");
        else setSubState(Notification.permission === "denied" ? "denied" : "off");
      })
      .catch(() => setSubState("unsupported"));
  }, [support]);

  const state: PushState =
    support === null ? "loading" : support === "ok" ? subState : support;

  async function subscribe() {
    setBusy(true);
    try {
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        // solo se llega aquí con la clave puesta (readPushSupport)
        applicationServerKey: urlBase64ToUint8Array(
          requiredEnv("NEXT_PUBLIC_VAPID_PUBLIC_KEY", publicEnv.vapidPublicKey)
        ),
      });
      const json = sub.toJSON();
      const supabase = createClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user || !json.endpoint || !json.keys) throw new Error("sin sesión");
      const { error } = await supabase.from("push_subscriptions").upsert(
        {
          user_id: user.id,
          endpoint: json.endpoint,
          p256dh: json.keys.p256dh,
          auth: json.keys.auth,
          user_agent: navigator.userAgent.slice(0, 200),
        },
        { onConflict: "endpoint" }
      );
      if (error) throw error;
      setSubState("on");
    } catch {
      setSubState(Notification.permission === "denied" ? "denied" : "off");
    }
    setBusy(false);
  }

  async function unsubscribe() {
    setBusy(true);
    try {
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription();
      if (sub) {
        await createClient()
          .from("push_subscriptions")
          .delete()
          .eq("endpoint", sub.endpoint);
        await sub.unsubscribe();
      }
      setSubState("off");
    } catch {
      // dejamos el estado como esté; reintentable
    }
    setBusy(false);
  }

  return { state, busy, subscribe, unsubscribe };
}

// Tarjeta de /app/perfil: estado completo, alta y baja
export function PushOptIn() {
  const { state, busy, subscribe, unsubscribe } = usePush();

  if (state === "loading" || state === "unsupported") return null;

  return (
    <div className="rounded-xl border border-border p-4 text-sm space-y-2">
      <p className="font-medium"><Bell className="inline h-4 w-4 shrink-0 align-[-3px]" aria-hidden="true" /> Avisos en el móvil</p>
      {state === "ios-install" && (
        <p className="opacity-70">
          Para activar los avisos en iPhone/iPad, añade primero la app a tu
          pantalla de inicio (compartir → «Añadir a pantalla de inicio») y
          ábrela desde ahí.
        </p>
      )}
      {state === "denied" && (
        <p className="opacity-70">
          Tienes las notificaciones bloqueadas para esta web. Actívalas en los
          ajustes de tu navegador para recibir avisos.
        </p>
      )}
      {state === "off" && (
        <>
          <p className="opacity-70">
            Recibe un aviso cuando tu coach te escriba o tengas una sesión
            próxima, aunque la app esté cerrada.
          </p>
          <button
            onClick={subscribe}
            disabled={busy}
            className="rounded-button bg-action px-3 py-1.5 font-medium text-action-ink disabled:opacity-40"
          >
            Activar avisos
          </button>
        </>
      )}
      {state === "on" && (
        <>
          <p className="opacity-70">
            Avisos activados en este dispositivo.
          </p>
          <button
            onClick={unsubscribe}
            disabled={busy}
            className="rounded-button border border-border px-3 py-1.5 disabled:opacity-40"
          >
            Desactivar en este dispositivo
          </button>
        </>
      )}
    </div>
  );
}

const readBannerDismissed = () =>
  sessionStorage.getItem("push-banner-dismissed") === "1";

// Banner discreto de /app: solo si aún no se ha pedido permiso
export function PushBanner() {
  const { state, busy, subscribe } = usePush();
  // Descartado en esta sesión del navegador (sessionStorage, leído como fuente externa;
  // en el servidor cuenta como descartado, igual que antes) o ahora mismo con la X.
  const dismissedBefore = useSyncExternalStore(
    subscribeNever,
    readBannerDismissed,
    () => true
  );
  const [dismissedNow, setDismissedNow] = useState(false);
  const dismissed = dismissedBefore || dismissedNow;

  if (state !== "off" || Notification.permission !== "default" || dismissed) {
    return null;
  }

  return (
    <div className="flex items-center gap-2 rounded-xl border border-border p-3 text-sm">
      <span className="min-w-0 flex-1 opacity-80">
        <Bell className="inline h-4 w-4 shrink-0 align-[-3px]" aria-hidden="true" /> Activa los avisos para no perderte los mensajes de tu coach.
      </span>
      <button
        onClick={subscribe}
        disabled={busy}
        className="shrink-0 rounded-button bg-action px-2.5 py-1.5 text-xs font-medium text-action-ink disabled:opacity-40"
      >
        Activar
      </button>
      <button
        onClick={() => {
          sessionStorage.setItem("push-banner-dismissed", "1");
          setDismissedNow(true);
        }}
        aria-label="Descartar"
        className="shrink-0 px-1 opacity-50"
      >
        <X className="inline h-4 w-4 shrink-0 align-[-3px]" aria-hidden="true" />
      </button>
    </div>
  );
}

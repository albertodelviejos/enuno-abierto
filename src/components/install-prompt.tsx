"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { Lightbulb, Smartphone } from "lucide-react";

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

// Si la app ya está instalada y si es iOS son datos del navegador que no cambian mientras
// la página está abierta: se leen con useSyncExternalStore en vez de copiarlos a un estado
// desde un efecto. En el servidor (y al hidratar) se asume instalada, así que no se pinta
// nada hasta estar en el cliente, igual que antes.
const subscribeNever = () => () => {};

function readStandalone() {
  const nav = navigator as Navigator & { standalone?: boolean };
  return (
    window.matchMedia("(display-mode: standalone)").matches || nav.standalone === true
  );
}

const readIsIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent);

// Instalación de la PWA del cliente. Android/Chrome: botón nativo vía beforeinstallprompt.
// iOS/Safari (sin API de prompt): instrucciones de «Añadir a pantalla de inicio».
// Se oculta si la app ya está instalada (standalone).
export function InstallPrompt() {
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(null);
  const isIOS = useSyncExternalStore(subscribeNever, readIsIOS, () => false);
  const standalone = useSyncExternalStore(subscribeNever, readStandalone, () => true);
  const [showIOSHelp, setShowIOSHelp] = useState(false);

  useEffect(() => {
    const onBip = (e: Event) => {
      e.preventDefault();
      setDeferred(e as BeforeInstallPromptEvent);
    };
    window.addEventListener("beforeinstallprompt", onBip);
    return () => window.removeEventListener("beforeinstallprompt", onBip);
  }, []);

  if (standalone) return null;

  const btn =
    "mx-auto flex items-center gap-2 rounded-full bg-action px-4 py-2 text-sm font-medium text-action-ink";

  // Android / Chrome: prompt nativo
  if (deferred) {
    return (
      <div className="pb-4 text-center">
        <button
          className={btn}
          onClick={async () => {
            await deferred.prompt();
            await deferred.userChoice;
            setDeferred(null);
          }}
        >
          <Smartphone className="inline h-4 w-4 shrink-0 align-[-3px]" aria-hidden="true" /> Instalar la app
        </button>
      </div>
    );
  }

  // iOS: instrucciones
  if (isIOS) {
    return (
      <div className="pb-4 text-center">
        <button className={btn} onClick={() => setShowIOSHelp((v) => !v)}>
          <Smartphone className="inline h-4 w-4 shrink-0 align-[-3px]" aria-hidden="true" /> Instalar la app
        </button>
        {showIOSHelp && (
          <p className="mt-2 text-xs opacity-70">
            En Safari, pulsa <b>Compartir</b> (□↑) y elige{" "}
            <b>«Añadir a pantalla de inicio»</b>.
          </p>
        )}
      </div>
    );
  }

  // Otros navegadores: pista de texto
  return (
    <p className="pb-4 text-center text-xs opacity-40">
      <Lightbulb className="inline h-4 w-4 shrink-0 align-[-3px]" aria-hidden="true" /> Instala la app desde el menú del navegador → «Añadir a pantalla de inicio»
    </p>
  );
}

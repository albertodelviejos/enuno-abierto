"use client";

import Script from "next/script";
import { useEffect, useRef } from "react";

// Cloudflare Turnstile sin dependencia: el script oficial y su API explícita. Solo se
// monta (y solo se descarga el script) si NEXT_PUBLIC_TURNSTILE_SITE_KEY está definida;
// el servidor lo exige si TURNSTILE_SECRET_KEY lo está. Hacen falta las dos.
export const TURNSTILE_SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ?? "";

type TurnstileApi = {
  render: (el: HTMLElement, opts: Record<string, unknown>) => string;
  remove: (id: string) => void;
};

// Cada token vale para una sola verificación: tras un intento fallido, el formulario
// vuelve a montar el widget (cambiándole la key) para sacar uno nuevo.
export function Turnstile({ onToken }: { onToken: (token: string | null) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const widget = useRef<string | null>(null);
  const callback = useRef(onToken);

  useEffect(() => {
    callback.current = onToken;
  }, [onToken]);

  useEffect(
    () => () => {
      const api = (window as { turnstile?: TurnstileApi }).turnstile;
      if (widget.current && api) api.remove(widget.current);
      widget.current = null;
    },
    []
  );

  function montar() {
    const api = (window as { turnstile?: TurnstileApi }).turnstile;
    if (!api || !box.current || widget.current) return;
    widget.current = api.render(box.current, {
      sitekey: TURNSTILE_SITE_KEY,
      callback: (token: string) => callback.current(token),
      "expired-callback": () => callback.current(null),
      "error-callback": () => callback.current(null),
    });
  }

  return (
    <>
      <Script
        id="cf-turnstile"
        src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit"
        onReady={montar}
      />
      <div ref={box} />
    </>
  );
}

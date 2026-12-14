"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";

// Observador global de reveal por scroll. Se monta una vez (en el layout raíz) y
// re-escanea al cambiar de ruta. Cualquier elemento con la clase `reveal`
// (marcado en el server) recibe `is-in` al entrar en viewport, escalonando los
// que entran juntos. Respeta prefers-reduced-motion y degrada a visible si no
// hay IntersectionObserver. Un <noscript> en el layout garantiza que sin JS todo
// se ve. El back-office denso no lleva `reveal`, así que aquí no hace nada.
export function RevealObserver() {
  const pathname = usePathname();

  useEffect(() => {
    const els = Array.from(
      document.querySelectorAll<HTMLElement>(".reveal:not(.is-in)")
    );
    if (!els.length) return;

    const reduce = window.matchMedia?.(
      "(prefers-reduced-motion: reduce)"
    ).matches;
    if (reduce || !("IntersectionObserver" in window)) {
      els.forEach((el) => el.classList.add("is-in"));
      return;
    }

    const io = new IntersectionObserver(
      (entries) => {
        const shown = entries.filter((e) => e.isIntersecting);
        shown.forEach((entry, i) => {
          const el = entry.target as HTMLElement;
          io.unobserve(el);
          window.setTimeout(() => el.classList.add("is-in"), i * 70);
        });
      },
      { rootMargin: "0px 0px -8% 0px", threshold: 0.08 }
    );
    els.forEach((el) => io.observe(el));

    // Red de seguridad (último recurso): si el observer nunca dispara, se revela
    // igualmente. Holgada para no pre-revelar el contenido bajo el fold en uso
    // normal — IntersectionObserver es fiable y hace el trabajo antes.
    const safety = window.setTimeout(
      () => els.forEach((el) => el.classList.add("is-in")),
      4000
    );

    return () => {
      io.disconnect();
      window.clearTimeout(safety);
    };
  }, [pathname]);

  return null;
}

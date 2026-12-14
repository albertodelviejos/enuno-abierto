"use client";

import { useSyncExternalStore } from "react";
import { Sun, Moon } from "lucide-react";

// El tema vive en la clase "dark" de <html>: la pone el script de layout.tsx antes de
// pintar y la cambia toggle(). Se lee de ahí como fuente externa en vez de copiarlo a un
// estado desde un efecto. En el servidor (y al hidratar) vale false, como antes.
function subscribe(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["class"],
  });
  return () => observer.disconnect();
}

const readDark = () => document.documentElement.classList.contains("dark");

export function ThemeToggle() {
  const dark = useSyncExternalStore(subscribe, readDark, () => false);

  function toggle() {
    const isDark = document.documentElement.classList.toggle("dark");
    localStorage.setItem("theme", isDark ? "dark" : "light");
  }

  return (
    <button
      onClick={toggle}
      title={dark ? "Cambiar a claro" : "Cambiar a oscuro"}
      aria-label="Cambiar tema"
      className="flex h-9 w-9 items-center justify-center rounded-button text-foreground/70 transition-colors hover:bg-hovered hover:text-foreground"
    >
      {dark ? (
        <Sun className="h-[18px] w-[18px]" strokeWidth={1.75} aria-hidden="true" />
      ) : (
        <Moon className="h-[18px] w-[18px]" strokeWidth={1.75} aria-hidden="true" />
      )}
    </button>
  );
}

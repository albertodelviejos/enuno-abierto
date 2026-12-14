"use client";

import { useSyncExternalStore } from "react";
import { ErrorFallback } from "@/components/error-fallback";
import "./globals.css";

// Solo se ve si falla el layout raíz. Sustituye a ese layout entero, así que trae su propio
// <html>, <body> y estilos. El tema se aplica aquí porque el script de layout.tsx que pone
// la clase "dark" no llega a esta página; en el servidor y al hidratar se pinta en claro.
const subscribeNever = () => () => {};

function readDark() {
  try {
    const theme = localStorage.getItem("theme");
    return (
      theme === "dark" ||
      (!theme && matchMedia("(prefers-color-scheme: dark)").matches)
    );
  } catch {
    return false;
  }
}

export default function GlobalError({
  error,
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  const dark = useSyncExternalStore(subscribeNever, readDark, () => false);
  return (
    <html lang="es" className={dark ? "dark h-full antialiased" : "h-full antialiased"}>
      <body className="flex min-h-full flex-col items-center justify-center p-6">
        <title>Algo ha fallado</title>
        <ErrorFallback error={error} retry={retry} />
      </body>
    </html>
  );
}

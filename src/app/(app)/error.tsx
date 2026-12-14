"use client";

import { ErrorFallback } from "@/components/error-fallback";

// Errores de las páginas del panel: se pintan dentro del layout, con el menú a la vista.
// Si lo que falla es el propio layout del panel, lo recoge src/app/error.tsx.
export default function PanelError({
  error,
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  return <ErrorFallback error={error} retry={retry} />;
}

"use client";

import { ErrorFallback } from "@/components/error-fallback";

// Errores de las pantallas de la app del cliente: se pintan dentro de su layout, con la
// navegación a la vista. Si lo que falla es el propio layout, lo recoge src/app/error.tsx.
export default function ClientAppError({
  error,
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  return <ErrorFallback error={error} retry={retry} />;
}

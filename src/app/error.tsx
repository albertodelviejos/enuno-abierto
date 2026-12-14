"use client";

import { ErrorFallback } from "@/components/error-fallback";

// Errores de cualquier página sin error.tsx propio (la landing, el login, los flujos
// públicos) y de los layouts del panel y de /app. Lo que falle en el layout raíz va a
// global-error.tsx.
export default function RootError({
  error,
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  return (
    <div className="flex flex-1 items-center justify-center p-6">
      <ErrorFallback error={error} retry={retry} />
    </div>
  );
}

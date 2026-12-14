"use client";

import { TriangleAlert } from "lucide-react";
import { EmptyState } from "@/components/empty-state";

/**
 * Lo que se ve cuando una pantalla falla: lo pintan los error.tsx y global-error.tsx.
 *
 * Sin detalles del error en pantalla. En producción Next ya cambia el mensaje de los
 * errores del servidor por uno genérico, y el stack no le sirve a quien lo ve. Solo se
 * enseña el digest: es lo que hay que buscar en los logs para dar con la línea que escribe
 * src/instrumentation.ts. Los errores que nacen en el navegador no tienen digest.
 *
 * Texto neutro, sin marca: en /app lo ve el cliente de un coach bajo su dominio.
 */
export function ErrorFallback({
  error,
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  const digest =
    error instanceof Error &&
    typeof (error as Error & { digest?: unknown }).digest === "string"
      ? (error as Error & { digest: string }).digest
      : null;

  return (
    <EmptyState
      icon={TriangleAlert}
      title="Algo ha fallado"
      action={
        <div className="flex flex-col items-center gap-3">
          <button
            type="button"
            onClick={() => retry()}
            className="rounded-button bg-action px-3 py-1.5 text-sm font-medium text-action-ink"
          >
            Reintentar
          </button>
          {digest && <p className="text-xs text-faint">Referencia: {digest}</p>}
        </div>
      }
    >
      No se ha podido cargar esta pantalla. Vuelve a intentarlo en unos segundos.
    </EmptyState>
  );
}

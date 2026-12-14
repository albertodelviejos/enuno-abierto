import type { LucideIcon } from "lucide-react";

/**
 * Estado vacío del sistema: icono apagado, título a contraste pleno, una línea
 * de explicación y la acción. Centrado, con aire por arriba.
 *
 * Existe porque el texto que explica por qué una lista está vacía suele ser lo
 * más útil de la pantalla y estaba puesto como un párrafo gris suelto que nadie
 * leía. El icono es el mismo de la sección, no una ilustración aparte.
 */
export function EmptyState({
  icon: Icon,
  title,
  children,
  action,
}: {
  icon: LucideIcon;
  title: string;
  children?: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center px-6 py-14 text-center">
      <Icon
        className="h-8 w-8 text-faint"
        strokeWidth={1.5}
        aria-hidden="true"
      />
      <p className="mt-3 font-medium">{title}</p>
      {children && (
        <p className="mt-1 max-w-md text-sm text-muted">{children}</p>
      )}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

import type { LucideIcon } from "lucide-react";

export type Column = {
  label: string;
  icon?: LucideIcon;
  /** `w-full` en la columna que debe quedarse el ancho sobrante. */
  className?: string;
};

/**
 * Anatomía de tabla del panel, que es la que ya estaba asentada en la app:
 * tarjeta con borde, cabecera sobre superficie hundida y etiquetas de columna
 * en 11px versal. Las clases son literalmente las de `panel/page.tsx` para que
 * las dos se vean iguales y no haya dos tablas distintas conviviendo.
 */
export const cell = "px-4 py-2.5";

const th =
  "px-4 py-2.5 font-medium text-[11px] uppercase tracking-wide text-foreground/50";

/** Fila del cuerpo: separador arriba y hover, como en el panel. */
export const row =
  "border-t border-border/70 transition-colors hover:bg-surface/60";

export function Table({ children }: { children: React.ReactNode }) {
  return (
    <div className="overflow-x-auto rounded-xl border border-border">
      <table className="w-full text-sm">{children}</table>
    </div>
  );
}

/**
 * Cabecera de columna. El icono es lo único que no está en el panel: se añadió
 * con el resto de listados por pedido expreso, y es lo que hace HubFit.
 */
export function TableHead({ cols }: { cols: Column[] }) {
  return (
    <thead className="bg-surface">
      <tr className="text-left">
        {cols.map(({ label, icon: Icon, className = "" }) => (
          <th key={label} className={`${th} ${className}`}>
            <span className="flex items-center gap-1.5 whitespace-nowrap">
              {Icon && (
                <Icon
                  className="h-3.5 w-3.5 shrink-0"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
              )}
              {label}
            </span>
          </th>
        ))}
      </tr>
    </thead>
  );
}

import type { LucideIcon } from "lucide-react";

/**
 * La tarjeta del sistema, con la anatomía de HubFit: cabecera de icono +
 * título separada del cuerpo por un hairline, y las acciones ancladas a la
 * derecha de esa cabecera en vez de sueltas por el cuerpo.
 *
 * El título va a contraste pleno y el que se apaga es el icono. Al revés
 * (que es como estaba antes, con `opacity-60` sobre el texto) el ojo no
 * encuentra dónde empieza cada bloque cuando hay diez en la misma página.
 */
export function Panel({
  id,
  icon: Icon,
  title,
  actions,
  children,
  className = "",
  bodyClassName = "",
}: {
  id?: string;
  icon: LucideIcon;
  title: React.ReactNode;
  actions?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  bodyClassName?: string;
}) {
  return (
    <section
      id={id}
      className={`overflow-hidden rounded-card border border-border bg-card ${className}`}
    >
      <header className="flex items-center gap-2 border-b border-border px-4 py-2.5">
        <Icon className="h-4 w-4 shrink-0 text-muted" aria-hidden="true" />
        <h2 className="flex-1 text-sm font-medium">{title}</h2>
        {actions}
      </header>
      <div className={`p-4 ${bodyClassName}`}>{children}</div>
    </section>
  );
}

/**
 * Fila etiqueta/valor de la tarjeta «Client Details»: icono apagado, etiqueta
 * apagada de ancho fijo y el valor a contraste pleno. Sin divisores — el
 * ritmo lo marca el espaciado, como en HubFit.
 */
export function PanelRow({
  icon: Icon,
  label,
  children,
}: {
  icon: LucideIcon;
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-center gap-2.5 py-1.5 text-sm">
      <Icon className="h-4 w-4 shrink-0 text-muted" aria-hidden="true" />
      <span className="w-32 shrink-0 text-muted">{label}</span>
      <span className="min-w-0 flex-1">{children}</span>
    </div>
  );
}

/**
 * Chip de variación de una métrica. Verde subiendo, rojo bajando, y siempre
 * con la flecha: el color solo no vale como señal.
 */
export function DeltaChip({ pct }: { pct: number }) {
  const up = pct >= 0;
  return (
    <span
      className={`inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5 text-xs font-medium ${
        up
          ? "bg-success-wash text-success-ink"
          : "bg-danger-wash text-danger-ink"
      }`}
    >
      {up ? "↑" : "↓"} {Math.abs(Math.round(pct))}%
    </span>
  );
}

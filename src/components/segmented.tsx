import Link from "next/link";

/**
 * Grupo segmentado: un control, no una leyenda. Fondo hundido, y el segmento
 * activo sube a superficie con la sombra mínima del sistema.
 *
 * Es el patrón de HubFit para filtrar por categoría dentro de una vista. Aquí
 * sustituye a la fila de seis píldoras de colores del semáforo, que ocupaba lo
 * mismo que un banner y se leía como una leyenda de gráfica.
 */
export function Segmented({ children }: { children: React.ReactNode }) {
  return (
    <div className="inline-flex shrink-0 gap-0.5 rounded-button bg-sunken p-0.5">
      {children}
    </div>
  );
}

export function SegmentedLink({
  href,
  active,
  title,
  children,
}: {
  href: string;
  active: boolean;
  title?: string;
  children: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      title={title}
      aria-current={active ? "true" : undefined}
      className={`flex items-center gap-1.5 whitespace-nowrap rounded-button px-2.5 py-1 text-xs transition-colors ${
        active
          ? "bg-card font-medium text-foreground shadow-xs"
          : "text-muted hover:text-foreground"
      }`}
    >
      {children}
    </Link>
  );
}

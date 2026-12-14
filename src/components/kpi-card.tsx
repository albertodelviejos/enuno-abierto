import type { ReactNode } from "react";

// Iconos de línea (24x24, stroke currentColor). Nada de emojis — la marca los
// evita como iconografía. Paths estilo Lucide, un trazo consistente.
const PATHS: Record<string, ReactNode> = {
  users: (
    <>
      <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
      <circle cx="9" cy="7" r="4" />
      <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
      <path d="M16 3.13a4 4 0 0 1 0 7.75" />
    </>
  ),
  renew: (
    <>
      <path d="M3 12a9 9 0 0 1 15-6.7L21 8" />
      <path d="M21 3v5h-5" />
      <path d="M21 12a9 9 0 0 1-15 6.7L3 16" />
      <path d="M3 21v-5h5" />
    </>
  ),
  target: (
    <>
      <circle cx="12" cy="12" r="9" />
      <circle cx="12" cy="12" r="5" />
      <circle cx="12" cy="12" r="1.5" />
    </>
  ),
  star: (
    <polygon points="12 3 14.7 8.5 20.8 9.3 16.4 13.6 17.5 19.6 12 16.8 6.5 19.6 7.6 13.6 3.2 9.3 9.3 8.5 12 3" />
  ),
  heart: (
    <path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.29 1.51 4.04 3 5.5l7 7Z" />
  ),
  calendar: (
    <>
      <rect x="3" y="4.5" width="18" height="17" rx="2" />
      <path d="M16 2.5v4" />
      <path d="M8 2.5v4" />
      <path d="M3 10.5h18" />
    </>
  ),
  phone: (
    <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.13.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.91.34 1.85.57 2.81.7A2 2 0 0 1 22 16.92z" />
  ),
  sale: (
    <>
      <path d="M3.85 8.62a4 4 0 0 1 4.78-4.77 4 4 0 0 1 6.74 0 4 4 0 0 1 4.78 4.78 4 4 0 0 1 0 6.74 4 4 0 0 1-4.77 4.78 4 4 0 0 1-6.75 0 4 4 0 0 1-4.78-4.77 4 4 0 0 1 0-6.76Z" />
      <path d="m9 12 2 2 4-4" />
    </>
  ),
  euro: (
    <>
      <path d="M4 10h12" />
      <path d="M4 14h9" />
      <path d="M19 6a7.7 7.7 0 0 0-5.2-2A7.9 7.9 0 0 0 6 12c0 4.4 3.5 8 7.8 8 2 0 3.8-.7 5.2-2" />
    </>
  ),
  expense: (
    <>
      <path d="M20 12V8H6a2 2 0 0 1-2-2c0-1.1.9-2 2-2h12v4" />
      <path d="M4 6v12a2 2 0 0 0 2 2h14v-4" />
      <path d="M18 12a2 2 0 0 0 0 4h4v-4Z" />
    </>
  ),
  profit: (
    <>
      <polyline points="22 7 13.5 15.5 8.5 10.5 2 17" />
      <polyline points="16 7 22 7 22 13" />
    </>
  ),
  newuser: (
    <>
      <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
      <circle cx="9" cy="7" r="4" />
      <line x1="19" y1="8" x2="19" y2="14" />
      <line x1="22" y1="11" x2="16" y2="11" />
    </>
  ),
  coin: (
    <>
      <ellipse cx="12" cy="6" rx="8" ry="3" />
      <path d="M4 6v6c0 1.66 3.58 3 8 3s8-1.34 8-3V6" />
      <path d="M4 12v6c0 1.66 3.58 3 8 3s8-1.34 8-3v-6" />
    </>
  ),
  chart: (
    <>
      <line x1="6" y1="20" x2="6" y2="14" />
      <line x1="12" y1="20" x2="12" y2="10" />
      <line x1="18" y1="20" x2="18" y2="4" />
    </>
  ),
};

export type KpiIcon = keyof typeof PATHS;

function Icon({ name }: { name: KpiIcon }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="h-[18px] w-[18px]"
      aria-hidden="true"
    >
      {PATHS[name]}
    </svg>
  );
}

// Tarjeta de KPI operacional. Jerarquía: chip de icono en accent, etiqueta
// discreta, cifra grande tabular con unidad atenuada, y un pie de contexto
// opcional. `hero` destaca la métrica principal (fondo accent-soft, cifra mayor).
export function KpiCard({
  icon,
  label,
  value,
  unit,
  hint,
  hero = false,
}: {
  icon: KpiIcon;
  label: string;
  value: string;
  unit?: string;
  hint?: ReactNode;
  hero?: boolean;
}) {
  return (
    <div
      className={`flex flex-col gap-3 rounded-xl border p-4 ${
        hero
          ? "border-accent/25 bg-accent-soft/40"
          : "border-border bg-background"
      }`}
    >
      <div className="flex items-center gap-2.5">
        <span
          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
            hero ? "bg-action text-action-ink" : "bg-accent-soft text-accent"
          }`}
        >
          <Icon name={icon} />
        </span>
        <span className="text-[13px] font-medium text-foreground/55">
          {label}
        </span>
      </div>
      <div>
        <div className="flex items-baseline gap-1">
          <span
            className={`font-semibold tabular-nums tracking-tight ${
              hero ? "text-[32px] leading-none" : "text-[26px] leading-none"
            }`}
          >
            {value}
          </span>
          {unit && (
            <span className="text-sm font-medium text-foreground/40">
              {unit}
            </span>
          )}
        </div>
        {hint && (
          <p className="mt-1.5 text-xs text-foreground/45">{hint}</p>
        )}
      </div>
    </div>
  );
}

// Estilos de tabla compartidos (cabecera kicker sobre surface, celdas cómodas).
export const thBase =
  "px-4 py-2.5 font-medium text-[11px] uppercase tracking-wide text-foreground/50";
export const tdBase = "px-4 py-2.5";
export const trBase =
  "border-t border-border/70 transition-colors hover:bg-surface/60";

// Celda de porcentaje con mini-barra (dato real; muestra — si es null).
export function Pct({ value }: { value: number | null }) {
  if (value == null)
    return <span className="tabular-nums text-foreground/35">—</span>;
  return (
    <span className="inline-flex items-center justify-end gap-2">
      <span className="h-1.5 w-16 overflow-hidden rounded-full bg-border/60">
        <span
          className="block h-full rounded-full bg-accent"
          style={{ width: `${Math.max(0, Math.min(100, value))}%` }}
        />
      </span>
      <span className="w-9 text-right tabular-nums">{value}%</span>
    </span>
  );
}

import Link from "next/link";
import { ArrowLeft, StickyNote, TriangleAlert } from "lucide-react";
import { ClientStatusBar } from "@/components/client-status-bar";
import { ClientArchive } from "@/components/client-archive";
import { ClientTabs } from "@/components/client-tabs";
import { getClientHeader } from "@/lib/client-detail";

// Chip del sistema: píldora, borde de 1px y hairline. 12px/500. Va en la misma
// línea que los datos de contacto, así que el alto lo marca esa línea.
const chipCls =
  "rounded-full border border-line-strong bg-card px-2 py-0.5 text-xs font-medium ring-hairline";

/**
 * Cabecera y pestañas de la ficha de cliente. Vive en el layout para que al
 * cambiar de pestaña no se repinte: Next mantiene esto montado y solo cambia
 * el contenido de debajo.
 */
export default async function ClienteLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const { c, isCoach, isAdmin, me, coaches, cps, cks, tracking, avgGoal, warnings } =
    await getClientHeader(id);

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      {c.lead_id && (
        <Link
          href={`/leads/${c.lead_id}`}
          className="text-sm opacity-60 hover:opacity-100"
        >
          <ArrowLeft className="inline h-4 w-4 align-[-3px]" aria-hidden="true" />{" "}
          Ver lead de origen
        </Link>
      )}

      <div className="space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-xl font-semibold">
              {c.full_name}
              {c.notes && (
                <span title="Tiene anotaciones">
                  {" "}
                  <StickyNote
                    className="inline h-3.5 w-3.5 align-[-2px] text-muted"
                    aria-hidden="true"
                  />
                </span>
              )}
            </h1>
            {/* Contacto y chips en la misma línea. El programa y la renovación
                no están aquí a propósito: ya salen en «Datos del cliente» del
                Resumen, y repetirlos costaba una fila entera de cabecera. */}
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 text-sm">
              <p className="text-muted">
                {c.email} · {c.phone}
                {c.instagram && ` · ${c.instagram}`}
              </p>
              {cps.length > 0 && (
                <span className={chipCls}>
                  Seguimiento {cks.length}/{cps.length}
                </span>
              )}
              {avgGoal != null && <span className={chipCls}>Objetivos {avgGoal}%</span>}
              {!isCoach &&
                tracking.pending != null &&
                (tracking.pending > 0 ? (
                  <span className="rounded-full border border-warning/30 bg-warning-wash px-2 py-0.5 text-xs font-medium text-warning-ink">
                    Pendiente {Math.round(tracking.pending)} €
                  </span>
                ) : (
                  <span className="rounded-full border border-success/30 bg-success-wash px-2 py-0.5 text-xs font-medium text-success-ink">
                    Pagos al día
                  </span>
                ))}
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Link
              href={`/mensajes?cliente=${c.id}`}
              className="rounded-button border border-border px-3 py-1.5 text-sm hover:bg-hovered"
            >
              Mensajes
            </Link>
            {cps.length > 0 && cks.length < cps.length && (
              <Link
                href={`/clientes/${id}/seguimiento`}
                className="rounded-button bg-action px-3 py-1.5 text-sm font-medium text-action-ink"
              >
                Rellenar siguiente control
              </Link>
            )}
          </div>
        </div>

        {isAdmin && <ClientArchive client={c} place="aviso" />}
        <ClientStatusBar
          client={c}
          coaches={coaches}
          canManage={me?.role !== "coach"}
        />

        {warnings.length > 0 && (
          <div className="rounded-lg border border-warning/30 bg-warning-wash px-3 py-2 text-sm text-warning-ink">
            {warnings.map((w) => (
              <p key={w}>
                <TriangleAlert
                  className="inline h-4 w-4 shrink-0 align-[-3px] text-warning"
                  aria-hidden="true"
                />{" "}
                {w}
              </p>
            ))}
          </div>
        )}
      </div>

      <ClientTabs id={id} isCoach={isCoach} />

      {children}
    </div>
  );
}

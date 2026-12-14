import { createClient } from "@/lib/supabase/server";
import { requireStaff } from "@/lib/auth";
import { Constants } from "@/lib/supabase/database.types";
import { must } from "@/lib/supabase/must";
import { withInternal } from "@/lib/client-internal";
import { isOneOf, isUuid } from "@/lib/validate";
import { addDays, localToday } from "@/lib/dates";
import type { Client, HealthLevel } from "@/lib/types";
import {
  CLIENT_STATUS_LABELS,
  HEALTH_CHIP,
  HEALTH_DOT,
  HEALTH_LABELS,
  HEALTH_ORDER,
} from "@/lib/crm";
import Link from "next/link";
import {
  Activity,
  Archive,
  CircleDot,
  Hand,
  StickyNote,
  Timer,
  TriangleAlert,
  User,
  Users,
} from "lucide-react";
import { EmptyState } from "@/components/empty-state";
import { cell, row, Table, TableHead } from "@/components/table-head";
import { FilterForm } from "@/components/filter-form";
import { Segmented, SegmentedLink } from "@/components/segmented";


const selectCls =
  "rounded-button border border-line-strong bg-card px-2 py-1.5 text-sm";

export default async function ClientesPage({
  searchParams,
}: {
  searchParams: Promise<{
    estado?: string;
    coach?: string;
    salud?: string;
    riesgo?: string;
    q?: string;
  }>;
}) {
  const { estado, coach, salud: saludParam, riesgo, q } = await searchParams;
  // riesgo=1 era el filtro binario anterior; ahora es "solo rojos"
  const salud = saludParam || (riesgo ? "rojo" : "");
  const { role } = await requireStaff();
  const supabase = await createClient();
  const isManager = role !== "coach";
  const isAdmin = role === "admin";
  // la papelera viaja en el mismo selector de estado, pero solo la abre el admin:
  // es quien archiva y el único que puede restaurar
  const verArchivados = isAdmin && estado === "archivados";

  const search = (q ?? "").trim();
  // caracteres con significado en el filtro or() de PostgREST
  const safe = search.replace(/[,()%]/g, " ").trim();
  const orFilter = ["full_name", "email", "phone", "instagram", "program"]
    .map((col) => `${col}.ilike.%${safe}%`)
    .join(",");

  // El semáforo, las notas y las alertas están en client_internal (lib/client-internal)
  let query = supabase
    .from("clients")
    .select("*, client_internal(*)")
    .order("created_at", { ascending: false });
  // mismo ámbito que el listado pero SIN el filtro de color, para poder contar
  // cuántos hay de cada uno sin que el propio filtro falsee el recuento
  let tally = supabase.from("clients").select("client_internal(health_level)");

  // "archivados" no es un estado más: es la papelera, y este es el único sitio de
  // la app donde se ven. En cualquier otra vista un archivado no existe.
  if (verArchivados) {
    query = query.not("archived_at", "is", null);
    tally = tally.not("archived_at", "is", null);
  } else {
    query = query.is("archived_at", null);
    tally = tally.is("archived_at", null);
    // Solo valores del enum client_status llegan al .eq: cualquier otro (URL a mano,
    // o "archivados" de alguien que no es admin) reventaría la consulta y la lista
    // saldría vacía. Se ignoran.
    if (isOneOf(Constants.public.Enums.client_status, estado)) {
      query = query.eq("status", estado);
      tally = tally.eq("status", estado);
    } else if (estado !== "todos") {
      // sin filtro de estado se ocultan los finalizados (histórico): son mayoría
      // muerta en cuentas con recorrido y entierran a los activos
      query = query.neq("status", "finalizado");
      tally = tally.neq("status", "finalizado");
    }
  }
  // un coach que no es UUID (URL a mano) reventaría la consulta: se ignora, como estado
  if (isUuid(coach)) {
    query = query.eq("coach_id", coach);
    tally = tally.eq("coach_id", coach);
  }
  if (search) {
    query = query.or(orFilter);
    tally = tally.or(orFilter);
  }
  // Un filtro sobre la tabla embebida solo vacía el embebido; el «not is null» quita
  // además la ficha (lo que haría un !inner, sin cambiar el tipo de la consulta).
  if (salud === "atencion")
    query = query
      .in("client_internal.health_level", ["rojo", "ambar"])
      .not("client_internal", "is", null);
  else if (salud)
    query = query.eq("client_internal.health_level", salud).not("client_internal", "is", null);

  const [clientsResult, coachesResult, tallyResult] = await Promise.all([
    query,
    supabase.from("profiles").select("*").eq("role", "coach").order("full_name"),
    tally,
  ]);
  // Si falla, error.tsx: una lista vacía dice «aún no hay clientes» y lleva a darlos
  // de alta otra vez.
  const clients = must(clientsResult, "clientes");
  const coaches = must(coachesResult, "clientes coaches");
  const tallyData = must(tallyResult, "clientes recuento");

  const counts = tallyData.reduce(
    (acc, c) => {
      // sin fila interna (no debería pasar) cuenta como sin datos
      const lvl = (c.client_internal?.health_level ?? "gris") as HealthLevel;
      acc[lvl] = (acc[lvl] ?? 0) + 1;
      return acc;
    },
    {} as Record<HealthLevel, number>
  );
  const total = tallyData.length;
  const atencion = (counts.rojo ?? 0) + (counts.ambar ?? 0);

  // conserva el resto de filtros al pinchar un color; repinchar el activo lo quita
  const saludHref = (lvl: string) => {
    const sp = new URLSearchParams();
    if (estado) sp.set("estado", estado);
    if (coach) sp.set("coach", coach);
    if (q) sp.set("q", q);
    if (lvl && lvl !== salud) sp.set("salud", lvl);
    const qs = sp.toString();
    return `/clientes${qs ? `?${qs}` : ""}`;
  };

  // La renovación próxima ya no es un banner aparte: se marca en la fila del
  // cliente al que le toca. Un aviso que casi siempre está vacío no merece una
  // franja fija encima del listado, y así se ve DE QUIÉN es sin abrir nada.
  const hoy = localToday();
  const limite = addDays(hoy, 14);

  const coachName = (id: string | null) =>
    coaches?.find((c) => c.id === id)?.full_name;

  const filas = clients.map(withInternal) as Client[];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-semibold">Clientes</h1>
        {isManager && (
          <Link
            href="/clientes/nuevo"
            className="rounded-button bg-action px-3 py-1.5 text-sm font-medium text-action-ink"
          >
            + Añadir cliente
          </Link>
        )}
      </div>

      {/* Barra de acción: buscador, filtros y semáforo en una sola línea, como
          la de HubFit. Antes eran tres bloques apilados (form, botón Filtrar y
          una fila de seis píldoras de colores) y el primer cliente empezaba a
          mitad de pantalla. */}
      <FilterForm className="flex flex-wrap items-center gap-2 border-b border-border pb-3">
        <input
          type="search"
          name="q"
          defaultValue={q ?? ""}
          placeholder="Buscar por nombre, email, teléfono…"
          className="min-w-52 flex-1 rounded-button border border-line-strong bg-card px-3 py-1.5 text-sm outline-none sm:max-w-72"
        />
        {/* el semáforo sale del form (son enlaces), así que viaja en un hidden
            para no perderse al cambiar de estado o de coach */}
        <input type="hidden" name="salud" value={salud} />
        {isManager && (
          <>
            <select name="estado" defaultValue={estado ?? ""} className={selectCls}>
              <option value="">Todos (sin finalizados)</option>
              <option value="todos">Todos los estados</option>
              {Object.entries(CLIENT_STATUS_LABELS).map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
              {/* nada de iconos aquí: el HTML no deja meter un <svg> dentro
                  de un <option> y rompe la hidratación */}
              {isAdmin && <option value="archivados">Archivados</option>}
            </select>
            <select name="coach" defaultValue={coach ?? ""} className={selectCls}>
              <option value="">Todos los coaches</option>
              {coaches?.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.full_name}
                </option>
              ))}
            </select>
          </>
        )}

        <Segmented>
          <SegmentedLink href={saludHref("")} active={!salud}>
            Todos <b className="tabular-nums">{total}</b>
          </SegmentedLink>
          <SegmentedLink
            href={saludHref("atencion")}
            active={salud === "atencion"}
            title="En riesgo y requieren atención"
          >
            Atención <b className="tabular-nums">{atencion}</b>
          </SegmentedLink>
          {/* solo los niveles con gente dentro: seis puntos fijos, la mitad a
              cero, es leyenda de gráfica y no un filtro */}
          {HEALTH_ORDER.filter((lvl) => counts[lvl]).map((lvl) => (
            <SegmentedLink
              key={lvl}
              href={saludHref(lvl)}
              active={salud === lvl}
              title={HEALTH_LABELS[lvl]}
            >
              <span
                className={`size-2 rounded-full ${HEALTH_DOT[lvl]}`}
                aria-hidden="true"
              />
              <span className="sr-only">{HEALTH_LABELS[lvl]}</span>
              <span className="tabular-nums">{counts[lvl]}</span>
            </SegmentedLink>
          ))}
        </Segmented>
      </FilterForm>

      {verArchivados && (
        <p className="rounded-card border border-border bg-card p-3 text-sm text-body">
          <Archive className="inline h-4 w-4 shrink-0 align-[-3px]" aria-hidden="true" />{" "}
          Clientes archivados. No cuentan en el panel, no reciben recordatorios y
          no pueden entrar en la app, pero conservan su histórico y sus pagos siguen
          contando en la facturación. Entra en la ficha para restaurar.
        </p>
      )}

      {!filas.length ? (
        verArchivados ? (
          <EmptyState icon={Archive} title="No hay clientes archivados">
            {coach || q || salud
              ? "Con esos filtros no aparece ninguno."
              : "Aquí caen los clientes que archives desde su ficha."}
          </EmptyState>
        ) : (
          <EmptyState
            icon={Users}
            title="No hay clientes"
            action={
              isManager && (
                <Link
                  href="/clientes/nuevo"
                  className="rounded-button bg-action px-3 py-1.5 text-sm font-medium text-action-ink"
                >
                  + Añadir cliente
                </Link>
              )
            }
          >
            {estado || coach || q || salud
              ? "Con esos filtros no aparece ninguno."
              : "Se crean solos al marcar un lead como vendido. Añádelos a mano solo para migrar clientes existentes: no cuentan como venta."}
          </EmptyState>
        )
      ) : (
        // Tabla en vez de tarjetas: los avisos de un cliente (cobro, edición a
        // mano, renovación) aparecen o no, y sueltos en una fila flexible
        // descolocaban todo lo demás. En columna, el hueco vacío también informa.
        <Table>
            {/* w-full: el nombre se queda el ancho sobrante y las demás
                columnas se aprietan a la derecha, en vez de repartirse el hueco
                y dejar el semáforo flotando a mitad de pantalla */}
            <TableHead
              cols={[
                { label: "Cliente", icon: User, className: "w-full" },
                { label: "Salud", icon: Activity },
                { label: "Estado", icon: CircleDot },
                { label: "Avisos", icon: TriangleAlert },
                { label: "Renueva", icon: Timer },
              ]}
            />
            <tbody>
              {filas.map((p) => {
                // el nivel que enseñamos es el calculado: si el coach lo ha
                // forzado, el de debajo sigue siendo la señal que hay que ver
                const auto = p.health_detail.auto_level ?? p.health_level;
                const renueva = p.period_end;
                const proxima =
                  !!renueva &&
                  p.status === "activo" &&
                  renueva >= hoy &&
                  renueva <= limite;
                return (
                  <tr key={p.id} className={row}>
                    <td className={cell}>
                      <Link
                        href={`/clientes/${p.id}`}
                        className="block min-w-0 hover:text-accent"
                      >
                        <span className="font-medium">
                          {p.full_name}
                          {p.notes && (
                            <span title="Tiene anotaciones" className="ml-1.5">
                              <StickyNote
                                className="inline h-3.5 w-3.5 text-muted"
                                aria-hidden="true"
                              />
                            </span>
                          )}
                        </span>
                        <span className="block truncate text-muted">
                          {p.program || "Sin programa"}
                          {coachName(p.coach_id) && ` · ${coachName(p.coach_id)}`}
                        </span>
                      </Link>
                    </td>
                    <td className={cell}>
                      <span
                        title={[
                          HEALTH_LABELS[p.health_level],
                          p.health_override &&
                            `Puesto a mano: ${p.health_override_reason}`,
                          ...p.risk_reasons,
                        ]
                          .filter(Boolean)
                          .join("\n")}
                        className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2 py-0.5 text-xs ${HEALTH_CHIP[auto]}`}
                      >
                        <span
                          className={`size-2 shrink-0 rounded-full ${HEALTH_DOT[auto]}`}
                          aria-hidden="true"
                        />
                        {HEALTH_LABELS[auto]}
                      </span>
                    </td>
                    <td className={cell}>
                      <span
                        className={`whitespace-nowrap rounded-full px-2 py-0.5 text-xs ${
                          p.status === "por_asignar"
                            ? "bg-warning-wash border border-warning/30 text-warning-ink"
                            : p.status === "pausado"
                              ? "bg-accent-wash border border-accent/30 text-accent-ink"
                              : "text-muted"
                        }`}
                      >
                        {CLIENT_STATUS_LABELS[p.status]}
                        {p.status === "pausado" &&
                          p.paused_until &&
                          ` · hasta ${new Date(p.paused_until).toLocaleDateString("es-ES")}`}
                      </span>
                    </td>
                    <td className={cell}>
                      <span className="flex flex-wrap items-center gap-1">
                        {p.commercial_flags.length > 0 && (
                          <span
                            title={p.commercial_flags.join("\n")}
                            className="whitespace-nowrap rounded-full bg-sunken px-2 py-0.5 text-xs text-body"
                          >
                            € Cobro
                          </span>
                        )}
                        {p.health_override && (
                          <span
                            title={`Puesto a mano: ${p.health_override_reason}`}
                            className="whitespace-nowrap rounded-full border border-border px-2 py-0.5 text-xs text-muted"
                          >
                            <Hand
                              className="inline h-3.5 w-3.5 align-[-3px]"
                              aria-hidden="true"
                            />{" "}
                            Editado
                          </span>
                        )}
                      </span>
                    </td>
                    <td className={`whitespace-nowrap ${cell}`}>
                      {renueva ? (
                        <span
                          title={proxima ? "Renueva en menos de 14 días" : undefined}
                          className={
                            proxima
                              ? "rounded-full border border-warning/30 bg-warning-wash px-2 py-0.5 text-xs text-warning-ink"
                              : "text-muted"
                          }
                        >
                          {new Date(renueva).toLocaleDateString("es-ES")}
                        </span>
                      ) : (
                        <span className="text-faint">—</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
        </Table>
      )}
    </div>
  );
}

import type {
  Lead,
  Appointment,
  Client,
  HealthLevel,
  HealthDetail,
  SuccessStory,
  Plan,
  PlanCheckpoint,
  PlanPaymentOption,
  PaymentMode,
} from "@/lib/types";

export const CLIENT_STATUS_LABELS: Record<Client["status"], string> = {
  por_asignar: "Por asignar",
  activo: "Activo",
  pausado: "Pausado",
  finalizado: "Finalizado",
};

export const LEAD_STATUS_LABELS: Record<Lead["status"], string> = {
  sin_contactar: "Sin contactar",
  avisado: "Avisado",
  caso_enviado: "Caso enviado",
  recordado: "Recordado",
  vendido: "Vendido",
  perdido: "Perdido",
  cancelado: "Cancelado",
  no_acude: "No acude",
};

// Precio vigente del pago completo: la oferta sustituye al normal mientras esté informada.
export function planPrice(p: Plan) {
  return p.offer_price ?? p.price;
}

// Formas de pago configuradas en el programa.
export function planModes(p: Plan): PaymentMode[] {
  const modes: PaymentMode[] = [];
  if (p.price != null) modes.push("completo");
  if (p.installments && p.installment_amount) modes.push("fraccionado");
  return modes;
}

export function planLabel(p: Plan) {
  const parts: string[] = [];
  if (p.price != null) parts.push(`${planPrice(p)} €${p.offer_price ? " oferta" : ""}`);
  if (p.installments && p.installment_amount)
    parts.push(`${p.installments}×${p.installment_amount} €`);
  const pago = parts.length ? ` · ${parts.join(" · ")}` : " · sin forma de pago";
  return `${p.name} — ${p.months} meses${pago}`;
}

// Autorrelleno de una venta/renovación según programa y modalidad. Si la
// modalidad pedida no está configurada, cae a la primera disponible.
// Fraccionado: cada plazo cubre months/installments meses (redondeado), editable después.
export function planSale(plan: Plan | undefined, mode: PaymentMode) {
  if (!plan) return { planId: "", program: "", months: "4", price: "", mode };
  const modes = planModes(plan);
  const m = modes.includes(mode) ? mode : modes[0];
  const base = { planId: plan.id, program: plan.name, months: String(plan.months) };
  if (!m) return { ...base, price: "", mode: "completo" as PaymentMode };
  return m === "fraccionado"
    ? {
        ...base,
        months: String(Math.max(1, Math.round(plan.months / plan.installments!))),
        price: String(plan.installment_amount),
        mode: m,
      }
    : { ...base, price: String(planPrice(plan)), mode: m };
}

// Título de un checkpoint del seguimiento. Los controles se numeran contando
// solo control/cambio_bloque/final (llamada y renovación van sin número, como
// en el sheet original). Un título manual siempre gana.
// Título de un checkpoint. formNames permite titular los puntos de tipo
// formulario con el nombre del formulario asociado.
// Lo que necesita el título: vale para un checkpoint guardado o uno aún sin guardar.
export type CheckpointLike = Pick<PlanCheckpoint, "position" | "kind" | "title" | "form_id">;

export function checkpointTitle(
  cp: CheckpointLike,
  all: CheckpointLike[],
  formNames?: Record<string, string>
) {
  if (cp.title) return cp.title;
  if (cp.kind === "llamada") return "Llamada";
  if (cp.kind === "renovacion") return "Renovación";
  if (cp.kind === "formulario")
    return formNames?.[cp.form_id ?? ""] ?? "Formulario";
  const n = all.filter(
    (x) =>
      x.position <= cp.position &&
      x.kind !== "llamada" &&
      x.kind !== "renovacion" &&
      x.kind !== "formulario"
  ).length;
  if (cp.kind === "control_bloque") return `${n}º control de bloque`;
  if (cp.kind === "final") return `${n}º control · fin de programa`;
  return `${n}º control`;
}

// Semáforo del cliente. El color lo calcula evaluate_client_risk() cada noche
// y vive en clients.health_level; aquí solo se presenta.
export const HEALTH_LABELS: Record<HealthLevel, string> = {
  azul: "Transformación top",
  verde: "Todo en orden",
  ambar: "Requiere atención",
  rojo: "En riesgo",
  blanco: "No empezó",
  gris: "Sin datos",
};

export const HEALTH_DOT: Record<HealthLevel, string> = {
  azul: "bg-accent",
  verde: "bg-success",
  ambar: "bg-warning",
  rojo: "bg-danger",
  // blanco sobre fondo blanco no se ve: lleva borde propio. Y gris tampoco se
  // ve sobre una superficie hundida (el grupo segmentado del semáforo), así
  // que el mismo remedio.
  blanco: "bg-card border border-line-contrast",
  gris: "bg-sunken border border-line-contrast",
};

// wash + ink + borde. El sistema no pinta estados con relleno saturado:
// success y warning no llegan a 4.5:1 contra texto blanco.
export const HEALTH_CHIP: Record<HealthLevel, string> = {
  azul: "bg-accent-wash text-accent-ink border border-accent/30",
  verde: "bg-success-wash text-success-ink border border-success/30",
  ambar: "bg-warning-wash text-warning-ink border border-warning/30",
  rojo: "bg-danger-wash text-danger-ink border border-danger/30",
  blanco: "bg-card text-body border border-line-strong",
  gris: "bg-sunken text-body border border-line",
};

// Orden de peor a mejor, para listar y ordenar. gris al final: no es una nota.
export const HEALTH_ORDER: HealthLevel[] = [
  "rojo",
  "ambar",
  "verde",
  "azul",
  "blanco",
  "gris",
];

export const HEALTH_AXIS_LABELS = {
  adherencia: "Adherencia",
  metricas: "Objetivos",
  satisfaccion: "Satisfacción",
} as const;

// Desglose por eje listo para pintar, en orden fijo. Un eje que la evaluación
// no llegó a calcular sale como gris.
export function healthAxes(detail: HealthDetail) {
  const pct = (v: number | null | undefined) =>
    v == null ? null : Math.round(v * 100);
  return [
    {
      key: "adherencia" as const,
      label: HEALTH_AXIS_LABELS.adherencia,
      level: detail.adherencia?.level ?? "gris",
      value: pct(detail.adherencia?.score),
      detail:
        detail.adherencia == null
          ? "Sin nada asignado en los últimos 28 días"
          : [
              detail.adherencia.entrenos != null &&
                `entrenos ${pct(detail.adherencia.entrenos)} %`,
              detail.adherencia.datos != null &&
                `datos ${pct(detail.adherencia.datos)} %`,
              detail.adherencia.formularios != null &&
                `formularios ${pct(detail.adherencia.formularios)} %`,
            ]
              .filter(Boolean)
              .join(" · "),
      display:
        detail.adherencia?.score == null
          ? "—"
          : `${pct(detail.adherencia.score)} %`,
    },
    {
      key: "metricas" as const,
      label: HEALTH_AXIS_LABELS.metricas,
      level: detail.metricas?.level ?? "gris",
      value: pct(detail.metricas?.score),
      detail:
        detail.metricas?.score == null
          ? "Sin objetivos medibles con recorrido suficiente"
          : `${detail.metricas.objetivos ?? 0} objetivo(s) · progreso frente a lo esperado por tiempo`,
      display:
        detail.metricas?.score == null
          ? "—"
          : `${Math.round(detail.metricas.score * 100)} %`,
    },
    {
      key: "satisfaccion" as const,
      label: HEALTH_AXIS_LABELS.satisfaccion,
      level: detail.satisfaccion?.level ?? "gris",
      value: detail.satisfaccion?.nota ?? null,
      detail:
        detail.satisfaccion?.nota == null
          ? "Sin nota en los últimos 90 días"
          : `del check-in del ${new Date(
              detail.satisfaccion.fecha ?? ""
            ).toLocaleDateString("es-ES")}`,
      display:
        detail.satisfaccion?.nota == null
          ? "—"
          : `${detail.satisfaccion.nota}/10`,
    },
  ];
}

export type PaymentTrackingRow = {
  plan_id: string | null;
  amount: number;
  status: string;
  payment_mode: string;
};

// Seguimiento de pagos del cliente a partir de sus filas de payments:
// total pagado, pagado del programa actual frente al esperado por modalidad.
// Lo esperado se resuelve por precedencia: precio acordado del cliente >
// su modalidad de pago (plan_payment_options) > fraccionado legado del plan >
// precio del plan.
export function paymentTracking(
  client: Client,
  plans: Plan[],
  rows: PaymentTrackingRow[],
  options: PlanPaymentOption[] = []
) {
  const current =
    plans.find((p) => p.id === client.plan_id) ??
    plans.find((p) => p.name === client.program);
  const option = client.payment_option_id
    ? options.find((o) => o.id === client.payment_option_id)
    : undefined;
  const paid = rows.filter((r) => r.status === "pagado");
  const totalPaid = paid.reduce((s, r) => s + Number(r.amount), 0);
  const planPaidRows = current ? paid.filter((r) => r.plan_id === current.id) : [];
  const planPaid = planPaidRows.reduce((s, r) => s + Number(r.amount), 0);
  const fraccionado = !!(
    (option && option.installments) ||
    (!option &&
      client.payment_mode === "fraccionado" &&
      current?.installments &&
      current?.installment_amount)
  );
  const expected =
    client.agreed_price ??
    (option
      ? Number(option.total)
      : current
        ? fraccionado
          ? current.installments! * current.installment_amount!
          : planPrice(current)
        : null);
  return {
    option,
    current,
    totalPaid,
    planPaid,
    expected,
    pending: expected != null ? expected - planPaid : null,
    fraccionado,
    plazosPagados: planPaidRows.filter((r) => r.payment_mode === "fraccionado")
      .length,
  };
}

export const TZ = "Europe/Madrid";

export function fmtDate(iso: string) {
  return new Date(iso).toLocaleDateString("es-ES", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: TZ,
  });
}

export function fmtTime(iso: string) {
  return new Date(iso).toLocaleTimeString("es-ES", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: TZ,
  });
}

export function renderTemplate(
  body: string,
  ctx: {
    lead?: Lead;
    appointment?: Appointment | null;
    story?: SuccessStory | null;
    closerName?: string;
    pago?: { programa: string; meses: number; link: string };
  }
) {
  const vars: Record<string, string> = {
    "lead.nombre": ctx.lead?.full_name.split(" ")[0] ?? "",
    "closer.nombre": ctx.closerName ?? "",
    "cita.fecha": ctx.appointment ? fmtDate(ctx.appointment.starts_at) : "",
    "cita.hora": ctx.appointment ? fmtTime(ctx.appointment.starts_at) : "",
    "cita.meet": ctx.appointment?.meet_link ?? "",
    "caso.nombre": ctx.story?.name ?? "",
    "caso.problema": ctx.story?.problem ?? "",
    "caso.video": ctx.story?.video_url ?? "",
    "pago.programa": ctx.pago?.programa ?? "",
    "pago.meses": ctx.pago ? String(ctx.pago.meses) : "",
    "pago.link": ctx.pago?.link ?? "",
  };
  return body.replace(/\{\{\s*([\w.]+)\s*\}\}/g, (_, key) => vars[key] ?? "");
}

export function waLink(phone: string, text: string) {
  const digits = phone.replace(/\D/g, "");
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
}

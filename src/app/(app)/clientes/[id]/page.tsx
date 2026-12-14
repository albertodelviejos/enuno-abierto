import { Activity, AtSign, IdCard, Mail, Phone, Tag, Timer, User } from "lucide-react";
import { Panel, PanelRow, DeltaChip } from "@/components/panel";
import { ClientCard } from "@/components/client-card";
import { RetencionSection } from "@/components/retencion-section";
import { IaSection } from "@/components/ia-section";
import { ClientArchive } from "@/components/client-archive";
import { ClientSummary } from "@/components/client-summary";
import { Suspense } from "react";
import { getClientHeader, getClientForms } from "@/lib/client-detail";

export default async function ClienteResumenPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const { c, isAdmin, plansArr, optionsArr, goalsArr, tracking, daysLeft } =
    await getClientHeader(id);
  const { forms, submissions, formRequests, formsError } = await getClientForms(id);

  // Objetivo sugerido por la última respuesta de formulario con campo
  // vinculado a "objetivo del cliente" (revisión del coach: solo sugiere)
  let suggestedObjective: string | undefined;
  for (const s of submissions) {
    const f = forms.find((x) => x.id === s.form_id);
    const field = f?.fields.find((x) => x.map?.target === "objective");
    const v = field ? s.answers[field.key] : undefined;
    if (v && v.trim() && v.trim() !== c.objective.trim()) {
      suggestedObjective = v.trim();
      break;
    }
  }

  return (
    <div className="space-y-6">
      <Suspense fallback={<p role="status" className="text-sm text-muted">Cargando resumen semanal…</p>}>
        <ClientSummary clientId={id} forms={forms} submissions={submissions}
          requests={formRequests} formsError={formsError} />
      </Suspense>
      {/* Ficha de datos al estilo HubFit: etiqueta/valor con icono, y los
          números de un vistazo en la columna de al lado. */}
      {/* Dos columnas iguales, no 1+2: con solo dos paneles, darle un tercio a
          «Datos» partía el email en dos líneas mientras «Objetivos» sobraba
          ancho. Las tres columnas de HubFit son para seis paneles, no para dos. */}
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <Panel icon={User} title="Datos del cliente">
          <PanelRow icon={IdCard} label="Nombre">
            {c.full_name}
          </PanelRow>
          <PanelRow icon={Mail} label="Email">
            <span className="truncate">{c.email || "—"}</span>
          </PanelRow>
          <PanelRow icon={Phone} label="Teléfono">
            {c.phone || "—"}
          </PanelRow>
          {c.instagram && (
            <PanelRow icon={AtSign} label="Instagram">
              {c.instagram}
            </PanelRow>
          )}
          <PanelRow icon={Timer} label="Duración">
            {daysLeft != null && daysLeft >= 0 ? (
              <span className="rounded-md bg-accent-wash px-1.5 py-0.5 text-xs font-medium text-accent-ink">
                Renueva en {daysLeft} días
              </span>
            ) : (
              "—"
            )}
          </PanelRow>
          <PanelRow icon={Tag} label="Programa">
            {tracking.current?.name ?? "Sin programa"}
          </PanelRow>
        </Panel>

        <Panel icon={Activity} title="Objetivos">
          {goalsArr.length === 0 ? (
            <p className="text-sm text-muted">Sin objetivos medibles todavía.</p>
          ) : (
            <div className="-my-2">
              {goalsArr.map((g) => {
                const p = g.progress_pct;
                return (
                  <div
                    key={g.id}
                    className="flex items-center gap-3 border-b border-border py-2.5 text-sm last:border-b-0"
                  >
                    <span className="flex-1 truncate">{g.name}</span>
                    <span className="tabular-nums text-muted">
                      {g.current_value ?? "—"}
                      {g.unit ? ` ${g.unit}` : ""}
                    </span>
                    {p != null && <DeltaChip pct={p - 100} />}
                  </div>
                );
              })}
            </div>
          )}
        </Panel>
      </div>

      {/* La IA la redacta desde la transcripción de la primera videollamada. Es un
          texto único que se rehace; el seguimiento va aparte. En la base sigue
          llamándose anamnesis (clients.anamnesis), pero de cara al coach es la
          valoración inicial: es como llamáis vosotros a esa llamada. */}
      <IaSection
        kind="anamnesis"
        targetId={id}
        initial={c.anamnesis}
        title="Valoración inicial"
        placeholder="Pega aquí la transcripción de la videollamada de valoración"
        buttonLabel="Redactar valoración con IA"
        clearable
      />

      <div className="grid items-start gap-6 lg:grid-cols-2">
        <ClientCard
          client={c}
          plans={plansArr}
          planOptions={optionsArr}
          showHeader={false}
          suggestedObjective={suggestedObjective}
        />
        <RetencionSection client={c} />
      </div>

      {isAdmin && <ClientArchive client={c} place="accion" />}
    </div>
  );
}

import { createClient } from "@/lib/supabase/server";
import { getMyClientId } from "@/lib/auth";
import { must } from "@/lib/supabase/must";
import type { AppForm, Client, ClientSession } from "@/lib/types";
import { ClientWeek } from "@/components/client-week";
import { LogoutButton } from "@/components/logout-button";
import { PushBanner } from "@/components/push-optin";
import { CircleHelp, Dumbbell, Mail, Megaphone } from "lucide-react";
import { IconTile } from "@/components/icon-tile";


export default async function MiPage() {
  const supabase = await createClient();

  // Un fallo de la base no es «tu email no está dado de alta»: lo pinta error.tsx
  let clientId = await getMyClientId();
  if (!clientId) {
    // el usuario pudo crearse antes que su ficha: intenta enlazar por email
    clientId = must(await supabase.rpc("claim_client"), "claim_client");
  }

  if (!clientId) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-3 py-16 text-center">
        <IconTile icon={CircleHelp} />
        <p className="font-medium">Tu email no está dado de alta como cliente</p>
        <p className="text-sm opacity-60">
          Pide a tu coach que compruebe el email de tu ficha y vuelve a entrar.
        </p>
        <LogoutButton />
      </div>
    );
  }

  const [{ data: client }, { data: sessions }, { data: weekMessages }] =
    await Promise.all([
      supabase.from("clients").select("*").eq("id", clientId).single(),
      supabase
        .from("client_sessions")
        .select("*")
        .eq("client_id", clientId)
        .order("date"),
      supabase.rpc("my_week_messages"),
    ]);

  // CHT2: badge de mensajes sin leer del chat con el coach
  const { data: unreadMessages } = await supabase.rpc("my_unread_messages");

  const allSessions = (sessions as ClientSession[]) ?? [];
  const exerciseIds = [
    ...new Set(
      allSessions.flatMap((s) =>
        s.blocks.flatMap((b) => [
          ...(b.exercise_ids ?? []),
          ...(b.exercises ?? []).map((p) => p.exercise_id),
        ])
      )
    ),
  ];
  const { data: exercises } = exerciseIds.length
    ? await supabase.from("exercises").select("*").in("id", exerciseIds)
    : { data: [] };

  const messages = (weekMessages ?? []).map(
    (m) => m.message
  );

  // Tareas del día (cardio, peso, fotos, formularios…). Se registran desde el propio
  // día, así que hacen falta los catálogos y lo ya hecho para no pedir dos veces lo
  // mismo. Solo se consulta si el cliente tiene alguna: quien no tiene programa con
  // tareas no paga estas cinco lecturas.
  const hayTareas = allSessions.some((s) => (s.tasks ?? []).length > 0);
  let tareas = undefined;
  if (hayTareas) {
    const [
      { data: metricDefs },
      { data: forms },
      { data: logs },
      { data: metricRows },
      { data: photoRows },
      { data: submissions },
    ] = await Promise.all([
      supabase.from("metric_defs").select("id, name, unit").order("name"),
      supabase.from("forms").select("*").eq("active", true),
      supabase
        .from("client_task_logs")
        .select("session_id, task_index")
        .eq("client_id", clientId),
      supabase.from("client_metrics").select("date").eq("client_id", clientId),
      supabase.from("progress_photos").select("date").eq("client_id", clientId),
      supabase
        .from("form_submissions")
        .select("form_id")
        .eq("client_id", clientId),
    ]);
    tareas = {
      metricDefs: metricDefs ?? [],
      forms: (forms as AppForm[]) ?? [],
      logs: logs ?? [],
      metricDates: [
        ...new Set((metricRows ?? []).map((m) => m.date)),
      ],
      photoDates: [
        ...new Set((photoRows ?? []).map((p) => p.date)),
      ],
      submittedFormIds: [
        ...new Set(
          (submissions ?? []).map((s) => s.form_id)
        ),
      ],
    };
  }

  return (
    <div className="space-y-4">
      <PushBanner />
      <a
        href="/app/wod"
        className="reveal lift block rounded-xl border border-dashed border-border p-3 text-center text-sm opacity-80 hover:opacity-100"
      >
        <Dumbbell className="inline h-4 w-4 shrink-0 align-[-3px]" aria-hidden="true" /> <b>Abre tu entrenamiento de hoy</b> — vídeos, series y pesos
      </a>
      {Number(unreadMessages) > 0 && (
        <a
          href="/app/mensajes"
          className="reveal block rounded-xl border border-accent/40 bg-accent-soft p-3 text-center text-sm"
        >
          <Mail className="inline h-4 w-4 shrink-0 align-[-3px]" aria-hidden="true" /> Tienes <b>{Number(unreadMessages)}</b> mensaje
          {Number(unreadMessages) === 1 ? "" : "s"} sin leer
        </a>
      )}
      {messages.map((m, i) => (
        <p
          key={i}
          className="reveal rounded-xl border border-accent/30 bg-accent/10 p-3 text-sm"
        >
          <Megaphone className="inline h-4 w-4 shrink-0 align-[-3px]" aria-hidden="true" /> {m}
        </p>
      ))}
      <div className="reveal">
        <ClientWeek
          client={client as Client}
          sessions={allSessions}
          exercises={exercises ?? []}
          tareas={tareas}
        />
      </div>
    </div>
  );
}

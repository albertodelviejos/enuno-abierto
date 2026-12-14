"use client";

import { createClient } from "@/lib/supabase/client";
import { addDays, addMonths, localToday } from "@/lib/dates";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Constants } from "@/lib/supabase/database.types";
import type { AppRole, Profile, Task } from "@/lib/types";
import { isOneOf } from "@/lib/validate";
import { Repeat, X } from "lucide-react";

const inputCls =
  "rounded-lg border border-border bg-background px-2 py-1.5 text-sm outline-none";

// TSK-02: tareas puntuales o recurrentes, por miembro o por rol
export function TasksManager({
  tasks,
  team,
  myId,
  myRole,
}: {
  tasks: Task[];
  team: Profile[];
  myId: string;
  myRole: AppRole;
}) {
  const router = useRouter();
  const [scope, setScope] = useState<"mias" | "todas">("mias");
  const [form, setForm] = useState({
    title: "",
    assignee: myId, // id de miembro o "role:coach"
    due_date: "",
    recurring: "",
    link: "",
  });
  const [error, setError] = useState<string | null>(null);

  const memberName = (id: string | null) =>
    team.find((t) => t.id === id)?.full_name || "—";

  const today = localToday();
  const mine = (t: Task) =>
    t.assignee_id === myId || (t.role !== null && t.role === myRole);
  const visible = tasks.filter((t) => (scope === "mias" ? mine(t) : true));

  async function add(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    // "role:coach" asigna a un rol; cualquier otra cosa es el id de un miembro
    const role = form.assignee.startsWith("role:") ? form.assignee.slice(5) : null;
    const isRole = isOneOf(Constants.public.Enums.app_role, role);
    const { error } = await createClient().from("tasks").insert({
      title: form.title,
      assignee_id: isRole ? null : form.assignee,
      role: isRole ? role : null,
      due_date: form.due_date || null,
      recurring: form.recurring,
      link: form.link,
      created_by: myId,
    });
    if (error) {
      setError("No se pudo crear.");
      return;
    }
    setForm((f) => ({ ...f, title: "", link: "" }));
    router.refresh();
  }

  async function toggle(t: Task) {
    setError(null);
    const supabase = createClient();
    let patch: { due_date: string } | { done_at: string | null };
    if (!t.done_at && t.recurring && t.due_date) {
      // recurrente: al completar se reprograma la siguiente
      const next =
        t.recurring === "diaria"
          ? addDays(t.due_date, 1)
          : t.recurring === "semanal"
            ? addDays(t.due_date, 7)
            : addMonths(t.due_date, 1);
      patch = { due_date: next };
    } else {
      patch = { done_at: t.done_at ? null : new Date().toISOString() };
    }
    const { error } = await supabase.from("tasks").update(patch).eq("id", t.id);
    if (error) {
      setError("No se pudo guardar.");
      return;
    }
    router.refresh();
  }

  async function remove(id: number) {
    setError(null);
    const { error } = await createClient().from("tasks").delete().eq("id", id);
    if (error) {
      setError("No se pudo borrar.");
      return;
    }
    router.refresh();
  }

  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="font-medium">Tareas de equipo</h2>
        <div className="flex gap-1.5 text-xs">
          {(["mias", "todas"] as const).map((s) => (
            <button
              key={s}
              onClick={() => setScope(s)}
              className={`rounded-full px-2.5 py-1 ${
                scope === s
                  ? "bg-action text-action-ink"
                  : "border border-border opacity-70"
              }`}
            >
              {s === "mias" ? "Mías" : "Todas"}
            </button>
          ))}
        </div>
      </div>

      <form onSubmit={add} className="flex flex-wrap items-center gap-2">
        <input
          required
          placeholder="Nueva tarea"
          value={form.title}
          onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
          className={`${inputCls} flex-1 min-w-44`}
        />
        <select
          value={form.assignee}
          onChange={(e) => setForm((f) => ({ ...f, assignee: e.target.value }))}
          className={inputCls}
        >
          {team.map((t) => (
            <option key={t.id} value={t.id}>
              {t.full_name || "Sin nombre"}
            </option>
          ))}
          <option value="role:admin">Rol: admins</option>
          <option value="role:comercial">Rol: comerciales</option>
          <option value="role:coach">Rol: coaches</option>
        </select>
        <input
          type="date"
          value={form.due_date}
          onChange={(e) => setForm((f) => ({ ...f, due_date: e.target.value }))}
          className={inputCls}
        />
        <select
          value={form.recurring}
          onChange={(e) => setForm((f) => ({ ...f, recurring: e.target.value }))}
          className={inputCls}
        >
          <option value="">Puntual</option>
          <option value="diaria">Diaria</option>
          <option value="semanal">Semanal</option>
          <option value="mensual">Mensual</option>
        </select>
        <input
          placeholder="Enlace (opcional)"
          value={form.link}
          onChange={(e) => setForm((f) => ({ ...f, link: e.target.value }))}
          className={`${inputCls} w-40`}
        />
        <button
          type="submit"
          className="rounded-button bg-action px-3 py-1.5 text-sm font-medium text-action-ink"
        >
          Crear
        </button>
      </form>
      {error && <p className="text-sm text-danger">{error}</p>}

      <div className="grid gap-1.5 text-sm">
        {visible.map((t) => {
          const overdue = !t.done_at && t.due_date && t.due_date < today;
          return (
            <div
              key={t.id}
              className={`flex flex-wrap items-center gap-2 rounded-lg border px-3 py-2 ${
                overdue
                  ? "border-danger/30"
                  : "border-border"
              } ${t.done_at ? "opacity-40" : ""}`}
            >
              <input
                type="checkbox"
                checked={!!t.done_at}
                onChange={() => toggle(t)}
              />
              <span className={`flex-1 ${t.done_at ? "line-through" : ""}`}>
                {t.title}
                {t.link && (
                  <a
                    href={t.link}
                    target="_blank"
                    className="ml-1 text-xs opacity-60 hover:opacity-100"
                  >
                    ↗
                  </a>
                )}
              </span>
              {t.recurring && (
                <span className="rounded-full bg-surface px-2 py-0.5 text-xs">
                  <Repeat className="inline h-4 w-4 shrink-0 align-[-3px]" aria-hidden="true" /> {t.recurring}
                </span>
              )}
              <span className="text-xs opacity-60">
                {t.role ? `rol: ${t.role}` : memberName(t.assignee_id)}
              </span>
              {t.due_date && (
                <span
                  className={`text-xs ${overdue ? "text-danger" : "opacity-60"}`}
                >
                  {new Date(t.due_date).toLocaleDateString("es-ES")}
                </span>
              )}
              <button
                onClick={() => remove(t.id)}
                className="text-xs opacity-40 hover:opacity-100"
              >
                <X className="inline h-4 w-4 shrink-0 align-[-3px]" aria-hidden="true" />
              </button>
            </div>
          );
        })}
        {!visible.length && (
          <p className="text-sm opacity-60">
            {scope === "mias" ? "No tienes tareas pendientes." : "Sin tareas."}
          </p>
        )}
      </div>
    </section>
  );
}

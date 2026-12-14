"use client";

import { createClient } from "@/lib/supabase/client";
import { localToday } from "@/lib/dates";
import { useRouter } from "next/navigation";
import { useState } from "react";
import Link from "next/link";
import type { ProgramSummary } from "@/lib/types";

const inputCls =
  "rounded-lg border border-border bg-transparent px-3 py-1.5 text-sm outline-none";

type ClientRef = { id: string; full_name: string };

export function ProgramsGrid({
  programs,
  clients,
}: {
  programs: ProgramSummary[];
  clients: ClientRef[];
}) {
  const router = useRouter();
  const [fields, setFields] = useState({ name: "", weeks: "4", body_zone: "" });
  const [abierto, setAbierto] = useState(false);
  const [asignando, setAsignando] = useState<string | null>(null);
  const [cliente, setCliente] = useState("");
  const [inicio, setInicio] = useState(localToday());
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function crear(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const { data, error } = await createClient()
      .from("programs")
      .insert({
        name: fields.name,
        weeks: Number(fields.weeks) || 1,
        body_zone: fields.body_zone,
      })
      .select("id")
      .single();
    if (error) return setError(error.message);
    router.push(`/biblioteca/programas/${data.id}`);
  }

  async function asignar(p: ProgramSummary) {
    if (!cliente) return;
    setOcupado(true);
    setError(null);
    const { error } = await createClient().rpc("assign_program", {
      p_client: cliente,
      p_program: p.id,
      p_start: inicio,
    });
    setOcupado(false);
    if (error) return setError(error.message);
    const destino = cliente;
    setAsignando(null);
    setCliente("");
    router.push(`/clientes/${destino}`);
  }

  async function borrar(id: string) {
    const { error } = await createClient().from("programs").delete().eq("id", id);
    if (error) return setError(error.message);
    router.refresh();
  }

  return (
    <div className="space-y-4">
      {abierto ? (
        <form
          onSubmit={crear}
          className="flex flex-wrap gap-2 rounded-xl border border-border bg-surface p-3"
        >
          <input
            required
            placeholder="Nombre (p. ej. Mes 1 — Gym nivel 1)"
            value={fields.name}
            onChange={(e) => setFields((f) => ({ ...f, name: e.target.value }))}
            className={`${inputCls} flex-1 min-w-52`}
          />
          <input
            type="number"
            min="1"
            max="52"
            title="Semanas"
            value={fields.weeks}
            onChange={(e) => setFields((f) => ({ ...f, weeks: e.target.value }))}
            className={`${inputCls} w-20`}
          />
          <input
            placeholder="Zona / etiqueta"
            value={fields.body_zone}
            onChange={(e) =>
              setFields((f) => ({ ...f, body_zone: e.target.value }))
            }
            className={`${inputCls} w-40`}
          />
          <button
            type="submit"
            className="rounded-button bg-action px-3 py-1.5 text-sm font-medium text-action-ink"
          >
            Crear y editar
          </button>
          <button
            type="button"
            onClick={() => setAbierto(false)}
            className="rounded-button px-3 py-1.5 text-sm opacity-60 hover:opacity-100"
          >
            Cancelar
          </button>
        </form>
      ) : (
        <button
          onClick={() => setAbierto(true)}
          className="rounded-button bg-action px-3 py-1.5 text-sm font-medium text-action-ink"
        >
          Crear un programa
        </button>
      )}
      {error && <p className="text-sm text-danger">{error}</p>}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {programs.map((p) => (
          <div
            key={p.id}
            className="flex flex-col gap-2 rounded-xl border border-border bg-surface p-3"
          >
            <Link
              href={`/biblioteca/programas/${p.id}`}
              className="text-sm font-medium leading-snug hover:underline"
            >
              {p.name}
            </Link>
            <div className="flex flex-wrap gap-1">
              <span className="rounded-full bg-accent-soft px-2 py-0.5 text-[11px]">
                {p.weeks} semana{p.weeks !== 1 && "s"}
              </span>
              <span className="rounded-full bg-accent-soft px-2 py-0.5 text-[11px]">
                {p.session_count} sesion{p.session_count === 1 ? "" : "es"}
              </span>
              {p.message_count > 0 && (
                <span className="rounded-full bg-accent-soft px-2 py-0.5 text-[11px]">
                  {p.message_count} mensaje{p.message_count !== 1 && "s"}
                </span>
              )}
              {p.body_zone && (
                <span className="rounded-full bg-accent-soft px-2 py-0.5 text-[11px]">
                  {p.body_zone}
                </span>
              )}
            </div>
            <div className="mt-auto flex items-center gap-2 text-xs">
              {p.author && (
                <span className="flex-1 truncate opacity-50">{p.author}</span>
              )}
              <button
                onClick={() => setAsignando((a) => (a === p.id ? null : p.id))}
                className="opacity-40 hover:opacity-100"
              >
                Asignar
              </button>
              <button
                onClick={() => borrar(p.id)}
                className="opacity-40 hover:opacity-100"
              >
                Eliminar
              </button>
            </div>
            {asignando === p.id && (
              <div className="space-y-2 border-t border-border pt-2">
                <select
                  value={cliente}
                  onChange={(e) => setCliente(e.target.value)}
                  className={`${inputCls} w-full`}
                >
                  <option value="">Elige cliente…</option>
                  {clients.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.full_name}
                    </option>
                  ))}
                </select>
                <div className="flex gap-2">
                  <input
                    type="date"
                    title="Fecha de inicio"
                    value={inicio}
                    onChange={(e) => setInicio(e.target.value)}
                    className={`${inputCls} flex-1`}
                  />
                  <button
                    onClick={() => asignar(p)}
                    disabled={ocupado || !cliente}
                    className="rounded-button bg-action px-3 py-1.5 text-sm font-medium text-action-ink disabled:opacity-50"
                  >
                    {ocupado ? "Asignando…" : "Confirmar"}
                  </button>
                </div>
              </div>
            )}
          </div>
        ))}
      </div>
      {!programs.length && (
        <p className="text-sm opacity-60">Ningún programa con esos filtros.</p>
      )}
    </div>
  );
}

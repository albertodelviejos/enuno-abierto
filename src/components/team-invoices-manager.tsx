"use client";

import { createClient } from "@/lib/supabase/client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { MemberTerms, Profile, TeamInvoice } from "@/lib/types";

const inputCls =
  "rounded-lg border border-border bg-background px-2 py-1.5 text-sm outline-none";

const eur = new Intl.NumberFormat("es-ES", { style: "currency", currency: "EUR" });

const MONTHS = [
  "enero", "febrero", "marzo", "abril", "mayo", "junio",
  "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre",
];

// FIN-03: fijo + comisión del mes → factura del miembro → pagada = gasto
export function TeamInvoicesManager({
  team,
  terms,
  invoices,
}: {
  team: Profile[];
  terms: MemberTerms[];
  invoices: TeamInvoice[];
}) {
  const router = useRouter();
  const prev = new Date();
  prev.setMonth(prev.getMonth() - 1);
  const [form, setForm] = useState({
    user_id: "",
    year: String(prev.getFullYear()),
    month: String(prev.getMonth() + 1),
  });
  const [error, setError] = useState<string | null>(null);

  const withTerms = team.filter((p) => terms.some((t) => t.user_id === p.id));
  const memberName = (id: string) =>
    team.find((p) => p.id === id)?.full_name || "—";

  async function generate() {
    setError(null);
    const { error } = await createClient().rpc("create_team_invoice", {
      p_user: form.user_id,
      p_year: Number(form.year),
      p_month: Number(form.month),
    });
    if (error) {
      setError(
        error.message.includes("condiciones")
          ? "Ese miembro no tiene condiciones definidas."
          : "No se pudo generar."
      );
      return;
    }
    router.refresh();
  }

  async function markPaid(id: string) {
    await createClient()
      .from("team_invoices")
      .update({ status: "pagada", paid_at: new Date().toISOString() })
      .eq("id", id);
    router.refresh();
  }

  return (
    <section className="space-y-3 rounded-xl border border-border p-4">
      <h2 className="text-sm font-medium opacity-60">Facturas del equipo</h2>

      <div className="flex flex-wrap items-center gap-2">
        <select
          value={form.user_id}
          onChange={(e) => setForm((f) => ({ ...f, user_id: e.target.value }))}
          className={inputCls}
        >
          <option value="">Miembro…</option>
          {withTerms.map((p) => (
            <option key={p.id} value={p.id}>
              {p.full_name || p.id.slice(0, 8)}
            </option>
          ))}
        </select>
        <select
          value={form.month}
          onChange={(e) => setForm((f) => ({ ...f, month: e.target.value }))}
          className={inputCls}
        >
          {MONTHS.map((m, i) => (
            <option key={m} value={i + 1}>
              {m}
            </option>
          ))}
        </select>
        <input
          type="number"
          value={form.year}
          onChange={(e) => setForm((f) => ({ ...f, year: e.target.value }))}
          className={`${inputCls} w-24`}
        />
        <button
          onClick={generate}
          disabled={!form.user_id}
          className="rounded-button bg-action px-3 py-1.5 text-sm font-medium text-action-ink disabled:opacity-40"
        >
          Generar factura
        </button>
      </div>
      {error && <p className="text-sm text-danger">{error}</p>}
      {!withTerms.length && (
        <p className="text-xs opacity-50">
          Define antes las condiciones laborales de algún miembro.
        </p>
      )}

      <div className="grid gap-1.5 text-sm">
        {invoices.map((inv) => {
          const gross = Number(inv.base) + Number(inv.commission);
          const net = gross * (1 - Number(inv.irpf_pct) / 100);
          return (
            <div
              key={inv.id}
              className="flex flex-wrap items-center gap-2 rounded-lg border border-border px-3 py-2"
            >
              <span className="flex-1">
                <span className="font-medium">{memberName(inv.user_id)}</span>
                <span className="opacity-60">
                  {" "}
                  · {MONTHS[inv.month - 1]} {inv.year}
                </span>
                <span className="block text-xs opacity-50">
                  {eur.format(Number(inv.base))} fijo +{" "}
                  {eur.format(Number(inv.commission))} comisión (ventas{" "}
                  {eur.format(Number(inv.sales_total))}) − IRPF{" "}
                  {Number(inv.irpf_pct)} %
                </span>
              </span>
              <span className="font-medium tabular-nums">{eur.format(net)}</span>
              <a
                href={`/facturas/equipo/${inv.id}`}
                target="_blank"
                className="text-xs opacity-60 hover:opacity-100"
              >
                Ver ↗
              </a>
              {inv.status === "pagada" ? (
                <span className="rounded-full bg-success-wash border border-success/30 px-2 py-0.5 text-xs text-success-ink">
                  pagada
                </span>
              ) : (
                <button
                  onClick={() => markPaid(inv.id)}
                  className="rounded-button bg-action px-2.5 py-1 text-xs font-medium text-action-ink"
                >
                  Marcar pagada
                </button>
              )}
            </div>
          );
        })}
        {!invoices.length && (
          <p className="text-sm opacity-60">Sin facturas del equipo.</p>
        )}
      </div>
    </section>
  );
}

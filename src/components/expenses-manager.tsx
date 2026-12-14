"use client";

import { createClient } from "@/lib/supabase/client";
import { localToday } from "@/lib/dates";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { Expense } from "@/lib/types";
import { FileText, Sparkles, X } from "lucide-react";

const inputCls =
  "rounded-lg border border-border bg-background px-2 py-1.5 text-sm outline-none";

const eur = new Intl.NumberFormat("es-ES", { style: "currency", currency: "EUR" });

const CATEGORIES = ["ads", "software", "equipo", "gestoría", "material", "general"];

export function ExpensesManager({ expenses }: { expenses: Expense[] }) {
  const router = useRouter();
  const [form, setForm] = useState({
    date: localToday(),
    category: "ads",
    concept: "",
    amount: "",
  });
  const [error, setError] = useState<string | null>(null);
  const [showInvoice, setShowInvoice] = useState(false);
  const [invoiceText, setInvoiceText] = useState("");
  const [invoiceImage, setInvoiceImage] = useState<string | null>(null);
  const [extracting, setExtracting] = useState(false);

  // EXT-01: factura (foto o texto) -> la IA extrae los datos y rellena el alta
  async function extractInvoice() {
    setError(null);
    setExtracting(true);
    const res = await fetch("/api/ia", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        kind: "factura",
        text: invoiceText,
        image: invoiceImage,
      }),
    });
    setExtracting(false);
    if (!res.ok) {
      setError("No se pudieron extraer los datos de la factura.");
      return;
    }
    const { expense } = await res.json();
    setForm({
      date: expense.date ?? form.date,
      category: CATEGORIES.includes(expense.category) ? expense.category : "general",
      concept: expense.concept ?? "",
      amount: String(expense.amount ?? ""),
    });
    setShowInvoice(false);
    setInvoiceText("");
    setInvoiceImage(null);
  }

  async function add(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const { error } = await createClient()
      .from("expenses")
      .insert({ ...form, amount: Number(form.amount) });
    if (error) {
      setError("No se pudo guardar.");
      return;
    }
    setForm((f) => ({ ...f, concept: "", amount: "" }));
    router.refresh();
  }

  async function remove(id: number) {
    await createClient().from("expenses").delete().eq("id", id);
    router.refresh();
  }

  return (
    <section className="space-y-3 rounded-xl border border-border p-4">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-medium opacity-60">Gastos</h2>
        <button
          onClick={() => setShowInvoice((v) => !v)}
          className="rounded-button border border-border px-2.5 py-1 text-xs"
        >
          <FileText className="inline h-4 w-4 shrink-0 align-[-3px]" aria-hidden="true" /> Desde una factura (IA)
        </button>
      </div>

      {showInvoice && (
        <div className="space-y-2 rounded-lg border border-dashed border-border p-3">
          <input
            type="file"
            accept="image/*"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (!f) return setInvoiceImage(null);
              const r = new FileReader();
              r.onload = () => setInvoiceImage(r.result as string);
              r.readAsDataURL(f);
            }}
            className="w-full text-xs"
          />
          <textarea
            placeholder="…o pega aquí el texto de la factura/ticket"
            rows={3}
            value={invoiceText}
            onChange={(e) => setInvoiceText(e.target.value)}
            className="w-full rounded-lg border border-border bg-transparent px-3 py-2 text-sm outline-none"
          />
          <button
            onClick={extractInvoice}
            disabled={extracting || (!invoiceText.trim() && !invoiceImage)}
            className="rounded-button bg-action px-3 py-1.5 text-sm font-medium text-action-ink disabled:opacity-40"
          >
            {extracting ? "Extrayendo…" : <><Sparkles className="inline h-4 w-4 shrink-0 align-[-3px]" aria-hidden="true" /> Extraer datos</>}
          </button>
        </div>
      )}

      <form onSubmit={add} className="flex flex-wrap items-center gap-2">
        <input
          type="date"
          value={form.date}
          onChange={(e) => setForm((f) => ({ ...f, date: e.target.value }))}
          className={inputCls}
        />
        <select
          value={form.category}
          onChange={(e) => setForm((f) => ({ ...f, category: e.target.value }))}
          className={inputCls}
        >
          {CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
        <input
          required
          placeholder="Concepto"
          value={form.concept}
          onChange={(e) => setForm((f) => ({ ...f, concept: e.target.value }))}
          className={`${inputCls} flex-1 min-w-40`}
        />
        <input
          type="number"
          step="0.01"
          min="0"
          required
          placeholder="€"
          value={form.amount}
          onChange={(e) => setForm((f) => ({ ...f, amount: e.target.value }))}
          className={`${inputCls} w-28`}
        />
        <button
          type="submit"
          className="rounded-button bg-action px-3 py-1.5 text-sm font-medium text-action-ink"
        >
          Añadir
        </button>
      </form>
      {error && <p className="text-sm text-danger">{error}</p>}

      <div className="grid gap-1.5 text-sm">
        {expenses.map((x) => (
          <div
            key={x.id}
            className="flex flex-wrap items-center gap-2 rounded-lg border border-border px-3 py-2"
          >
            <span className="text-xs opacity-60">
              {new Date(x.date).toLocaleDateString("es-ES")}
            </span>
            <span className="rounded-full bg-surface px-2 py-0.5 text-xs">
              {x.category}
            </span>
            <span className="flex-1">{x.concept}</span>
            <span className="font-medium tabular-nums">
              {eur.format(Number(x.amount))}
            </span>
            <button
              onClick={() => remove(x.id)}
              className="text-xs opacity-40 hover:opacity-100"
            >
              <X className="inline h-4 w-4 shrink-0 align-[-3px]" aria-hidden="true" />
            </button>
          </div>
        ))}
        {!expenses.length && (
          <p className="text-sm opacity-60">Sin gastos registrados.</p>
        )}
      </div>
    </section>
  );
}

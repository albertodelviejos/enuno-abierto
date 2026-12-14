"use client";

import { createClient } from "@/lib/supabase/client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { Plan } from "@/lib/types";
import { planLabel } from "@/lib/crm";

const inputCls =
  "w-full rounded-lg border border-border bg-transparent px-3 py-2 text-sm outline-none";

export default function NuevoClientePage() {
  const router = useRouter();
  const [fields, setFields] = useState({
    full_name: "",
    email: "",
    phone: "",
  });
  const [planId, setPlanId] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [plans, setPlans] = useState<Plan[]>([]);

  useEffect(() => {
    createClient()
      .from("plans")
      .select("*")
      .order("name")
      .then(({ data }) => setPlans(data ?? []));
  }, []);

  function set(k: keyof typeof fields) {
    return (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
      setFields((f) => ({ ...f, [k]: e.target.value }));
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const supabase = createClient();
    const plan = plans.find((p) => p.id === planId);
    const { data, error } = await supabase
      .from("clients")
      .insert({ ...fields, plan_id: plan?.id ?? null, program: plan?.name ?? "" })
      .select("id")
      .single();
    if (error) {
      setError(error.message);
      return;
    }
    router.push(`/clientes/${data.id}`);
  }

  return (
    <div className="max-w-md space-y-4">
      <h1 className="text-xl font-semibold">Añadir cliente</h1>
      <p className="text-sm opacity-60">
        Para clientes que ya estaban contigo (migración) o ventas fuera del
        flujo normal. No genera métricas de venta.
      </p>
      <form onSubmit={submit} className="space-y-3">
        <label className="block space-y-1 text-sm">
          <span className="text-xs opacity-60">Nombre y apellidos</span>
          <input
            required
            value={fields.full_name}
            onChange={set("full_name")}
            className={inputCls}
          />
        </label>
        <label className="block space-y-1 text-sm">
          <span className="text-xs opacity-60">Email</span>
          <input
            type="email"
            value={fields.email}
            onChange={set("email")}
            className={inputCls}
          />
        </label>
        <label className="block space-y-1 text-sm">
          <span className="text-xs opacity-60">Teléfono (WhatsApp)</span>
          <input value={fields.phone} onChange={set("phone")} className={inputCls} />
        </label>
        <label className="block space-y-1 text-sm">
          <span className="text-xs opacity-60">Programa contratado</span>
          <select
            value={planId}
            onChange={(e) => setPlanId(e.target.value)}
            className={`${inputCls} bg-background`}
          >
            <option value="">Sin programa</option>
            {plans.map((p) => (
              <option key={p.id} value={p.id}>
                {planLabel(p)}
              </option>
            ))}
          </select>
        </label>
        {error && <p className="text-sm text-danger">{error}</p>}
        <button
          type="submit"
          className="rounded-button bg-action px-4 py-2 text-sm font-medium text-action-ink"
        >
          Crear cliente
        </button>
      </form>
    </div>
  );
}

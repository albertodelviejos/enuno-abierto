"use client";

import { createClient } from "@/lib/supabase/client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { MemberTerms, Profile } from "@/lib/types";

const inputCls =
  "rounded-lg border border-border bg-background px-2 py-1.5 text-sm outline-none";

// FIN-02: fijo + % comisión + IRPF + datos fiscales por miembro
export function TeamTermsManager({
  team,
  terms,
}: {
  team: Profile[];
  terms: MemberTerms[];
}) {
  const router = useRouter();
  const [open, setOpen] = useState<string | null>(null);
  const [form, setForm] = useState<Partial<MemberTerms>>({});
  const [error, setError] = useState<string | null>(null);

  function edit(userId: string) {
    const t = terms.find((t) => t.user_id === userId);
    setForm(
      t ?? {
        base_salary: 0,
        commission_pct: 0,
        irpf_pct: 15,
        tax_name: "",
        tax_id: "",
        tax_address: "",
      }
    );
    setOpen(userId);
  }

  async function save(userId: string) {
    setError(null);
    const { error } = await createClient()
      .from("member_terms")
      .upsert({ ...form, user_id: userId });
    if (error) {
      setError("No se pudo guardar.");
      return;
    }
    setOpen(null);
    router.refresh();
  }

  return (
    <section className="space-y-3 rounded-xl border border-border p-4">
      <h2 className="text-sm font-medium opacity-60">
        Condiciones laborales del equipo
      </h2>
      <div className="grid gap-1.5 text-sm">
        {team.map((p) => {
          const t = terms.find((t) => t.user_id === p.id);
          return (
            <div
              key={p.id}
              className="rounded-lg border border-border px-3 py-2"
            >
              <div className="flex flex-wrap items-center gap-2">
                <span className="flex-1">
                  <span className="font-medium">{p.full_name || "Sin nombre"}</span>
                  <span className="ml-1 text-xs capitalize opacity-50">
                    {p.role}
                  </span>
                </span>
                {t ? (
                  <span className="text-xs opacity-70">
                    {Number(t.base_salary)} € fijo · {Number(t.commission_pct)} %
                    comisión · IRPF {Number(t.irpf_pct)} %
                  </span>
                ) : (
                  <span className="text-xs opacity-40">Sin condiciones</span>
                )}
                <button
                  onClick={() => (open === p.id ? setOpen(null) : edit(p.id))}
                  className="text-xs opacity-60 hover:opacity-100"
                >
                  {open === p.id ? "Cerrar" : "Editar"}
                </button>
              </div>

              {open === p.id && (
                <div className="mt-2 flex flex-wrap items-center gap-2 border-t border-border  pt-2">
                  <label className="text-xs opacity-60">Fijo €</label>
                  <input
                    type="number"
                    step="0.01"
                    value={form.base_salary ?? 0}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, base_salary: Number(e.target.value) }))
                    }
                    className={`${inputCls} w-24`}
                  />
                  <label className="text-xs opacity-60">Comisión %</label>
                  <input
                    type="number"
                    step="0.1"
                    value={form.commission_pct ?? 0}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, commission_pct: Number(e.target.value) }))
                    }
                    className={`${inputCls} w-20`}
                  />
                  <label className="text-xs opacity-60">IRPF %</label>
                  <input
                    type="number"
                    step="0.1"
                    value={form.irpf_pct ?? 15}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, irpf_pct: Number(e.target.value) }))
                    }
                    className={`${inputCls} w-20`}
                  />
                  <input
                    placeholder="Nombre fiscal"
                    value={form.tax_name ?? ""}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, tax_name: e.target.value }))
                    }
                    className={`${inputCls} flex-1 min-w-36`}
                  />
                  <input
                    placeholder="NIF"
                    value={form.tax_id ?? ""}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, tax_id: e.target.value }))
                    }
                    className={`${inputCls} w-32`}
                  />
                  <input
                    placeholder="Dirección fiscal"
                    value={form.tax_address ?? ""}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, tax_address: e.target.value }))
                    }
                    className={`${inputCls} flex-1 min-w-40`}
                  />
                  <button
                    onClick={() => save(p.id)}
                    className="rounded-button bg-action px-3 py-1.5 text-sm font-medium text-action-ink"
                  >
                    Guardar
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>
      {error && <p className="text-sm text-danger">{error}</p>}
    </section>
  );
}

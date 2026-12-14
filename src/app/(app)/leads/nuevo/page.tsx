"use client";

import { createClient } from "@/lib/supabase/client";
import { useRouter } from "next/navigation";
import { useState } from "react";

const inputCls =
  "w-full rounded-lg border border-border bg-transparent px-3 py-2 text-sm outline-none";

export default function NuevoLeadPage() {
  const router = useRouter();
  const [fields, setFields] = useState({
    full_name: "",
    email: "",
    phone: "",
    instagram: "",
    objetivo: "",
  });
  const [error, setError] = useState<string | null>(null);

  function set(k: keyof typeof fields) {
    return (
      e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>
    ) => setFields((f) => ({ ...f, [k]: e.target.value }));
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const supabase = createClient();
    const { data, error } = await supabase
      .from("leads")
      .insert({
        full_name: fields.full_name,
        email: fields.email,
        phone: fields.phone,
        instagram: fields.instagram,
        form: { objetivo: fields.objetivo },
        source: "manual",
      })
      .select("id")
      .single();
    if (error) {
      setError(error.message);
      return;
    }
    // EXT-03: lead sin cita -> que lo trabaje el setter IA (si está configurado)
    fetch("/api/setter", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ lead_id: data.id, event: "lead.new" }),
    }).catch(() => {});
    router.push(`/leads/${data.id}`);
  }

  return (
    <div className="max-w-md space-y-4">
      <h1 className="text-xl font-semibold">Añadir lead manual</h1>
      <p className="text-sm opacity-60">
        Para referidos, repescas o gente que no ha podido agendar desde la
        landing.
      </p>
      <form onSubmit={submit} className="space-y-3">
        <input
          required
          placeholder="Nombre y apellidos"
          value={fields.full_name}
          onChange={set("full_name")}
          className={inputCls}
        />
        <input
          type="email"
          placeholder="Email"
          value={fields.email}
          onChange={set("email")}
          className={inputCls}
        />
        <input
          required
          placeholder="Teléfono (WhatsApp)"
          value={fields.phone}
          onChange={set("phone")}
          className={inputCls}
        />
        <input
          placeholder="Instagram"
          value={fields.instagram}
          onChange={set("instagram")}
          className={inputCls}
        />
        <textarea
          placeholder="Su objetivo / notas"
          value={fields.objetivo}
          onChange={set("objetivo")}
          rows={3}
          className={inputCls}
        />
        {error && <p className="text-sm text-danger">{error}</p>}
        <button
          type="submit"
          className="rounded-button bg-action px-4 py-2 text-sm font-medium text-action-ink"
        >
          Crear lead
        </button>
      </form>
    </div>
  );
}

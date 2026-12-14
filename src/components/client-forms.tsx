"use client";

import { createClient } from "@/lib/supabase/client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { AppForm, FormSubmission } from "@/lib/types";
import { FormFields } from "@/components/form-fields";
import { ClipboardList } from "lucide-react";

export function ClientForms({
  clientId,
  forms,
  submissions,
}: {
  clientId: string;
  forms: AppForm[];
  submissions: FormSubmission[];
}) {
  const router = useRouter();
  const [open, setOpen] = useState<string | null>(null);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<string | null>(null);

  const lastSent = (formId: string) =>
    submissions.find((s) => s.form_id === formId)?.created_at ?? null;

  async function submit(e: React.FormEvent, form: AppForm) {
    e.preventDefault();
    setError(null);
    const { error } = await createClient().from("form_submissions").insert({
      form_id: form.id,
      client_id: clientId,
      answers,
    });
    if (error) {
      setError("No se pudo enviar. Inténtalo de nuevo.");
      return;
    }
    setSent(form.id);
    setOpen(null);
    setAnswers({});
    router.refresh();
  }

  return (
    <section className="space-y-2">
      <h2 className="text-sm font-medium opacity-60">Formularios</h2>
      {forms.map((f) => (
        <div
          key={f.id}
          className="rounded-xl border border-border p-3"
        >
          <button
            onClick={() => {
              setOpen(open === f.id ? null : f.id);
              setAnswers({});
              setError(null);
            }}
            className="flex w-full items-center gap-2 text-left text-sm"
          >
            <span className="flex-1">
              <span className="font-medium"><ClipboardList className="inline h-3.5 w-3.5 shrink-0 align-[-2px]" aria-hidden="true" /> {f.name}</span>
              {lastSent(f.id) && (
                <span className="block text-xs opacity-50">
                  Último envío:{" "}
                  {new Date(lastSent(f.id)!).toLocaleDateString("es-ES")}
                </span>
              )}
            </span>
            <span>{open === f.id ? "▾" : "▸"}</span>
          </button>

          {sent === f.id && open !== f.id && (
            <p className="mt-1 text-sm text-success">Enviado ✓</p>
          )}

          {open === f.id && (
            <form
              onSubmit={(e) => submit(e, f)}
              className="mt-3 space-y-3 border-t border-border  pt-3"
            >
              <FormFields
                fields={f.fields}
                answers={answers}
                onChange={(key, value) =>
                  setAnswers((a) => ({ ...a, [key]: value }))
                }
              />
              {error && <p className="text-sm text-danger">{error}</p>}
              <button
                type="submit"
                className="w-full rounded-button bg-action py-2 text-sm font-medium text-action-ink"
              >
                Enviar
              </button>
            </form>
          )}
        </div>
      ))}
    </section>
  );
}

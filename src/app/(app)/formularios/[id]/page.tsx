import { createClient } from "@/lib/supabase/server";
import { notFound } from "next/navigation";
import type { AppForm } from "@/lib/types";
import { FormEditor } from "@/components/form-editor";
import Link from "next/link";

export default async function EditarFormularioPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const supabase = await createClient();
  const [{ data: form }, { data: landing }] = await Promise.all([
    supabase.from("forms").select("*").eq("id", id).maybeSingle(),
    supabase.from("landing_config").select("data").maybeSingle(),
  ]);
  if (!form) notFound();
  const brand =
    ((landing?.data as Record<string, unknown>)?.brand as {
      name?: string;
      logo?: string;
    }) ?? {};

  return (
    <div className="max-w-5xl space-y-4">
      <Link href="/formularios" className="text-sm opacity-60 hover:opacity-100">
        ← Formularios
      </Link>
      <h1 className="text-xl font-semibold">{(form as AppForm).name}</h1>
      <FormEditor form={form as AppForm} brand={brand} />
    </div>
  );
}

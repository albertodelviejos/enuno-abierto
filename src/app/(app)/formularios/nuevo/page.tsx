import { createClient } from "@/lib/supabase/server";
import { FormEditor } from "@/components/form-editor";
import Link from "next/link";

export default async function NuevoFormularioPage() {
  const supabase = await createClient();
  const { data: landing } = await supabase
    .from("landing_config")
    .select("data")
    .maybeSingle();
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
      <h1 className="text-xl font-semibold">Nuevo formulario</h1>
      <FormEditor brand={brand} />
    </div>
  );
}

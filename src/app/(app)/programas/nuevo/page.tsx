import { createClient } from "@/lib/supabase/server";
import { requireStaff } from "@/lib/auth";
import { ProgramWizard } from "@/components/program-wizard";
import Link from "next/link";

export default async function NuevoProgramaPage() {
  // crea filas de plans y plan_checkpoints, que solo escribe el admin (RLS); el enlace
  // a esta página solo se le pinta a él (canEdit en /programas)
  await requireStaff(["admin"]);
  const supabase = await createClient();
  const { data: forms } = await supabase
    .from("forms")
    .select("id, name")
    .eq("active", true)
    .order("name");

  return (
    <div className="max-w-3xl space-y-4">
      <Link href="/programas" className="text-sm opacity-60 hover:opacity-100">
        ← Programas
      </Link>
      <h1 className="text-xl font-semibold">Nuevo programa</h1>
      <ProgramWizard forms={forms ?? []} />
    </div>
  );
}

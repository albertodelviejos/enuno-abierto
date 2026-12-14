import { requireStaff } from "@/lib/auth";

// La página es un componente de cliente: la guarda por rol va aquí. Crear leads es de
// admin y comercial (RLS de leads); al coach el insert le fallaría.
export default async function NuevoLeadLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  await requireStaff(["admin", "comercial"]);
  return children;
}

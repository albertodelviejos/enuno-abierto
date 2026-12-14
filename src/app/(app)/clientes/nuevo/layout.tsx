import { requireStaff } from "@/lib/auth";

// La página es un componente de cliente: la guarda por rol va aquí. Dar de alta
// clientes es de admin y comercial (RLS de clients): /clientes solo le pinta el botón a
// ellos, y al coach el insert le fallaría.
export default async function NuevoClienteLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  await requireStaff(["admin", "comercial"]);
  return children;
}

import { adminClient } from "@/lib/supabase/admin";
import { requireStaffApi } from "@/lib/auth";
import { isSupportEmail } from "@/lib/support";
import { isUuid, readJsonObject } from "@/lib/validate";
import { NextResponse, type NextRequest } from "next/server";

// EQP-03: el admin entra al panel de otro miembro de SU equipo (queda auditado).
// Para volver: cerrar sesión y entrar de nuevo con su cuenta.
//
// Lo que se entrega es una sesión completa de esa persona, no una vista limitada a este
// negocio. Por eso solo se puede suplantar a quien pertenece ÚNICAMENTE a este negocio:
// con la sesión de alguien que además es cliente de otro (o del usuario de soporte, que
// pasa por todos) se podría cambiar de negocio con set_active_account.
export async function POST(request: NextRequest) {
  const user_id = (await readJsonObject(request))?.user_id;
  if (!isUuid(user_id)) {
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }

  const auth = await requireStaffApi(["admin"]);
  if (!auth.ok) return auth.response;
  const { user, accountId } = auth;
  if (user_id === user.id) {
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }

  const admin = adminClient();

  // Staff de este negocio…
  const { data: target, error: targetError } = await admin
    .from("profiles")
    .select("id")
    .eq("id", user_id)
    .eq("account_id", accountId)
    .maybeSingle();
  if (targetError) return NextResponse.json({ error: "db" }, { status: 500 });
  if (!target) return NextResponse.json({ error: "not_found" }, { status: 404 });

  // …y de ningún otro sitio
  const { count: clientRows, error: clientError } = await admin
    .from("clients")
    .select("id", { count: "exact", head: true })
    .eq("user_id", user_id);
  if (clientError) return NextResponse.json({ error: "db" }, { status: 500 });
  if (clientRows) {
    return NextResponse.json({ error: "multi_account" }, { status: 409 });
  }

  const { data: authUser, error: authError } = await admin.auth.admin.getUserById(user_id);
  // un fallo de Auth no es «no existe»
  if (authError && authError.status !== 404) {
    return NextResponse.json({ error: "db" }, { status: 500 });
  }
  const email = authUser?.user?.email;
  if (!email) return NextResponse.json({ error: "not_found" }, { status: 404 });
  if (isSupportEmail(email)) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }

  // Sin rastro no hay acceso: la auditoría va antes del enlace y su error cuenta.
  const { error: auditError } = await admin.from("impersonations").insert({
    account_id: accountId,
    admin_id: user.id,
    target_id: user_id,
  });
  if (auditError) return NextResponse.json({ error: "audit" }, { status: 500 });

  const { data, error } = await admin.auth.admin.generateLink({
    type: "magiclink",
    email,
  });
  if (error || !data?.properties?.hashed_token) {
    return NextResponse.json({ error: "link" }, { status: 500 });
  }

  return NextResponse.json({ token_hash: data.properties.hashed_token });
}

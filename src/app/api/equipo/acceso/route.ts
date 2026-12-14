import { adminClient } from "@/lib/supabase/admin";
import { accessLink, sendAccessEmail } from "@/lib/equipo";
import { accountOrigin } from "@/lib/account-url";
import { accountHostById } from "@/lib/account-url-server";
import { createClient } from "@/lib/supabase/server";
import { isUuid, readJsonObject } from "@/lib/validate";
import { NextResponse, type NextRequest } from "next/server";

// EQP-04: reenviar el enlace de acceso a un miembro del equipo. Los enlaces
// mágicos caducan, así que el admin necesita poder repetirlo sin que el otro
// pase por el "recuperar contraseña" de Supabase (limitado por tiempo).
export async function POST(request: NextRequest) {
  const body = await readJsonObject(request);
  const userId = body?.user_id;
  if (!isUuid(userId)) {
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "auth" }, { status: 401 });

  const admin = adminClient();
  const { data: actor, error: actorError } = await admin
    .from("profiles")
    .select("role, account_id")
    .eq("id", user.id)
    .maybeSingle();
  if (actorError) return NextResponse.json({ error: "db" }, { status: 500 });
  if (actor?.role !== "admin") {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }

  // el objetivo tiene que ser de la misma cuenta (service role salta la RLS)
  const { data: member, error: memberError } = await admin
    .from("profiles")
    .select("full_name, account_id")
    .eq("id", userId)
    .maybeSingle();
  if (memberError) return NextResponse.json({ error: "db" }, { status: 500 });
  if (!member || (member.account_id ?? null) !== (actor.account_id ?? null)) {
    return NextResponse.json({ error: "not_found" }, { status: 404 });
  }

  const { data: authUser, error: authError } = await admin.auth.admin.getUserById(userId);
  // un fallo de Auth no es «no existe»
  if (authError && authError.status !== 404) {
    return NextResponse.json({ error: "db" }, { status: 500 });
  }
  const email = authUser?.user?.email;
  if (!email) return NextResponse.json({ error: "not_found" }, { status: 404 });

  // el acceso se abre en el host del negocio (sus cookies, su marca), no en el
  // host desde el que el admin haya hecho la petición
  const origin = accountOrigin(await accountHostById(actor.account_id));
  const link = await accessLink(origin, email);
  if (!link) return NextResponse.json({ error: "link" }, { status: 502 });

  const ok = await sendAccessEmail(email, member.full_name ?? "", link);
  return NextResponse.json({ email_enviado: ok, email });
}

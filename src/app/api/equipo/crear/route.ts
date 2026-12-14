import { adminClient } from "@/lib/supabase/admin";
import { accessLink, sendAccessEmail } from "@/lib/equipo";
import { accountOrigin } from "@/lib/account-url";
import { accountHostById } from "@/lib/account-url-server";
import { createClient } from "@/lib/supabase/server";
import type { AppRole } from "@/lib/types";
import { isOneOf, isOptionalText, readJsonObject } from "@/lib/validate";
import { NextResponse, type NextRequest } from "next/server";

// EQP-04: el admin da de alta a un miembro del equipo sin que este tenga que
// registrarse por su cuenta. El auto-registro desde /login no vale en el pool:
// crea un perfil huérfano (sin account_id) que la RLS le oculta a él mismo.
// Aquí el usuario se crea ya confirmado y con su account, y el enlace de acceso
// se manda por Resend (ver lib/equipo).

const ROLES: AppRole[] = ["admin", "comercial", "coach"];

export async function POST(request: NextRequest) {
  const body = await readJsonObject(request);
  const rawRole = body?.role ?? "coach";
  if (
    !body ||
    !isOptionalText(body.full_name, 200) ||
    !isOptionalText(body.email, 320) ||
    !isOneOf(ROLES, rawRole)
  ) {
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }
  const fullName = (body.full_name ?? "").trim();
  const email = (body.email ?? "").trim().toLowerCase();
  const role = rawRole;
  if (!fullName || !email.includes("@")) {
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "auth" }, { status: 401 });

  // el account y el rol del actor se leen con service role: si su propio perfil
  // quedara sin account, la RLS restrictive se lo ocultaría a él mismo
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
  const accountId = actor.account_id ?? null;

  // un email que ya es de un cliente no puede ser staff: el trigger
  // handle_new_user lo enlazaría a su ficha de cliente y no crearía perfil.
  // Los archivados no cuentan — handle_new_user ya los ignora, así que un
  // ex-cliente sí se puede contratar.
  // La búsqueda cubre TODOS los negocios (el trigger también), así que:
  //   · comparación exacta: con ilike sin escapar, "a%@%" casaba con cualquier
  //     email que empezara por "a" y servía para sacarlos todos por prefijos;
  //   · solo se dice "es cliente" si lo es de ESTE negocio. Si es de otro, el
  //     error es el mismo que para un email ya registrado: no revela nada.
  // Si esta comprobación falla no se sabe si el email es de un cliente: se para aquí
  // en vez de crear un staff que el trigger enlazaría a una ficha.
  const { data: clients, error: clientsError } = await admin
    .from("clients")
    .select("id, account_id")
    .ilike("email", email.replace(/[\\%_]/g, (c) => `\\${c}`))
    .is("archived_at", null)
    .limit(5);
  if (clientsError) return NextResponse.json({ error: "db" }, { status: 500 });
  if (clients?.length) {
    const ours = clients.some((c) => c.account_id === accountId);
    return NextResponse.json(
      { error: ours ? "es_cliente" : "no_disponible" },
      { status: 409 }
    );
  }

  // la invitación es lo que hace que handle_new_user estampe account y rol
  // correctos al crear el usuario (y deja rastro de quién entró y a qué cuenta)
  let inviteId: string | null = null;
  if (accountId) {
    const { data: invite, error: inviteError } = await admin
      .from("account_invites")
      .insert({ account_id: accountId, email, role })
      .select("id")
      .single();
    // sin invitación el usuario nacería sin negocio ni rol: mejor no crearlo
    if (inviteError) return NextResponse.json({ error: "db" }, { status: 500 });
    inviteId = invite.id;
  }

  const { data: created, error: createError } =
    await admin.auth.admin.createUser({
      email,
      email_confirm: true,
      user_metadata: { full_name: fullName },
    });
  if (createError || !created?.user) {
    // sin usuario, la invitación quedaría colgada esperando a nadie
    if (inviteId) {
      const { error } = await admin.from("account_invites").delete().eq("id", inviteId);
      if (error) console.error("equipo/crear: invitación sin borrar", error.message);
    }
    const yaExiste = /already|registered|exists/i.test(
      createError?.message ?? ""
    );
    // mismo código que un cliente de otro negocio: el admin no debe poder saber
    // si un email existe en la plataforma
    return yaExiste
      ? NextResponse.json({ error: "no_disponible" }, { status: 409 })
      : NextResponse.json({ error: "create" }, { status: 500 });
  }

  // red de seguridad: el perfil ya lo creó el trigger, pero así el rol y el
  // account quedan garantizados aunque la invitación no se llegara a aplicar.
  // Si falla, el usuario existe pero quizá sin su rol: se dice, no se da por hecho.
  const { error: profileError } = await admin
    .from("profiles")
    .update({
      full_name: fullName,
      role,
      ...(accountId ? { account_id: accountId } : {}),
    })
    .eq("id", created.user.id);
  if (profileError) {
    console.error("equipo/crear: perfil", profileError.message);
    return NextResponse.json({ error: "db" }, { status: 500 });
  }

  // el acceso se abre en el host del negocio (sus cookies, su marca), no en el
  // host desde el que el admin haya hecho la petición
  const origin = accountOrigin(await accountHostById(accountId));
  const link = await accessLink(origin, email);
  if (link) await sendAccessEmail(email, fullName, link);

  return NextResponse.json({
    id: created.user.id,
    full_name: fullName,
    role,
    email_enviado: Boolean(link),
  });
}

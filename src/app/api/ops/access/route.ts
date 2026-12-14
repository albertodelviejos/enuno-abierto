import { createClient } from "@/lib/supabase/server";
import { NextResponse, type NextRequest } from "next/server";
import { supportEmailFor } from "@/lib/support";
import { isText, readJsonObject } from "@/lib/validate";

// Acceso de soporte a una instancia desde /ops: garantiza el usuario
// "Soporte EnUno" (admin) en esa instancia y devuelve un magic link de un
// solo uso hacia su /auth/confirm. Mismo guard que el panel.
//
// Un usuario de soporte POR NEGOCIO (lib/support.ts). Antes era uno solo y se le
// re-sellaba el account_id en cada acceso: una sesión suya abierta en un negocio
// (por ejemplo, suplantándolo desde Equipo) pasaba a otro al refrescar el token.

type Instance = {
  name: string;
  appUrl: string;
  supabaseUrl: string;
  serviceKey: string;
  ref: string;
  // entornos del pool multi-tenant: cuenta en la que entra el soporte
  accountId?: string;
};

export async function POST(request: NextRequest) {
  const raw = process.env.OPS_INSTANCES;
  const opsEmail = process.env.OPS_ADMIN_EMAIL;
  if (!raw || !opsEmail) {
    return NextResponse.json({ error: "not_configured" }, { status: 404 });
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user || user.email !== opsEmail) {
    return NextResponse.json({ error: "auth" }, { status: 403 });
  }
  const { data: me, error: meError } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .maybeSingle();
  if (meError) return NextResponse.json({ error: "db" }, { status: 500 });
  if (me?.role !== "admin") {
    return NextResponse.json({ error: "auth" }, { status: 403 });
  }

  const ref = (await readJsonObject(request))?.ref;
  if (!isText(ref, 64, 1)) {
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }
  const instances = JSON.parse(raw) as Instance[];
  const inst = instances.find((i) => i.ref === ref);
  if (!inst) return NextResponse.json({ error: "unknown_instance" }, { status: 404 });

  const supportEmail = supportEmailFor(inst.accountId);
  const headers = {
    apikey: inst.serviceKey,
    Authorization: `Bearer ${inst.serviceKey}`,
    "Content-Type": "application/json",
  };

  // 1) asegurar que el usuario de soporte existe (idempotente)
  await fetch(`${inst.supabaseUrl}/auth/v1/admin/users`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      email: supportEmail,
      email_confirm: true,
      user_metadata: { full_name: "Soporte EnUno" },
    }),
  }).catch(() => null);

  // 2) magic link de un solo uso (devuelve el user aunque ya existiera)
  const linkRes = await fetch(
    `${inst.supabaseUrl}/auth/v1/admin/generate_link`,
    {
      method: "POST",
      headers,
      body: JSON.stringify({ type: "magiclink", email: supportEmail }),
    }
  );
  if (!linkRes.ok) {
    return NextResponse.json({ error: "link" }, { status: 502 });
  }
  // GoTrue devuelve el usuario aplanado en la raíz (id, email, …) junto al
  // hashed_token; el shape { user, properties } es solo del cliente JS.
  const link = (await linkRes.json()) as {
    id?: string;
    user?: { id: string };
    hashed_token?: string;
    properties?: { hashed_token?: string };
  };
  const tokenHash = link.hashed_token ?? link.properties?.hashed_token;
  const userId = link.user?.id ?? link.id;
  if (!tokenHash || !userId) {
    return NextResponse.json({ error: "link" }, { status: 502 });
  }

  // 3) el soporte entra como admin de la instancia (visible en su Equipo);
  // en el pool además se estampa en la cuenta del entorno (RLS por account_id).
  // Sin eso el enlace abriría una sesión sin rol: se dice en vez de devolverlo.
  const profileRes = await fetch(`${inst.supabaseUrl}/rest/v1/profiles?id=eq.${userId}`, {
    method: "PATCH",
    headers: { ...headers, Prefer: "return=minimal" },
    body: JSON.stringify({
      role: "admin",
      full_name: "Soporte EnUno",
      ...(inst.accountId ? { account_id: inst.accountId } : {}),
    }),
  }).catch(() => null);
  if (!profileRes?.ok) {
    return NextResponse.json({ error: "profile" }, { status: 502 });
  }

  // 4) registrar el acceso en la auditoría de la instancia (queda su rastro). Con la
  // service key no hay sesión que selle el negocio: va explícito, o el insert fallaba
  // por account_id NULL y el rastro no quedaba nunca. Sin rastro no hay acceso, como
  // en la suplantación de Equipo.
  const auditRes = await fetch(`${inst.supabaseUrl}/rest/v1/impersonations`, {
    method: "POST",
    headers: { ...headers, Prefer: "return=minimal" },
    body: JSON.stringify({
      admin_id: userId,
      target_id: userId,
      ...(inst.accountId ? { account_id: inst.accountId } : {}),
    }),
  }).catch(() => null);
  if (!auditRes?.ok) {
    return NextResponse.json({ error: "audit" }, { status: 502 });
  }

  return NextResponse.json({
    url: `${inst.appUrl}/auth/confirm?token_hash=${encodeURIComponent(tokenHash)}&type=magiclink&next=/panel`,
  });
}

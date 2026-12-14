import "server-only";
import { cache } from "react";
import { notFound, redirect } from "next/navigation";
import { NextResponse } from "next/server";
import type { User } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { must } from "@/lib/supabase/must";
import type { SessionClient } from "@/lib/supabase/app-database";
import type { AppRole, Profile } from "@/lib/types";

// Quién hace la petición, una sola vez por render.
//
// `cache()` de React comparte el resultado entre el layout y la página (y cualquier
// componente de servidor) de la MISMA petición: antes el proxy, el layout del panel y
// la página preguntaban cada uno a Auth (A13). Ojo: cache() solo deduplica dentro de un
// render; en route handlers y server actions cada llamada vuelve a preguntar.
//
// Aquí se usa getUser() y no getClaims(): es la comprobación de verdad (pregunta a Auth,
// así que ve una sesión cerrada o un usuario borrado aunque el JWT no haya caducado). El
// proxy, que corre en cada petición, se queda con getClaims().

export const getSessionUser = cache(async (): Promise<User | null> => {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return user;
});

export type Me = {
  user: User;
  // Perfil de staff en el negocio ACTIVO: la RLS (tenant_isolation) oculta el perfil si
  // el negocio activo no es el suyo, así que si llega, su rol es el de my_role().
  // null = cliente, o staff sin perfil en este negocio.
  profile: Profile | null;
  role: AppRole | null;
};

export const getMe = cache(async (): Promise<Me | null> => {
  const user = await getSessionUser();
  if (!user) return null;
  const supabase = await createClient();
  // Un fallo de la base no es «sin perfil» (que acaba en «tu cuenta no está asignada a
  // ningún negocio» o en otro panel): lanza y lo pinta error.tsx.
  const profile = must(
    await supabase.from("profiles").select("*").eq("id", user.id).maybeSingle(),
    "getMe profiles"
  );
  return { user, profile, role: profile?.role ?? null };
});

// --- Autorización (A11) ------------------------------------------------------------------
//
// Antes cada página repetía getUser() + `profiles.select("role")` y decidía a mano; solo
// 4 de 43 páginas del panel redirigían por rol. La RLS sigue siendo la que protege los
// datos: esto decide qué página se sirve, para que un rol sin permiso no vea un panel
// vacío (o a medias) que parece roto.
//
// role_tabs decide qué pestañas se PINTAN en el menú, no qué URL se permite: tiene
// pestañas ocultas (visible = false) cuyas rutas siguen vivas, y hay páginas sin pestaña
// (/clientes/nuevo, /programas/nuevo…). La regla es que cada pestaña de un rol apunte a
// una página que ese rol pueda abrir; con los roles de cada requireStaff() de hoy se
// cumple (ver la tabla de role_tabs en las migraciones).

export type StaffMe = { user: User; profile: Profile; role: AppRole };

// La ficha de cliente del usuario en el negocio activo (my_client_id), una vez por render.
export const getMyClientId = cache(async (): Promise<string | null> => {
  const supabase = await createClient();
  return must(await supabase.rpc("my_client_id"), "my_client_id");
});

// Páginas y layouts del panel ((app)/…). Redirige, no devuelve nunca algo a medias:
// - sin sesión → /login (el proxy ya lo hace; esto cubre que no pase por él);
// - sin perfil en el negocio activo, lo mismo que el layout del panel: un cliente, a
//   /app; un staff sin negocio, 404 (el layout le enseña por qué). A /panel no: daría
//   vueltas, porque /panel también pasa por aquí;
// - con perfil pero sin uno de los `roles` → /panel, que abre cualquier rol.
export async function requireStaff(roles?: readonly AppRole[]): Promise<StaffMe> {
  const me = await getMe();
  if (!me) redirect("/login");
  const { user, profile } = me;
  if (!profile) {
    if (await getMyClientId()) redirect("/app");
    notFound();
  }
  if (roles && !roles.includes(profile.role)) redirect("/panel");
  return { user, profile, role: profile.role };
}

// Páginas de la app de cliente (/app/…). Sin sesión → /app/login; sin ficha en el
// negocio activo → /app, que lo explica y antes intenta enlazarla por email
// (claim_client). /app no la usa: es a donde manda.
export async function requireClient(): Promise<{ user: User; clientId: string }> {
  const user = await getSessionUser();
  if (!user) redirect("/app/login");
  const clientId = await getMyClientId();
  if (!clientId) redirect("/app");
  return { user, clientId };
}

export type StaffApi = {
  ok: true;
  supabase: SessionClient;
  user: User;
  role: AppRole;
  accountId: string;
};
export type ApiDenied = { ok: false; response: NextResponse };

const deny = (status: number, error: string): ApiDenied => ({
  ok: false,
  response: NextResponse.json({ error }, { status }),
});

// Route handlers del equipo. No redirige (es una API): devuelve la respuesta de error
// para que el handler la devuelva tal cual.
//
//   const auth = await requireStaffApi(["admin"]);
//   if (!auth.ok) return auth.response;
//   const { supabase, user, role, accountId } = auth;
//
// El rol es el del negocio ACTIVO (my_role), no el de profiles: un staff de A que tiene
// activo B, donde es cliente, no actúa en nombre de B. 401 sin sesión o sin negocio
// activo, 403 sin uno de los `roles` (o sin rol), 500 si falla la base.
export async function requireStaffApi(
  roles?: readonly AppRole[]
): Promise<StaffApi | ApiDenied> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return deny(401, "auth");
  const [
    { data: role, error: roleError },
    { data: accountId, error: accountError },
  ] = await Promise.all([supabase.rpc("my_role"), supabase.rpc("current_account_id")]);
  if (roleError || accountError) return deny(500, "db");
  if (!role || (roles && !roles.includes(role))) return deny(403, "forbidden");
  if (!accountId) return deny(401, "auth");
  return { ok: true, supabase, user, role, accountId };
}

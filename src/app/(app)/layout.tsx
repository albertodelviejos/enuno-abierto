import { createClient } from "@/lib/supabase/server";
import { must } from "@/lib/supabase/must";
import { getMe } from "@/lib/auth";
import { redirect } from "next/navigation";
import { SidebarNav } from "@/components/sidebar-nav";
import { TeamLogout } from "@/components/team-logout";
import { NotificationsBell } from "@/components/notifications-bell";
import { ThemeToggle } from "@/components/theme-toggle";
import { EnunoMark } from "@/components/enuno-mark";


export default async function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // getMe() va con cache(): la página que se pinta debajo reutiliza esta misma consulta
  // (usuario y perfil) en vez de volver a preguntar a Auth.
  const supabase = await createClient();
  const [me, tabsResult] = await Promise.all([
    getMe(),
    supabase
      .from("role_tabs")
      .select("*")
      .eq("visible", true)
      .order("position"),
  ]);
  if (!me) redirect("/login");
  const { user, profile } = me;
  // Un fallo de la base no es «sin pestañas»: lo pinta el error.tsx raíz.
  const tabs = must(tabsResult, "layout role_tabs");

  // Sin perfil visible hay dos casos muy distintos y conviene no confundirlos:
  // (a) es un cliente -> a su app; (b) es staff cuyo perfil existe pero quedó sin
  // account_id, y la policy restrictive tenant_isolation se lo oculta a él mismo.
  // Mandar (b) a /app lo deja dando vueltas sin ningún mensaje.
  if (!profile) {
    // archivado no cuenta: my_client_id() ya no lo resuelve, así que mandarlo a /app
    // solo lo dejaría dando vueltas en una app vacía. Cae al mensaje de abajo.
    const client = must(
      await supabase
        .from("clients")
        .select("id")
        .eq("user_id", user.id)
        .is("archived_at", null)
        .maybeSingle(),
      "layout clients"
    );
    if (client) redirect("/app");
    return (
      <div className="flex flex-1 items-center justify-center p-6">
        <div className="max-w-md space-y-2 text-center">
          <EnunoMark size={28} className="mx-auto" />
          <h1 className="font-semibold">Tu cuenta no está asignada a ningún negocio</h1>
          <p className="text-sm opacity-70">
            Entraste como {user.email}, pero tu perfil no está vinculado a ninguna
            cuenta, así que no podemos mostrarte el panel. Avisa a soporte para que
            lo asignen.
          </p>
          <TeamLogout />
        </div>
      </div>
    );
  }

  const myTabs = tabs.filter(
    (t) => t.role === profile?.role
  );

  return (
    // 14px: el back-office es denso. La landing y /app se quedan en 16px.
    <div className="panel flex flex-1 text-sm">
      <aside className="w-56 shrink-0 border-r border-border flex flex-col">
        <div className="flex items-center gap-2 px-4 py-4 font-semibold">
          <EnunoMark size={22} />
          enuno
        </div>
        <SidebarNav tabs={myTabs} />
        <div className="mt-auto space-y-1 px-4 py-3 text-xs">
          <div className="truncate opacity-60">
            {profile?.full_name || user.email}
            <span className="block capitalize opacity-80">
              {profile?.role}
            </span>
          </div>
          <TeamLogout />
        </div>
      </aside>
      <div className="flex flex-1 flex-col min-w-0">
        <header className="flex items-center justify-end gap-2 border-b border-border px-4 py-2">
          <NotificationsBell />
          <ThemeToggle />
        </header>
        <main className="flex-1 p-6 overflow-auto">{children}</main>
      </div>
    </div>
  );
}

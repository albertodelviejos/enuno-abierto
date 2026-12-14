"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Home,
  BarChart3,
  Users,
  Target,
  Mail,
  Phone,
  Video,
  Ticket,
  ClipboardList,
  CheckSquare,
  Dumbbell,
  BookOpen,
  Apple,
  Film,
  MessageSquare,
  Folder,
  Globe,
  Wallet,
  UsersRound,
  Gift,
  Settings,
  FileText,
  type LucideIcon,
} from "lucide-react";
import type { RoleTab } from "@/lib/types";
import { UnreadBadge } from "@/components/unread-badge";

// Iconos de línea por sección (adiós a los emojis). Consistentes con el KpiCard.
const TAB_ICONS: Record<string, LucideIcon> = {
  panel: Home,
  "cuadro-mandos": BarChart3,
  clientes: Users,
  leads: Target,
  mensajes: Mail,
  llamadas: Phone,
  reuniones: Video,
  reservas: Ticket,
  formularios: ClipboardList,
  tareas: CheckSquare,
  programas: Dumbbell,
  biblioteca: BookOpen,
  nutricion: Apple,
  contenido: Film,
  comunidad: MessageSquare,
  recursos: Folder,
  landings: Globe,
  finanzas: Wallet,
  equipo: UsersRound,
  referidos: Gift,
  ajustes: Settings,
};

// tab_key viene de la base y se convierte en URL: solo rutas internas de una palabra.
// Sin esto, un tab_key "/evil.tld/login" daba href "//evil.tld/login", que el navegador
// trata como un enlace a otro dominio.
const INTERNAL_TAB = /^[a-z0-9][a-z0-9-]*$/;

export function SidebarNav({ tabs }: { tabs: RoleTab[] }) {
  const pathname = usePathname();

  return (
    <nav className="flex flex-col gap-0.5 px-2">
      {tabs.filter((tab) => INTERNAL_TAB.test(tab.tab_key)).map((tab) => {
        const href = `/${tab.tab_key}`;
        const active = pathname.startsWith(href);
        const Icon = TAB_ICONS[tab.tab_key] ?? FileText;
        return (
          <Link
            key={tab.tab_key}
            href={href}
            className={`flex h-9 items-center gap-2.5 rounded-lg px-3 text-sm transition-colors ${
              active
                ? "bg-card font-medium text-foreground ring-hairline"
                : "text-body hover:bg-sunken hover:text-foreground"
            }`}
          >
            <Icon
              className={`h-4 w-4 shrink-0 ${active ? "text-accent" : ""}`}
              strokeWidth={active ? 2 : 1.75}
              aria-hidden="true"
            />
            {tab.label}
            {tab.tab_key === "mensajes" && <UnreadBadge />}
          </Link>
        );
      })}
    </nav>
  );
}

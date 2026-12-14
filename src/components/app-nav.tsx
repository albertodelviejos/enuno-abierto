"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  CalendarDays,
  Mail,
  Apple,
  TrendingUp,
  User,
  type LucideIcon,
} from "lucide-react";

// Iconos de línea, no emojis: el sistema los prohíbe como iconografía.
const TABS: { href: string; label: string; icon: LucideIcon }[] = [
  { href: "/app", label: "Plan", icon: CalendarDays },
  { href: "/app/mensajes", label: "Mensajes", icon: Mail },
  { href: "/app/nutricion", label: "Nutrición", icon: Apple },
  { href: "/app/progreso", label: "Progreso", icon: TrendingUp },
  // Ocultados hasta tener la funcionalidad (Comunidad/Recursos aún no en uso)
  // { href: "/app/recursos", label: "Recursos", icon: BookOpen },
  // { href: "/app/comunidad", label: "Comunidad", icon: MessageSquare },
  { href: "/app/perfil", label: "Perfil", icon: User },
];

export function AppNav() {
  const pathname = usePathname();
  if (pathname.startsWith("/app/login")) return null;
  return (
    <nav className="sticky bottom-0 mt-auto flex border-t border-border bg-background text-xs">
      {TABS.map((t) => {
        const active = pathname === t.href;
        const Icon = t.icon;
        return (
          <Link
            key={t.href}
            href={t.href}
            aria-current={active ? "page" : undefined}
            // 44px de target: la densidad del panel no viaja al móvil.
            className={`flex min-h-11 flex-1 flex-col items-center justify-center gap-1 py-2 transition-colors ${
              active ? "font-medium text-accent" : "text-muted hover:text-foreground"
            }`}
          >
            <Icon
              className="h-5 w-5"
              strokeWidth={active ? 2 : 1.75}
              aria-hidden="true"
            />
            {t.label}
          </Link>
        );
      })}
    </nav>
  );
}

"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { LucideIcon } from "lucide-react";

export type TabItem = {
  href: string;
  label: string;
  icon?: LucideIcon;
  /** Solo activa con coincidencia exacta. Por defecto también con subrutas. */
  exact?: boolean;
};

/**
 * Pestañas del back-office. La activa es una píldora de acento, no un
 * subrayado: es lo que hace HubFit y se distingue de un enlace normal cuando
 * la barra tiene ocho pestañas y alguna se sale del ancho.
 *
 * Cada pestaña es una ruta, así que el coach puede enlazar «la nutrición de
 * Ana» y volver con el botón de atrás.
 */
export function Tabs({ items }: { items: TabItem[] }) {
  const path = usePathname();

  return (
    <nav className="flex gap-1 overflow-x-auto border-b border-border pb-2">
      {items.map(({ href, label, icon: Icon, exact }) => {
        const active = exact
          ? path === href
          : path === href || path.startsWith(`${href}/`);
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? "page" : undefined}
            // el azul de la pestaña activa es el de marca (--role-accent), no
            // `accent-ink` (#001180): ese es el tinte oscuro para texto dentro
            // de un chip de estado y aquí se leía casi negro
            className={`flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-button px-3 py-1.5 text-sm transition-colors ${
              active
                ? "bg-accent-wash font-medium text-accent"
                : "text-body hover:bg-hovered hover:text-foreground"
            }`}
          >
            {Icon && (
              <Icon
                className="h-4 w-4 shrink-0"
                strokeWidth={active ? 2 : 1.75}
                aria-hidden="true"
              />
            )}
            {label}
          </Link>
        );
      })}
    </nav>
  );
}

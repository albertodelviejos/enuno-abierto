import type { LucideIcon } from "lucide-react";

/**
 * El tile de icono del sistema: 32px, esquinas de 8px y un hairline en vez de
 * sombra. Es lo que va en confirmaciones y estados vacíos — el sistema pide
 * eso antes que una ilustración o un emoji grande.
 */
export function IconTile({
  icon: Icon,
  tone = "muted",
}: {
  icon: LucideIcon;
  tone?: "muted" | "success" | "accent";
}) {
  const color = { muted: "text-muted", success: "text-success", accent: "text-accent" }[tone];
  return (
    <span className="mx-auto flex h-8 w-8 items-center justify-center rounded-lg bg-card ring-hairline">
      <Icon className={`h-4 w-4 ${color}`} aria-hidden="true" />
    </span>
  );
}

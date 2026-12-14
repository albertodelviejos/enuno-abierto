import type { AchievementDef, ClientAchievement } from "@/lib/types";

// Fase 5 (RET-04): logros del cliente. Presentacional: el catálogo entero
// con los desbloqueados a color y el resto en gris (el "qué me falta"
// también motiva).
export function LogrosSection({
  defs,
  unlocked,
}: {
  defs: AchievementDef[];
  unlocked: ClientAchievement[];
}) {
  const byId = new Map(unlocked.map((u) => [u.achievement_id, u]));

  return (
    <section className="space-y-2">
      <h2 className="text-sm font-medium opacity-60">
        Logros ({unlocked.length}/{defs.length})
      </h2>
      <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
        {defs.map((d) => {
          const u = byId.get(d.id);
          return (
            <div
              key={d.id}
              title={d.description}
              className={`rounded-xl border p-3 text-center text-xs ${
                u
                  ? "border-warning/40 bg-warning/10"
                  : "border-border opacity-40"
              }`}
            >
              <p className={`text-2xl ${u ? "" : "grayscale"}`}>{d.icon}</p>
              <p className="mt-1 font-medium">{d.title}</p>
              {u ? (
                <p className="opacity-60">
                  {new Date(u.unlocked_at).toLocaleDateString("es-ES")}
                </p>
              ) : (
                <p className="opacity-60">Bloqueado</p>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}

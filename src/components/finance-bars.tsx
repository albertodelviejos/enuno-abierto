import type { FinanceSummary } from "@/lib/types";

const eur = new Intl.NumberFormat("es-ES", {
  style: "currency",
  currency: "EUR",
  maximumFractionDigits: 0,
});

const monthLabel = (m: string) =>
  new Date(m + "-01").toLocaleDateString("es-ES", {
    month: "short",
    year: "2-digit",
  });

// FIN-01: ingresos vs gastos por mes — barras horizontales con etiqueta directa
export function FinanceBars({ summary }: { summary: FinanceSummary }) {
  const months = (summary.months ?? []).filter(
    (m) => m.income > 0 || m.expenses > 0
  );
  const max = Math.max(1, ...months.flatMap((m) => [m.income, m.expenses]));
  const categories = Object.entries(summary.by_category ?? {}).sort(
    (a, b) => b[1] - a[1]
  );

  return (
    <section className="space-y-4 rounded-xl border border-border p-4">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-medium opacity-60">
          Ingresos y gastos (últimos 12 meses)
        </h2>
        <span className="flex items-center gap-3 text-xs opacity-70">
          <span className="flex items-center gap-1">
            <span className="inline-block h-2 w-2 rounded-full bg-accent" />
            Ingresos
          </span>
          <span className="flex items-center gap-1">
            <span className="inline-block h-2 w-2 rounded-full bg-danger" />
            Gastos
          </span>
        </span>
      </div>

      {!months.length && (
        <p className="text-sm opacity-60">Sin movimientos todavía.</p>
      )}

      <div className="space-y-3 text-xs">
        {months.map((m) => {
          const profit = m.income - m.expenses;
          return (
            <div key={m.month} className="space-y-1">
              <div className="flex justify-between">
                <span className="font-medium capitalize">
                  {monthLabel(m.month)}
                </span>
                <span
                  className={
                    profit >= 0
                      ? "text-accent"
                      : "text-danger"
                  }
                >
                  {profit >= 0 ? "+" : ""}
                  {eur.format(profit)}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <div
                  className="h-2.5 rounded-full bg-accent"
                  style={{ width: `${(m.income / max) * 100}%`, minWidth: m.income ? 2 : 0 }}
                />
                <span className="tabular-nums opacity-70">
                  {eur.format(m.income)}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <div
                  className="h-2.5 rounded-full bg-danger"
                  style={{ width: `${(m.expenses / max) * 100}%`, minWidth: m.expenses ? 2 : 0 }}
                />
                <span className="tabular-nums opacity-70">
                  {eur.format(m.expenses)}
                </span>
              </div>
            </div>
          );
        })}
      </div>

      {categories.length > 0 && (
        <div className="border-t border-border  pt-3">
          <p className="mb-1 text-xs font-medium opacity-60">
            Gastos por categoría (periodo)
          </p>
          <div className="flex flex-wrap gap-2 text-xs">
            {categories.map(([cat, total]) => (
              <span
                key={cat}
                className="rounded-full border border-border  px-2.5 py-1"
              >
                {cat}: <b>{eur.format(total)}</b>
              </span>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}

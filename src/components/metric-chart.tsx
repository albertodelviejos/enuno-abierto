// Gráfica de evolución mínima: una serie, SVG puro, sin dependencias.
export function MetricChart({
  points,
  unit,
}: {
  points: { date: string; value: number }[];
  unit: string;
}) {
  if (points.length < 2) return null;
  const W = 320;
  const H = 96;
  const PAD = 8;
  const values = points.map((p) => p.value);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const x = (i: number) => PAD + (i / (points.length - 1)) * (W - PAD * 2);
  const y = (v: number) => H - PAD - ((v - min) / span) * (H - PAD * 2);
  const path = points.map((p, i) => `${x(i)},${y(p.value)}`).join(" ");
  const fmt = (d: string) =>
    new Date(d).toLocaleDateString("es-ES", { day: "numeric", month: "short" });

  return (
    <div>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="w-full"
        role="img"
        aria-label={`Evolución: de ${points[0].value} a ${points[points.length - 1].value} ${unit}`}
      >
        <polyline
          points={path}
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinejoin="round"
          strokeLinecap="round"
        />
        {points.map((p, i) => (
          <circle key={i} cx={x(i)} cy={y(p.value)} r="3" fill="currentColor" />
        ))}
      </svg>
      <div className="flex justify-between text-xs opacity-50">
        <span>
          {fmt(points[0].date)} · {points[0].value} {unit}
        </span>
        <span>
          {fmt(points[points.length - 1].date)} ·{" "}
          <b>{points[points.length - 1].value} {unit}</b>
        </span>
      </div>
    </div>
  );
}

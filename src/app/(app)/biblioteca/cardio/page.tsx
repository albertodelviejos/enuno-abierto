import { createClient } from "@/lib/supabase/server";

// Fichas de cardio: el objetivo concreto ("al menos 12.000 pasos") no vive aquí, va en
// la tarea del día del programa, igual que en Harbiz. De momento es un listado: se
// crean al importar y se asignan desde el programa.
export default async function CardioPage() {
  const supabase = await createClient();
  const { data } = await supabase
    .from("cardio_templates")
    .select("*")
    .order("name");
  const cardios = data ?? [];

  return (
    <div className="space-y-4">
      <p className="text-sm opacity-60">
        {cardios.length} ficha{cardios.length !== 1 && "s"} de cardio. El
        objetivo de cada día (los pasos, los minutos) se define en el día del
        programa, no en la ficha.
      </p>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {cardios.map((c) => (
          <div
            key={c.id}
            className="rounded-xl border border-border bg-surface p-3"
          >
            <p className="text-sm font-medium">{c.name}</p>
            {c.description && (
              <p className="mt-1 text-xs opacity-60">{c.description}</p>
            )}
            {c.author && (
              <p className="mt-2 text-xs opacity-40">{c.author}</p>
            )}
          </div>
        ))}
      </div>
      {!cardios.length && (
        <p className="text-sm opacity-60">Aún no hay fichas de cardio.</p>
      )}
    </div>
  );
}

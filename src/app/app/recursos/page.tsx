import { createClient } from "@/lib/supabase/server";

export default async function MiRecursosPage() {
  const supabase = await createClient();
  const { data: resources } = await supabase
    .from("client_resources")
    .select("*")
    .order("position")
    .order("id");

  const list = resources ?? [];

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">Recursos</h1>
      {!list.length && (
        <p className="py-8 text-center text-sm opacity-60">
          Aún no hay recursos publicados.
        </p>
      )}
      <div className="space-y-2">
        {list.map((r) => (
          <a
            key={r.id}
            href={r.url || undefined}
            target="_blank"
            className="block rounded-xl border border-border p-3 text-sm hover:bg-hovered"
          >
            <p className="font-medium">
              {r.url && "▶ "}
              {r.title}
            </p>
            {r.description && (
              <p className="mt-0.5 opacity-60">{r.description}</p>
            )}
          </a>
        ))}
      </div>
    </div>
  );
}

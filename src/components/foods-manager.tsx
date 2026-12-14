"use client";

import { createClient } from "@/lib/supabase/client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { Food } from "@/lib/types";
import { FOODS_PAGE, searchFoods } from "@/lib/foods";
import { X } from "lucide-react";

const inputCls =
  "rounded-lg border border-border bg-transparent px-3 py-1.5 text-sm outline-none";

const EMPTY = {
  name: "",
  category: "",
  kcal: "",
  protein_g: "",
  carbs_g: "",
  fat_g: "",
  fiber_g: "",
};

type OffFood = {
  off_code: string;
  name: string;
  kcal: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  fiber_g: number;
};

// La tabla foods no viaja entera (PostgREST corta a 1000 filas): el servidor trae la
// primera página sin filtrar, el total y las categorías, y cada filtro pide su página a
// search_foods(). Lo que se ve es lo mismo que antes: los 80 primeros por nombre y
// cuántos más hay.
export function FoodsManager({
  initial,
  total,
  categories,
}: {
  initial: Food[];
  total: number;
  categories: string[];
}) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [form, setForm] = useState(EMPTY);
  const [error, setError] = useState<string | null>(null);
  const [offQuery, setOffQuery] = useState("");
  const [offResults, setOffResults] = useState<OffFood[] | null>(null);
  const [offLoading, setOffLoading] = useState(false);
  const [found, setFound] = useState<{ items: Food[]; count: number } | null>(null);
  // sube tras dar de alta o borrar, para repetir la búsqueda en curso
  const [version, setVersion] = useState(0);

  const q = query.trim();
  useEffect(() => {
    if (!q) return;
    let cancelled = false;
    const t = setTimeout(async () => {
      const r = await searchFoods(createClient(), q, FOODS_PAGE);
      if (cancelled) return;
      if (r.error) setError("No se pudo filtrar los alimentos.");
      else setFound({ items: r.items, count: r.count });
    }, 200);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [q, version]);
  // sin filtro, la página del servidor; con filtro, la última respuesta que ha llegado
  const shown = q && found ? found : { items: initial, count: total };

  function refresh() {
    setVersion((v) => v + 1);
    router.refresh();
  }

  async function add(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const { error } = await createClient().from("foods").insert({
      name: form.name,
      category: form.category,
      kcal: Number(form.kcal) || 0,
      protein_g: Number(form.protein_g) || 0,
      carbs_g: Number(form.carbs_g) || 0,
      fat_g: Number(form.fat_g) || 0,
      fiber_g: Number(form.fiber_g) || 0,
      source: "propio",
    });
    if (error) {
      setError(error.message);
      return;
    }
    setForm(EMPTY);
    refresh();
  }

  async function remove(id: number) {
    setError(null);
    const { error } = await createClient().from("foods").delete().eq("id", id);
    if (error) setError("No se pudo borrar (se usa en alguna receta).");
    refresh();
  }

  async function searchOff(e: React.FormEvent) {
    e.preventDefault();
    if (!offQuery.trim()) return;
    setOffLoading(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/nutricion/off?q=${encodeURIComponent(offQuery.trim())}`
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setOffResults(data.foods ?? []);
    } catch {
      setError("No se pudo buscar en Open Food Facts.");
      setOffResults(null);
    } finally {
      setOffLoading(false);
    }
  }

  async function importOff(f: OffFood) {
    setError(null);
    const { error } = await createClient().from("foods").insert({
      name: f.name,
      category: "importados",
      kcal: f.kcal,
      protein_g: f.protein_g,
      carbs_g: f.carbs_g,
      fat_g: f.fat_g,
      fiber_g: f.fiber_g,
      source: "off",
      off_code: f.off_code,
    });
    if (error) {
      setError(error.message);
      return;
    }
    setOffResults((r) => r?.filter((x) => x.off_code !== f.off_code) ?? null);
    refresh();
  }

  return (
    <section className="space-y-3">
      <div>
        <h2 className="text-lg font-medium">Alimentos</h2>
        <p className="text-sm opacity-60">
          Base de alimentos con macros por 100 g; se usan como ingredientes de
          las recetas.
        </p>
      </div>

      <form onSubmit={add} className="flex flex-wrap gap-2">
        <input
          required
          placeholder="Nombre (p. ej. Pechuga de pollo)"
          value={form.name}
          onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
          className={`${inputCls} flex-1 min-w-44`}
        />
        <input
          placeholder="Categoría"
          list="food-categories"
          value={form.category}
          onChange={(e) => setForm((f) => ({ ...f, category: e.target.value }))}
          className={`${inputCls} w-36`}
        />
        <datalist id="food-categories">
          {categories.map((c) => (
            <option key={c} value={c} />
          ))}
        </datalist>
        {(
          [
            ["kcal", "kcal"],
            ["protein_g", "Prot."],
            ["carbs_g", "Hidr."],
            ["fat_g", "Grasa"],
            ["fiber_g", "Fibra"],
          ] as const
        ).map(([key, label]) => (
          <input
            key={key}
            required={key === "kcal"}
            type="number"
            step="0.1"
            min="0"
            placeholder={label}
            value={form[key]}
            onChange={(e) => setForm((f) => ({ ...f, [key]: e.target.value }))}
            className={`${inputCls} w-20`}
          />
        ))}
        <button
          type="submit"
          className="rounded-button bg-action px-3 py-1.5 text-sm font-medium text-action-ink"
        >
          Añadir
        </button>
      </form>

      <form onSubmit={searchOff} className="flex flex-wrap gap-2">
        <input
          placeholder="Buscar en Open Food Facts (p. ej. gallo, hummus…)"
          value={offQuery}
          onChange={(e) => setOffQuery(e.target.value)}
          className={`${inputCls} flex-1 min-w-52`}
        />
        <button
          type="submit"
          disabled={offLoading}
          className="rounded-button border border-border px-3 py-1.5 text-sm disabled:opacity-50"
        >
          {offLoading ? "Buscando…" : "Buscar e importar"}
        </button>
      </form>
      {offResults && (
        <div className="grid gap-1.5">
          {offResults.map((f) => (
            <div
              key={f.off_code}
              className="flex items-center gap-3 rounded-lg border border-dashed border-border px-3 py-1.5 text-sm"
            >
              <span className="flex-1">
                {f.name}
                <span className="opacity-60">
                  {" "}
                  · {Math.round(f.kcal)} kcal · P {f.protein_g} · H {f.carbs_g} · G{" "}
                  {f.fat_g}
                </span>
              </span>
              <button
                onClick={() => importOff(f)}
                className="text-xs text-accent-strong hover:underline"
              >
                Importar
              </button>
            </div>
          ))}
          {!offResults.length && (
            <p className="text-sm opacity-60">Sin resultados con macros útiles.</p>
          )}
        </div>
      )}

      {error && <p className="text-sm text-danger">{error}</p>}

      <input
        placeholder={`Filtrar ${total} alimentos…`}
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        className={`${inputCls} w-full`}
      />
      <div className="grid gap-1 max-h-96 overflow-auto pr-1">
        {shown.items.map((f) => (
          <div
            key={f.id}
            className="flex items-center gap-3 rounded-lg border border-border px-3 py-1.5 text-sm"
          >
            <span className="flex-1">
              <span className="font-medium">{f.name}</span>
              <span className="opacity-60">
                {" "}
                · {Math.round(Number(f.kcal))} kcal · P {f.protein_g} · H{" "}
                {f.carbs_g} · G {f.fat_g}
                {f.category && ` · ${f.category}`}
              </span>
            </span>
            <button
              onClick={() => remove(f.id)}
              className="text-xs opacity-40 hover:opacity-100"
            >
              <X className="inline h-4 w-4 shrink-0 align-[-3px]" aria-hidden="true" />
            </button>
          </div>
        ))}
        {shown.count > shown.items.length && (
          <p className="py-1 text-center text-xs opacity-50">
            …y {shown.count - shown.items.length} más; afina el filtro.
          </p>
        )}
        {!shown.count && <p className="text-sm opacity-60">Sin resultados.</p>}
      </div>
    </section>
  );
}

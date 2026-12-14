"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { LibraryPagination } from "@/components/library-pagination";

const inputCls =
  "rounded-lg border border-border bg-transparent px-3 py-1.5 text-sm outline-none";

/**
 * Buscador + filtro por autor + paginación, todo sobre la URL: la consulta la hace
 * el servidor, así que la página nunca se trae la biblioteca entera.
 *
 * El autor existe porque una cuenta puede ser un equipo (en Harbiz, un cliente tenía
 * cuatro entrenadores publicando en la misma biblioteca) y el admin lo ve todo, pero
 * necesita poder quedarse con lo suyo.
 */
export function LibraryToolbar({
  total,
  etiqueta,
  autores = [],
  pagina,
  paginas,
}: {
  total: number;
  etiqueta: string;
  autores?: string[];
  pagina: number;
  paginas: number;
}) {
  const router = useRouter();
  const path = usePathname();
  const params = useSearchParams();
  const [q, setQ] = useState(params.get("q") ?? "");

  // debounce: no una consulta por tecla
  useEffect(() => {
    const actual = params.get("q") ?? "";
    if (q === actual) return;
    const t = setTimeout(() => {
      const p = new URLSearchParams(params.toString());
      if (q) p.set("q", q);
      else p.delete("q");
      p.delete("p");
      router.replace(`${path}?${p.toString()}`);
    }, 350);
    return () => clearTimeout(t);
  }, [q, params, path, router]);

  function setParam(clave: string, valor: string) {
    const p = new URLSearchParams(params.toString());
    if (valor) p.set(clave, valor);
    else p.delete(clave);
    if (clave !== "p") p.delete("p");
    router.replace(`${path}?${p.toString()}`);
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Busca por nombre…"
          className={`${inputCls} min-w-52 flex-1 sm:max-w-72`}
        />
        {autores.length > 1 && (
          <select
            value={params.get("autor") ?? ""}
            onChange={(e) => setParam("autor", e.target.value)}
            className={inputCls}
            title="Quién lo creó"
          >
            <option value="">Cualquier autor</option>
            {autores.map((a) => (
              <option key={a} value={a}>
                {a}
              </option>
            ))}
          </select>
        )}
        <span className="flex-1 text-sm text-muted">
          {total} {etiqueta}
        </span>
      </div>

      <LibraryPagination pagina={pagina} paginas={paginas} />

    </div>
  );
}

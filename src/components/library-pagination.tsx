"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";

/** Paginación sobre la URL. Se pinta arriba y abajo del listado: con 48 tarjetas,
 *  obligar a volver al principio para pasar de página es una tontería. */
export function LibraryPagination({
  pagina,
  paginas,
}: {
  pagina: number;
  paginas: number;
}) {
  const router = useRouter();
  const path = usePathname();
  const params = useSearchParams();

  if (paginas <= 1) return null;

  function ir(destino: number) {
    const p = new URLSearchParams(params.toString());
    if (destino <= 1) p.delete("p");
    else p.set("p", String(destino));
    router.replace(`${path}?${p.toString()}`);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  return (
    <div className="flex items-center gap-3 text-sm">
      <button
        onClick={() => ir(pagina - 1)}
        disabled={pagina <= 1}
        className="rounded-button border border-border px-3 py-1 disabled:opacity-30"
      >
        Anterior
      </button>
      <span className="opacity-60">
        Página {pagina} de {paginas}
      </span>
      <button
        onClick={() => ir(pagina + 1)}
        disabled={pagina >= paginas}
        className="rounded-button border border-border px-3 py-1 disabled:opacity-30"
      >
        Siguiente
      </button>
    </div>
  );
}

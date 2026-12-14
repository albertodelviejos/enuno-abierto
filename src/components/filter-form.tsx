"use client";

/**
 * Form GET que se envía al cambiar cualquier select, así que el botón
 * «Filtrar» sobra y la barra de filtros cabe en una línea.
 *
 * El buscador NO dispara el envío: se manda con Enter (submit implícito del
 * botón oculto). Una consulta por tecla contra PostgREST no compensa, y el
 * debounce de LibraryToolbar necesita el estado en cliente que aquí no hay.
 */
export function FilterForm({
  children,
  className = "",
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <form
      method="get"
      className={className}
      onChange={(e) => {
        if ((e.target as HTMLElement).tagName === "SELECT")
          e.currentTarget.requestSubmit();
      }}
    >
      {children}
      <button type="submit" className="sr-only">
        Filtrar
      </button>
    </form>
  );
}

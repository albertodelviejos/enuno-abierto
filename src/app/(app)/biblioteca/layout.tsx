import { LibraryTabs } from "@/components/library-tabs";

// La biblioteca dejó de caber en una sola página: con la importación de Harbiz son
// cientos de ejercicios y casi mil rutinas, así que cada sección es su propia ruta
// con búsqueda y paginación de servidor.
export default function BibliotecaLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="max-w-6xl space-y-5">
      <div>
        <h1 className="text-xl font-semibold">Entrenamiento</h1>
        <p className="text-sm opacity-60">
          Tu biblioteca: ejercicios, rutinas, programas, cardio y vídeos.
        </p>
      </div>
      <LibraryTabs />
      {children}
    </div>
  );
}

"use client";

import { createClient } from "@/lib/supabase/client";
import { useRouter } from "next/navigation";
import { useState } from "react";

const inputCls =
  "w-full rounded-lg border border-border bg-transparent px-3 py-2 text-sm outline-none";

export type Brand = { name?: string; logo?: string };

// Branding del negocio: nombre y logo, visibles en los formularios públicos.
// ponytail: el logo se guarda como data URL redimensionado a 512px dentro de
// landing_config.data (como la firma del contrato); mover a Storage si pesa.
export function BrandingForm({
  data,
  brand,
}: {
  data: Record<string, unknown>;
  brand: Brand;
}) {
  const router = useRouter();
  const [name, setName] = useState(brand.name ?? "");
  const [logo, setLogo] = useState(brand.logo ?? "");
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function onFile(file: File | undefined) {
    if (!file) return;
    setError(null);
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, 512 / Math.max(img.width, img.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
      setLogo(canvas.toDataURL("image/png"));
      URL.revokeObjectURL(img.src);
    };
    img.onerror = () => setError("No se pudo leer la imagen.");
    img.src = URL.createObjectURL(file);
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSaved(false);
    const { error } = await createClient()
      .from("landing_config")
      .update({ data: { ...data, brand: { name, logo } } });
    if (error) {
      setError("No se pudo guardar (¿eres admin?).");
      return;
    }
    setSaved(true);
    router.refresh();
  }

  return (
    <section className="space-y-3">
      <div>
        <h2 className="text-lg font-medium">Branding</h2>
        <p className="text-sm opacity-60">
          El nombre y el logo del negocio aparecen en los formularios que
          rellenan tus clientes.
        </p>
      </div>
      <form onSubmit={save} className="space-y-3">
        <label className="block space-y-1 text-sm">
          <span className="block text-xs opacity-60">Nombre del negocio</span>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="p. ej. Entrena Online"
            className={inputCls}
          />
        </label>
        <div className="space-y-1 text-sm">
          <span className="block text-xs opacity-60">Logo</span>
          <div className="flex flex-wrap items-center gap-3">
            {logo ? (
              // eslint-disable-next-line @next/next/no-img-element -- data URL local
              <img
                src={logo}
                alt="Logo del negocio"
                className="h-14 w-14 rounded-lg border border-border object-contain"
              />
            ) : (
              <div className="grid h-14 w-14 place-items-center rounded-lg border border-dashed border-border text-xs opacity-40">
                Sin logo
              </div>
            )}
            <label className="cursor-pointer rounded-lg border border-border px-3 py-1.5 text-sm hover:bg-hovered">
              {logo ? "Cambiar logo" : "Subir logo"}
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => onFile(e.target.files?.[0])}
              />
            </label>
            {logo && (
              <button
                type="button"
                onClick={() => setLogo("")}
                className="text-xs opacity-60 hover:opacity-100"
              >
                Quitar
              </button>
            )}
          </div>
        </div>
        {error && <p className="text-sm text-danger">{error}</p>}
        {saved && <p className="text-sm text-success">Guardado ✓</p>}
        <button
          type="submit"
          className="rounded-button bg-action px-4 py-2 text-sm font-medium text-action-ink"
        >
          Guardar branding
        </button>
      </form>
    </section>
  );
}

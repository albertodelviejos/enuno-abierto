"use client";

import { createClient } from "@/lib/supabase/client";
import { useEffect, useState } from "react";
import type { ProgressPhoto } from "@/lib/types";
import { Images, X } from "lucide-react";
import { Panel } from "@/components/panel";
import { mutate } from "@/lib/supabase/must";
import { PHOTO_FORMAT_ERROR, PHOTO_TYPES, acceptFor, uploadContentType } from "@/lib/uploads";

// Fase 5 (RET-05): fotos de progreso. El cliente sube con fecha desde
// /app/progreso; el coach las ve en la ficha (canUpload=false). Bucket
// privado 'fotos-progreso' (<client_id>/<fichero>): URLs firmadas bajo
// demanda, y comparación lado a lado marcando dos fotos.

function Foto({ photo, url }: { photo: ProgressPhoto; url: string | null }) {
  if (!url) {
    return (
      <div className="flex h-40 items-center justify-center text-xs opacity-50">
        Cargando…
      </div>
    );
  }
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={url} alt={photo.caption} className="h-40 w-full object-cover" />;
}

export function FotosProgreso({
  clientId,
  canUpload,
}: {
  clientId: string;
  canUpload: boolean;
}) {
  const [photos, setPhotos] = useState<ProgressPhoto[]>([]);
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [selected, setSelected] = useState<string[]>([]);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // recarga tras subir/borrar: bump de versión re-dispara el efecto
  const [version, setVersion] = useState(0);
  const reload = () => setVersion((v) => v + 1);

  useEffect(() => {
    let alive = true;
    const supabase = createClient();
    supabase
      .from("progress_photos")
      .select("*")
      .eq("client_id", clientId)
      .order("date", { ascending: false })
      .order("created_at", { ascending: false })
      .then(async ({ data }) => {
        if (!alive) return;
        const list = data ?? [];
        setPhotos(list);
        if (!list.length) {
          setUrls({});
          return;
        }
        const { data: signed } = await supabase.storage
          .from("fotos-progreso")
          .createSignedUrls(
            list.map((p) => p.path),
            3600
          );
        if (!alive) return;
        const map: Record<string, string> = {};
        (signed ?? []).forEach((s, i) => {
          if (s.signedUrl) map[list[i].id] = s.signedUrl;
        });
        setUrls(map);
      });
    return () => {
      alive = false;
    };
  }, [clientId, version]);

  async function upload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setError(null);
    // el bucket solo admite fotos: mejor decirlo aquí que dejar que falle en Storage
    const contentType = uploadContentType(file, PHOTO_TYPES);
    if (!contentType) {
      setError(PHOTO_FORMAT_ERROR);
      return;
    }
    setUploading(true);
    const supabase = createClient();
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
    const path = `${clientId}/${Date.now()}-${safeName}`;
    const { error: upErr } = await mutate(
      supabase.storage.from("fotos-progreso").upload(path, file, { contentType }),
      "No se pudo subir la foto. Máximo 10 MB."
    );
    if (upErr) {
      setUploading(false);
      setError(upErr);
      return;
    }
    const { error: dbErr } = await supabase
      .from("progress_photos")
      .insert({ client_id: clientId, path });
    setUploading(false);
    if (dbErr) {
      setError("No se pudo guardar la foto.");
      return;
    }
    reload();
  }

  async function remove(photo: ProgressPhoto) {
    setError(null);
    const supabase = createClient();
    const { error: dbErr } = await supabase.from("progress_photos").delete().eq("id", photo.id);
    if (dbErr) {
      setError("No se pudo borrar la foto.");
      return;
    }
    // la fila ya no está: si el fichero se queda, solo ocupa sitio (no se ve en ningún lado)
    const { error: storageErr } = await supabase.storage
      .from("fotos-progreso")
      .remove([photo.path]);
    if (storageErr) console.error("fotos-progreso: fichero sin borrar", storageErr.message);
    setSelected((s) => s.filter((id) => id !== photo.id));
    reload();
  }

  function toggle(id: string) {
    setSelected((s) =>
      s.includes(id) ? s.filter((x) => x !== id) : [...s.slice(-1), id]
    );
  }

  const compare = selected
    .map((id) => photos.find((p) => p.id === id))
    .filter((p): p is ProgressPhoto => !!p)
    .sort((a, b) => a.date.localeCompare(b.date));

  return (
    <Panel
      icon={Images}
      title="Fotos de progreso"
      bodyClassName="space-y-3"
      actions={
        canUpload && (
          <label className="cursor-pointer rounded-button bg-action px-3 py-1.5 text-sm font-medium text-action-ink">
            {uploading ? "Subiendo…" : "+ Subir foto"}
            <input
              type="file"
              accept={acceptFor(PHOTO_TYPES)}
              className="hidden"
              disabled={uploading}
              onChange={upload}
            />
          </label>
        )
      }
    >

      {error && <p className="text-sm text-danger">{error}</p>}

      {compare.length === 2 && (
        <div className="rounded-xl border border-accent/40 bg-accent-soft p-3">
          <p className="mb-2 text-xs font-medium opacity-60">
            Comparativa:{" "}
            {new Date(compare[0].date).toLocaleDateString("es-ES")} →{" "}
            {new Date(compare[1].date).toLocaleDateString("es-ES")}
          </p>
          <div className="grid grid-cols-2 gap-2">
            {compare.map((p) => (
              <div key={p.id} className="overflow-hidden rounded-lg">
                {urls[p.id] && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={urls[p.id]} alt="" className="w-full object-cover" />
                )}
                <p className="py-1 text-center text-xs opacity-60">
                  {new Date(p.date).toLocaleDateString("es-ES")}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      {!photos.length ? (
        <p className="text-sm opacity-60">
          {canUpload
            ? "Sube tu primera foto para empezar a ver tu evolución."
            : "El cliente aún no ha subido fotos de progreso."}
        </p>
      ) : (
        <>
          <p className="text-xs opacity-50">
            Marca dos fotos para compararlas lado a lado.
          </p>
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
            {photos.map((p) => (
              <div
                key={p.id}
                className={`relative overflow-hidden rounded-lg border ${
                  selected.includes(p.id)
                    ? "border-accent ring-2 ring-accent"
                    : "border-border"
                }`}
              >
                <button
                  type="button"
                  onClick={() => toggle(p.id)}
                  className="block w-full"
                >
                  <Foto photo={p} url={urls[p.id] ?? null} />
                </button>
                <p className="bg-background py-0.5 text-center text-xs opacity-60">
                  {new Date(p.date).toLocaleDateString("es-ES")}
                </p>
                {canUpload && (
                  <button
                    type="button"
                    onClick={() => remove(p)}
                    title="Eliminar foto"
                    className="absolute right-1 top-1 rounded-full bg-black/50 px-1.5 text-xs text-white"
                  >
                    <X className="inline h-4 w-4 shrink-0 align-[-3px]" aria-hidden="true" />
                  </button>
                )}
              </div>
            ))}
          </div>
        </>
      )}
    </Panel>
  );
}

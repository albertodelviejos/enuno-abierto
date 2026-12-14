import { videoThumbnail } from "@/lib/media";

/**
 * Miniatura de un ejercicio para las listas y los bloques de una sesión.
 * Si hay vídeo, es un enlace; si no hay imagen, cae a la inicial del nombre para que
 * la fila no baile de altura.
 *
 * Sin hooks a propósito: así vale igual en un componente de servidor y en uno cliente.
 */
export function ExerciseThumb({
  name,
  videoUrl = "",
  thumbnailUrl = "",
  className = "w-16",
}: {
  name: string;
  videoUrl?: string;
  thumbnailUrl?: string;
  className?: string;
}) {
  const src = videoThumbnail(videoUrl, thumbnailUrl);
  const contenido = src ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt=""
      loading="lazy"
      className="h-full w-full object-cover"
    />
  ) : (
    <span className="flex h-full items-center justify-center text-sm opacity-30">
      {name.slice(0, 1).toUpperCase()}
    </span>
  );

  const marco = `${className} aspect-video shrink-0 overflow-hidden rounded-md bg-background`;

  return videoUrl ? (
    <a
      href={videoUrl}
      target="_blank"
      rel="noopener noreferrer"
      title="Ver el vídeo"
      className={`${marco} block`}
    >
      {contenido}
    </a>
  ) : (
    <span className={`${marco} block`}>{contenido}</span>
  );
}

import { createClient } from "@/lib/supabase/server";

// Vídeos formativos que se sirven al cliente el día que toca (RPE, tempo, tutoriales).
// Como el cardio, se asignan desde el día del programa.
export default async function VideosPage() {
  const supabase = await createClient();
  const { data } = await supabase
    .from("video_sessions")
    .select("*")
    .order("title");
  const videos = data ?? [];

  return (
    <div className="space-y-4">
      <p className="text-sm opacity-60">
        {videos.length} vídeo{videos.length !== 1 && "s"} formativo
        {videos.length !== 1 && "s"}. Se le muestran al cliente el día del
        programa en el que los coloques.
      </p>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {videos.map((v) => (
          <a
            key={v.id}
            href={v.url}
            target="_blank"
            rel="noopener noreferrer"
            className="overflow-hidden rounded-xl border border-border bg-surface"
          >
            <span className="block aspect-video bg-background">
              {v.thumbnail_url ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={v.thumbnail_url}
                  alt=""
                  loading="lazy"
                  className="h-full w-full object-cover"
                />
              ) : null}
            </span>
            <span className="block p-3">
              <span className="block text-sm font-medium leading-snug">
                {v.title}
              </span>
              {v.duration_seconds ? (
                <span className="mt-1 block text-xs opacity-50">
                  {Math.round(v.duration_seconds / 60)} min
                </span>
              ) : null}
            </span>
          </a>
        ))}
      </div>
      {!videos.length && (
        <p className="text-sm opacity-60">Aún no hay vídeos formativos.</p>
      )}
    </div>
  );
}

"use client";

import { createClient } from "@/lib/supabase/client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { CommunityPost, Profile } from "@/lib/types";
import { BadgeCheck, Pin, X } from "lucide-react";

const inputCls =
  "w-full rounded-lg border border-border bg-transparent px-3 py-2 text-sm outline-none";

function Media({ url }: { url: string }) {
  if (!url) return null;
  const yt = url.match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?v=|shorts\/))([\w-]{11})/);
  if (yt) {
    return (
      <iframe
        src={`https://www.youtube.com/embed/${yt[1]}`}
        className="mt-2 aspect-video w-full rounded-lg"
        allowFullScreen
      />
    );
  }
  if (/\.(jpe?g|png|gif|webp)(\?|$)/i.test(url)) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={url} alt="" className="mt-2 max-h-80 rounded-lg" />;
  }
  if (/\.(mp4|webm)(\?|$)/i.test(url)) {
    return <video src={url} controls className="mt-2 max-h-80 rounded-lg" />;
  }
  return (
    <a href={url} target="_blank" className="mt-2 block text-sm underline opacity-70">
      {url}
    </a>
  );
}

// COM-01: feed de la comunidad — publica el equipo (verificado), fijar posts
export function CommunityFeed({
  posts,
  team,
  myId,
}: {
  posts: CommunityPost[];
  team: Profile[];
  myId: string;
}) {
  const router = useRouter();
  const [body, setBody] = useState("");
  const [mediaUrl, setMediaUrl] = useState("");

  const author = (id: string) => team.find((t) => t.id === id);

  async function publish(e: React.FormEvent) {
    e.preventDefault();
    await createClient()
      .from("community_posts")
      .insert({ author_id: myId, body, media_url: mediaUrl });
    setBody("");
    setMediaUrl("");
    router.refresh();
  }

  async function togglePin(p: CommunityPost) {
    await createClient()
      .from("community_posts")
      .update({ pinned: !p.pinned })
      .eq("id", p.id);
    router.refresh();
  }

  async function remove(id: string) {
    await createClient().from("community_posts").delete().eq("id", id);
    router.refresh();
  }

  return (
    <section className="space-y-3">
      <div>
        <h2 className="font-medium">Feed</h2>
        <p className="text-sm opacity-60">
          Lo que publiques aquí lo ven los clientes en su app.
        </p>
      </div>

      <form
        onSubmit={publish}
        className="space-y-2 rounded-xl border border-border p-3"
      >
        <textarea
          required
          rows={2}
          placeholder="¿Qué quieres contarle a la comunidad?"
          value={body}
          onChange={(e) => setBody(e.target.value)}
          className={inputCls}
        />
        <div className="flex gap-2">
          <input
            placeholder="Imagen / video / YouTube (URL, opcional)"
            value={mediaUrl}
            onChange={(e) => setMediaUrl(e.target.value)}
            className={`${inputCls} flex-1`}
          />
          <button
            type="submit"
            className="rounded-button bg-action px-3 py-1.5 text-sm font-medium text-action-ink"
          >
            Publicar
          </button>
        </div>
      </form>

      <div className="grid gap-2">
        {posts.map((p) => (
          <div
            key={p.id}
            className="rounded-xl border border-border p-3 text-sm"
          >
            <div className="flex items-center gap-2">
              <span className="font-medium">
                {author(p.author_id)?.full_name || "Equipo"}{" "}
                <span title="Equipo verificado"><BadgeCheck className="inline h-4 w-4 shrink-0 align-[-3px]" aria-hidden="true" /></span>
              </span>
              <span className="flex-1 text-xs opacity-50">
                {new Date(p.created_at).toLocaleString("es-ES", {
                  day: "numeric",
                  month: "short",
                  hour: "2-digit",
                  minute: "2-digit",
                })}
              </span>
              {p.pinned && <span title="Fijado"><Pin className="inline h-4 w-4 shrink-0 align-[-3px]" aria-hidden="true" /></span>}
              <button
                onClick={() => togglePin(p)}
                className="text-xs opacity-40 hover:opacity-100"
              >
                {p.pinned ? "Soltar" : "Fijar"}
              </button>
              <button
                onClick={() => remove(p.id)}
                className="text-xs opacity-40 hover:opacity-100"
              >
                <X className="inline h-4 w-4 shrink-0 align-[-3px]" aria-hidden="true" />
              </button>
            </div>
            <p className="mt-1 whitespace-pre-wrap">{p.body}</p>
            <Media url={p.media_url} />
          </div>
        ))}
        {!posts.length && (
          <p className="text-sm opacity-60">Nada publicado todavía.</p>
        )}
      </div>
    </section>
  );
}

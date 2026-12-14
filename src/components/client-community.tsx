"use client";

import { useState } from "react";
import type { ChatMessage, CommunityPost, Course, CourseLesson } from "@/lib/types";
import { ChatBox } from "@/components/chat-box";
import { BadgeCheck, GraduationCap, Pin } from "lucide-react";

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
    return <img src={url} alt="" className="mt-2 max-h-80 w-full rounded-lg object-cover" />;
  }
  if (/\.(mp4|webm)(\?|$)/i.test(url)) {
    return <video src={url} controls className="mt-2 w-full rounded-lg" />;
  }
  return (
    <a href={url} target="_blank" className="mt-2 block text-sm underline opacity-70">
      {url}
    </a>
  );
}

// COM-01/02 lado cliente: feed + cursos publicados
export function ClientCommunity({
  posts,
  courses,
  lessons,
  chat,
  chatChannel,
  myId,
}: {
  posts: CommunityPost[];
  courses: Course[];
  lessons: CourseLesson[];
  chat: ChatMessage[];
  chatChannel: string | null;
  myId: string;
}) {
  const [tab, setTab] = useState<"feed" | "cursos" | "coach">("feed");
  const [openCourse, setOpenCourse] = useState<string | null>(null);

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">Comunidad</h1>
      <div className="flex gap-1.5 text-sm">
        {(["feed", "cursos", "coach"] as const).map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`rounded-full px-3 py-1 capitalize ${
              tab === t
                ? "bg-action text-action-ink"
                : "border border-border opacity-70"
            }`}
          >
            {t}
          </button>
        ))}
      </div>

      {tab === "feed" && (
        <div className="space-y-2">
          {posts.map((p) => (
            <div
              key={p.id}
              className="rounded-xl border border-border p-3 text-sm"
            >
              <p className="text-xs opacity-50">
                {p.pinned && <Pin className="inline h-4 w-4 shrink-0 align-[-3px]" aria-hidden="true" />}
                Equipo <BadgeCheck className="inline h-4 w-4 shrink-0 align-[-3px]" aria-hidden="true" /> ·{" "}
                {new Date(p.created_at).toLocaleDateString("es-ES", {
                  day: "numeric",
                  month: "short",
                })}
              </p>
              <p className="mt-1 whitespace-pre-wrap">{p.body}</p>
              <Media url={p.media_url} />
            </div>
          ))}
          {!posts.length && (
            <p className="py-8 text-center text-sm opacity-60">
              Aún no hay publicaciones.
            </p>
          )}
        </div>
      )}

      {tab === "coach" && chatChannel && (
        <ChatBox
          channel={chatChannel}
          myId={myId}
          initial={chat}
          placeholder="Escríbele a tu coach…"
        />
      )}

      {tab === "cursos" && (
        <div className="space-y-2">
          {courses.map((c) => {
            const courseLessons = lessons.filter((l) => l.course_id === c.id);
            const sections = [...new Set(courseLessons.map((l) => l.section))];
            return (
              <div
                key={c.id}
                className="rounded-xl border border-border p-3 text-sm"
              >
                <button
                  onClick={() =>
                    setOpenCourse(openCourse === c.id ? null : c.id)
                  }
                  className="flex w-full items-center gap-2 text-left"
                >
                  <span className="flex-1">
                    <span className="font-medium"><GraduationCap className="inline h-4 w-4 shrink-0 align-[-3px]" aria-hidden="true" /> {c.title}</span>
                    {c.description && (
                      <span className="block text-xs opacity-60">
                        {c.description}
                      </span>
                    )}
                  </span>
                  <span>{openCourse === c.id ? "▾" : "▸"}</span>
                </button>
                {openCourse === c.id && (
                  <div className="mt-2 space-y-2 border-t border-border  pt-2">
                    {sections.map((s) => (
                      <div key={s || "_"}>
                        {s && (
                          <p className="text-xs font-medium uppercase tracking-wide opacity-50">
                            {s}
                          </p>
                        )}
                        {courseLessons
                          .filter((l) => l.section === s)
                          .map((l) =>
                            l.video_url ? (
                              <a
                                key={l.id}
                                href={l.video_url}
                                target="_blank"
                                className="block py-1 hover:underline"
                              >
                                ▶ {l.title}
                              </a>
                            ) : (
                              <p key={l.id} className="py-1">
                                • {l.title}
                              </p>
                            )
                          )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
          {!courses.length && (
            <p className="py-8 text-center text-sm opacity-60">
              Aún no hay cursos publicados.
            </p>
          )}
        </div>
      )}
    </div>
  );
}

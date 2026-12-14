"use client";

import { createClient } from "@/lib/supabase/client";
import { mutate } from "@/lib/supabase/must";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { Course, CourseLesson } from "@/lib/types";
import { X } from "lucide-react";

const inputCls =
  "rounded-lg border border-border bg-background px-2 py-1.5 text-sm outline-none";

// COM-02: cursos tipo Skool — curso -> secciones -> lecciones con video
export function CoursesManager({
  courses,
  lessons,
}: {
  courses: Course[];
  lessons: CourseLesson[];
}) {
  const router = useRouter();
  const [open, setOpen] = useState<string | null>(null);
  const [newCourse, setNewCourse] = useState({ title: "", description: "" });
  const [lessonForm, setLessonForm] = useState({
    section: "",
    title: "",
    video_url: "",
  });

  const [error, setError] = useState<string | null>(null);

  const supabase = createClient();

  // Escribe y refresca; si falla, lo dice y deja el formulario como estaba.
  async function run(query: Parameters<typeof mutate>[0]) {
    setError(null);
    const { error } = await mutate(query);
    if (error) {
      setError(error);
      return false;
    }
    router.refresh();
    return true;
  }

  async function addCourse(e: React.FormEvent) {
    e.preventDefault();
    if (await run(supabase.from("courses").insert({ ...newCourse, position: courses.length })))
      setNewCourse({ title: "", description: "" });
  }

  async function addLesson(courseId: string) {
    if (!lessonForm.title.trim()) return;
    const ok = await run(
      supabase.from("course_lessons").insert({
        course_id: courseId,
        ...lessonForm,
        position: lessons.filter((l) => l.course_id === courseId).length,
      })
    );
    if (ok) setLessonForm((f) => ({ ...f, title: "", video_url: "" }));
  }

  async function togglePublished(c: Course) {
    await run(supabase.from("courses").update({ published: !c.published }).eq("id", c.id));
  }

  async function removeCourse(id: string) {
    await run(supabase.from("courses").delete().eq("id", id));
  }

  async function removeLesson(id: string) {
    await run(supabase.from("course_lessons").delete().eq("id", id));
  }

  return (
    <section className="space-y-3">
      <div>
        <h2 className="font-medium">Cursos</h2>
        <p className="text-sm opacity-60">
          Los publicados aparecen en la app del cliente, organizados por
          secciones.
        </p>
      </div>
      {error && <p className="text-sm text-danger">{error}</p>}

      <form onSubmit={addCourse} className="flex flex-wrap gap-2">
        <input
          required
          placeholder="Nuevo curso"
          value={newCourse.title}
          onChange={(e) =>
            setNewCourse((f) => ({ ...f, title: e.target.value }))
          }
          className={`${inputCls} flex-1 min-w-40`}
        />
        <input
          placeholder="Descripción"
          value={newCourse.description}
          onChange={(e) =>
            setNewCourse((f) => ({ ...f, description: e.target.value }))
          }
          className={`${inputCls} flex-1 min-w-40`}
        />
        <button
          type="submit"
          className="rounded-button bg-action px-3 py-1.5 text-sm font-medium text-action-ink"
        >
          Crear
        </button>
      </form>

      <div className="grid gap-2">
        {courses.map((c) => {
          const courseLessons = lessons.filter((l) => l.course_id === c.id);
          const sections = [...new Set(courseLessons.map((l) => l.section))];
          return (
            <div
              key={c.id}
              className="rounded-xl border border-border p-3 text-sm"
            >
              <div className="flex flex-wrap items-center gap-2">
                <button
                  onClick={() => setOpen(open === c.id ? null : c.id)}
                  className="flex-1 text-left font-medium"
                >
                  {c.title}
                  <span className="ml-1 text-xs opacity-50">
                    ({courseLessons.length} lecciones)
                  </span>
                </button>
                <button
                  onClick={() => togglePublished(c)}
                  className={`rounded-full px-2 py-0.5 text-xs ${
                    c.published
                      ? "bg-success-wash border border-success/30 text-success-ink"
                      : "bg-surface opacity-70"
                  }`}
                >
                  {c.published ? "Publicado" : "Borrador"}
                </button>
                <button
                  onClick={() => removeCourse(c.id)}
                  className="text-xs opacity-40 hover:opacity-100"
                >
                  <X className="inline h-4 w-4 shrink-0 align-[-3px]" aria-hidden="true" />
                </button>
              </div>

              {open === c.id && (
                <div className="mt-3 space-y-3 border-t border-border  pt-3">
                  {sections.map((s) => (
                    <div key={s || "_"}>
                      {s && (
                        <p className="mb-1 text-xs font-medium uppercase tracking-wide opacity-50">
                          {s}
                        </p>
                      )}
                      {courseLessons
                        .filter((l) => l.section === s)
                        .map((l) => (
                          <div
                            key={l.id}
                            className="flex items-center gap-2 py-0.5"
                          >
                            <span className="flex-1">▶ {l.title}</span>
                            {l.video_url && (
                              <a
                                href={l.video_url}
                                target="_blank"
                                className="text-xs opacity-60 hover:opacity-100"
                              >
                                Video ↗
                              </a>
                            )}
                            <button
                              onClick={() => removeLesson(l.id)}
                              className="text-xs opacity-40 hover:opacity-100"
                            >
                              <X className="inline h-4 w-4 shrink-0 align-[-3px]" aria-hidden="true" />
                            </button>
                          </div>
                        ))}
                    </div>
                  ))}

                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      placeholder="Sección"
                      value={lessonForm.section}
                      onChange={(e) =>
                        setLessonForm((f) => ({ ...f, section: e.target.value }))
                      }
                      className={`${inputCls} w-32`}
                    />
                    <input
                      placeholder="Título de la lección"
                      value={lessonForm.title}
                      onChange={(e) =>
                        setLessonForm((f) => ({ ...f, title: e.target.value }))
                      }
                      className={`${inputCls} flex-1 min-w-36`}
                    />
                    <input
                      placeholder="Video (URL)"
                      value={lessonForm.video_url}
                      onChange={(e) =>
                        setLessonForm((f) => ({ ...f, video_url: e.target.value }))
                      }
                      className={`${inputCls} flex-1 min-w-36`}
                    />
                    <button
                      onClick={() => addLesson(c.id)}
                      className="rounded-button border border-border px-2.5 py-1 text-xs"
                    >
                      + Lección
                    </button>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}

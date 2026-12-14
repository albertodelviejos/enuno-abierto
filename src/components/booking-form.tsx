"use client";

import { useRouter } from "next/navigation";
import { localDate } from "@/lib/dates";
import { useEffect, useState } from "react";
import { fmtDate, fmtTime } from "@/lib/crm";
import { Turnstile, TURNSTILE_SITE_KEY } from "@/app/agenda/turnstile";

type Slot = { starts_at: string; closer_id: string };

const inputCls =
  "w-full rounded-lg border border-border bg-transparent px-3 py-2 text-sm outline-none";

export function BookingForm({ refCode }: { refCode?: string }) {
  const router = useRouter();
  const [slots, setSlots] = useState<Slot[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [fields, setFields] = useState({
    full_name: "",
    email: "",
    phone: "",
    instagram: "",
    objetivo: "",
    tiempo: "",
    probado: "",
  });
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  // Turnstile (opcional): token del intento actual y key para sacar uno nuevo
  const [captcha, setCaptcha] = useState<string | null>(null);
  const [captchaKey, setCaptchaKey] = useState(0);

  useEffect(() => {
    fetch("/api/agenda/slots")
      // un 429 o un error traen un objeto, no la lista
      .then((r) => (r.ok ? r.json() : []))
      .then((data) => setSlots(Array.isArray(data) ? data : []))
      .catch(() => setSlots([]));
  }, []);

  // un hueco por hora aunque haya varios closers libres
  const uniqueSlots = [...new Map(slots.map((s) => [s.starts_at, s])).values()];
  const byDay = uniqueSlots.reduce<Record<string, Slot[]>>((acc, s) => {
    const day = localDate(s.starts_at);
    (acc[day] ??= []).push(s);
    return acc;
  }, {});

  function set(k: keyof typeof fields) {
    return (
      e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>
    ) => setFields((f) => ({ ...f, [k]: e.target.value }));
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!selected) {
      setError("Elige un hueco para la llamada");
      return;
    }
    if (TURNSTILE_SITE_KEY && !captcha) {
      setError("Completa la verificación antes de confirmar.");
      return;
    }
    setError(null);
    setLoading(true);
    const res = await fetch("/api/agenda/book", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        full_name: fields.full_name,
        email: fields.email,
        phone: fields.phone,
        instagram: fields.instagram,
        form: {
          objetivo: fields.objetivo,
          tiempo: fields.tiempo,
          probado: fields.probado,
        },
        starts_at: selected,
        ref: refCode,
        turnstile_token: captcha,
      }),
    }).catch(() => null);
    setLoading(false);
    if (!res?.ok) {
      // el token ya se gastó en el servidor: otro widget, otro token
      if (TURNSTILE_SITE_KEY) {
        setCaptcha(null);
        setCaptchaKey((k) => k + 1);
      }
      setError(
        res?.status === 409
          ? "Ese hueco ya no está disponible, elige otro."
          : res?.status === 429
            ? "Demasiados intentos de reserva. Prueba de nuevo más tarde."
            : res?.status === 403
              ? "No hemos podido verificar que no eres un robot. Inténtalo otra vez."
              : "No se pudo confirmar la reserva. Revisa los datos."
      );
      return;
    }
    const { id } = await res.json();
    router.push(`/agenda/confirmacion/${id}`);
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <input
          required
          placeholder="Nombre y apellidos"
          maxLength={120}
          value={fields.full_name}
          onChange={set("full_name")}
          className={inputCls}
        />
        <input
          required
          type="email"
          placeholder="Email"
          maxLength={254}
          value={fields.email}
          onChange={set("email")}
          className={inputCls}
        />
        <input
          required
          placeholder="Teléfono (WhatsApp)"
          maxLength={30}
          value={fields.phone}
          onChange={set("phone")}
          className={inputCls}
        />
        <input
          placeholder="Usuario de Instagram (@...)"
          maxLength={100}
          value={fields.instagram}
          onChange={set("instagram")}
          className={inputCls}
        />
      </div>
      <textarea
        required
        placeholder="¿Cuál es tu objetivo? Cuéntanos tu punto de partida"
        maxLength={1000}
        value={fields.objetivo}
        onChange={set("objetivo")}
        rows={3}
        className={inputCls}
      />
      <div className="grid gap-3 sm:grid-cols-2">
        <input
          placeholder="¿Cuánto tiempo llevas intentándolo?"
          maxLength={200}
          value={fields.tiempo}
          onChange={set("tiempo")}
          className={inputCls}
        />
        <input
          placeholder="¿Qué has probado ya?"
          maxLength={200}
          value={fields.probado}
          onChange={set("probado")}
          className={inputCls}
        />
      </div>

      <div className="space-y-3">
        <h2 className="text-lg font-medium">Elige tu hueco</h2>
        {Object.keys(byDay).length === 0 && (
          <p className="text-sm opacity-60">
            No hay huecos disponibles ahora mismo. Vuelve a intentarlo más
            tarde.
          </p>
        )}
        {Object.entries(byDay).map(([day, daySlots]) => (
          <div key={day} className="space-y-1.5">
            <p className="text-sm font-medium capitalize">
              {fmtDate(daySlots[0].starts_at)}
            </p>
            <div className="flex flex-wrap gap-2">
              {daySlots.map((s) => (
                <button
                  key={s.starts_at}
                  type="button"
                  onClick={() => setSelected(s.starts_at)}
                  className={`rounded-button border px-3 py-1.5 text-sm ${
                    selected === s.starts_at
                      ? "border-transparent bg-action text-action-ink"
                      : "border-border hover:bg-hovered"
                  }`}
                >
                  {fmtTime(s.starts_at)}
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>

      {TURNSTILE_SITE_KEY && (
        <Turnstile key={captchaKey} onToken={setCaptcha} />
      )}

      {error && <p className="text-sm text-danger">{error}</p>}
      <button
        type="submit"
        disabled={loading}
        className="w-full rounded-button bg-action py-2.5 text-sm font-medium text-action-ink disabled:opacity-50"
      >
        {loading ? "Confirmando…" : "Confirmar reserva"}
      </button>
    </form>
  );
}

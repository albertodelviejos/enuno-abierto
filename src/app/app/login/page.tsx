"use client";

import { createClient } from "@/lib/supabase/client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { EnunoMark } from "@/components/enuno-mark";

const inputCls =
  "w-full rounded-lg border border-border bg-transparent px-3 py-2 text-sm outline-none";

export default function ClientLoginPage() {
  const router = useRouter();
  const [step, setStep] = useState<"email" | "code">("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function sendCode(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    const { error } = await createClient().auth.signInWithOtp({ email });
    setLoading(false);
    if (error) {
      setError("No se pudo enviar el código. Revisa el email.");
      return;
    }
    setStep("code");
  }

  async function verifyCode(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    const { error } = await createClient().auth.verifyOtp({
      email,
      token: code.trim(),
      type: "email",
    });
    setLoading(false);
    if (error) {
      setError("Código incorrecto o caducado. Inténtalo de nuevo.");
      return;
    }
    router.push("/app");
    router.refresh();
  }

  return (
    <main className="flex flex-1 items-center justify-center p-4">
      <div className="w-full max-w-sm space-y-6">
        <div className="text-center space-y-1">
          <h1 className="flex items-center justify-center gap-2 text-2xl font-semibold">
            <EnunoMark size={26} />
            enuno
          </h1>
          <p className="text-sm opacity-60">Tu entrenamiento, en un sitio</p>
        </div>

        {step === "email" ? (
          <form onSubmit={sendCode} className="space-y-3">
            <input
              type="email"
              required
              placeholder="Tu email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className={inputCls}
            />
            {error && <p className="text-sm text-danger">{error}</p>}
            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-button bg-action py-2 text-sm font-medium text-action-ink disabled:opacity-50"
            >
              {loading ? "Enviando…" : "Enviarme un código"}
            </button>
            <p className="text-center text-xs opacity-50">
              Te mandamos un código de 6 dígitos por email. Sin contraseñas.
            </p>
          </form>
        ) : (
          <form onSubmit={verifyCode} className="space-y-3">
            <p className="text-center text-sm opacity-70">
              Hemos enviado un código a <b>{email}</b>
            </p>
            <input
              inputMode="numeric"
              autoComplete="one-time-code"
              required
              minLength={6}
              maxLength={6}
              placeholder="000000"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              className={`${inputCls} text-center text-2xl tracking-[0.5em]`}
            />
            {error && <p className="text-sm text-danger">{error}</p>}
            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-button bg-action py-2 text-sm font-medium text-action-ink disabled:opacity-50"
            >
              {loading ? "Comprobando…" : "Entrar"}
            </button>
            <button
              type="button"
              onClick={() => setStep("email")}
              className="block w-full text-center text-xs opacity-60 hover:opacity-100"
            >
              Cambiar email o pedir otro código
            </button>
          </form>
        )}
      </div>
    </main>
  );
}

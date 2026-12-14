"use client";

import { createClient } from "@/lib/supabase/client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { EnunoMark } from "@/components/enuno-mark";

// Supabase devuelve estos errores en inglés y sin contexto: el del rate limit
// ("For security purposes, you can only request this after N seconds") es el que
// se come quien intenta darse de alta como coach, porque el mailer de Supabase
// va limitado. Al equipo lo da de alta su admin desde Equipo, no se registra solo.
function mensajeError(raw: string) {
  if (/only request this after/i.test(raw)) {
    return "Demasiados intentos seguidos. Espera un minuto y vuelve a probar. Si te van a dar de alta en un equipo, pide a tu admin que te añada desde Equipo: recibirás el acceso por email.";
  }
  if (/email rate limit/i.test(raw)) {
    return "No hemos podido enviarte el correo ahora mismo. Pide a tu admin que te dé de alta desde Equipo y te llegará el enlace de acceso.";
  }
  if (/invalid login credentials/i.test(raw)) {
    return "Email o contraseña incorrectos.";
  }
  return raw;
}

export default function LoginPage() {
  const router = useRouter();
  const [mode, setMode] = useState<"login" | "signup" | "magic">("login");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setInfo(null);
    setLoading(true);
    const supabase = createClient();

    if (mode === "magic") {
      const { error } = await supabase.auth.signInWithOtp({
        email,
        options: { emailRedirectTo: `${location.origin}/auth/callback` },
      });
      setLoading(false);
      if (error) {
        setError(mensajeError(error.message));
        return;
      }
      setInfo("Enlace enviado. Revisa tu correo y entra desde ahí.");
      return;
    }

    const { error } =
      mode === "login"
        ? await supabase.auth.signInWithPassword({ email, password })
        : await supabase.auth.signUp({
            email,
            password,
            options: { data: { full_name: fullName } },
          });

    setLoading(false);
    if (error) {
      setError(mensajeError(error.message));
      return;
    }
    router.push("/panel");
    router.refresh();
  }

  async function signInWithGoogle() {
    setError(null);
    const supabase = createClient();
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: `${location.origin}/auth/callback` },
    });
    if (error) setError(mensajeError(error.message));
  }

  return (
    <main className="flex flex-1 items-center justify-center p-4">
      <div className="w-full max-w-sm space-y-6">
        <div className="text-center space-y-1">
          <h1 className="flex items-center justify-center gap-2 text-2xl font-semibold">
            <EnunoMark size={26} />
            enuno
          </h1>
          <p className="text-sm opacity-60">
            El negocio al completo en un solo panel
          </p>
        </div>

        <button
          onClick={signInWithGoogle}
          className="w-full rounded-button border border-border py-2 text-sm font-medium hover:bg-hovered"
        >
          Continuar con Google
        </button>

        <div className="flex items-center gap-3 text-xs opacity-40">
          <div className="h-px flex-1 bg-current" />
          o
          <div className="h-px flex-1 bg-current" />
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          {mode === "signup" && (
            <label className="block space-y-1 text-sm">
              <span className="text-xs opacity-60">Nombre completo</span>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full rounded-lg border border-border bg-transparent px-3 py-2 text-sm outline-none"
              />
            </label>
          )}
          <label className="block space-y-1 text-sm">
            <span className="text-xs opacity-60">Email</span>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full rounded-lg border border-border bg-transparent px-3 py-2 text-sm outline-none"
            />
          </label>
          {mode !== "magic" && (
            <label className="block space-y-1 text-sm">
              <span className="text-xs opacity-60">Contraseña</span>
              <input
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full rounded-lg border border-border bg-transparent px-3 py-2 text-sm outline-none"
              />
            </label>
          )}
          {error && <p className="text-sm text-danger">{error}</p>}
          {info && <p className="text-sm text-success">{info}</p>}
          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-button bg-action text-action-ink py-2 text-sm font-medium disabled:opacity-50"
          >
            {loading
              ? "…"
              : mode === "login"
                ? "Entrar"
                : mode === "signup"
                  ? "Crear cuenta"
                  : "Enviarme enlace mágico"}
          </button>
        </form>

        <div className="space-y-1 text-center text-sm">
          <button
            onClick={() => setMode(mode === "login" ? "signup" : "login")}
            className="block w-full opacity-60 hover:opacity-100"
          >
            {mode === "login"
              ? "¿Primera vez? Crea tu cuenta"
              : "¿Ya tienes cuenta? Entra"}
          </button>
          <button
            onClick={() => setMode(mode === "magic" ? "login" : "magic")}
            className="block w-full opacity-60 hover:opacity-100"
          >
            {mode === "magic"
              ? "Prefiero usar contraseña"
              : "Entrar con enlace mágico (sin contraseña)"}
          </button>
        </div>
      </div>
    </main>
  );
}

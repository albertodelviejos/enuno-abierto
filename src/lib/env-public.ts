// Variables NEXT_PUBLIC_*: las únicas que existen también en el navegador. Next las
// incrusta en el bundle AL CONSTRUIR, sustituyendo cada `process.env.NEXT_PUBLIC_…`
// escrito tal cual. Por eso aquí cada una se lee con su nombre literal: un acceso
// dinámico (`process.env[nombre]`) no se incrusta y en el navegador daría undefined.
//
// Sin "server-only": lo importan componentes de cliente, el proxy y el servidor. El
// catálogo completo, con las del servidor y la validación del arranque, está en
// src/lib/env.ts. Un cambio de valor exige volver a construir (redeploy), no basta
// con cambiarla en Vercel.

export class MissingEnvError extends Error {
  readonly variable: string;

  constructor(name: string) {
    super(`Falta la variable de entorno ${name} (ver .env.example)`);
    this.name = "MissingEnvError";
    this.variable = name;
  }
}

// "" cuenta como ausente: es lo que deja una variable creada en Vercel sin valor.
export function requiredEnv(name: string, value: string | undefined): string {
  if (!value) throw new MissingEnvError(name);
  return value;
}

export function optionalEnv(value: string | undefined): string | undefined {
  return value || undefined;
}

export const publicEnv = {
  // Obligatorias: sin ellas no hay cliente de Supabase (proxy, login, panel y /app).
  get supabaseUrl(): string {
    return requiredEnv("NEXT_PUBLIC_SUPABASE_URL", process.env.NEXT_PUBLIC_SUPABASE_URL);
  },
  get supabaseAnonKey(): string {
    return requiredEnv(
      "NEXT_PUBLIC_SUPABASE_ANON_KEY",
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
    );
  },
  // Opcionales: el código comprueba si están y, si no, apaga la función.
  get vapidPublicKey(): string | undefined {
    return optionalEnv(process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY);
  },
  get turnstileSiteKey(): string | undefined {
    return optionalEnv(process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY);
  },
  get metaPixelId(): string | undefined {
    return optionalEnv(process.env.NEXT_PUBLIC_META_PIXEL_ID);
  },
};

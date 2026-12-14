"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { linkType, safeNext } from "./validate";

// El enlace ya no inicia sesión al abrirlo (GET): hay que pulsar «Entrar», y eso
// es un POST de Server Action. Next la rechaza si el Origin no es este mismo host
// (y un POST urlencoded de otra web ni siquiera llega a ejecutarla), así que una
// página ajena ya no puede meter a nadie en otra sesión sin que se entere.
// De paso, los escáneres de correo que abren los enlaces ya no gastan el token.
export async function confirmLink(formData: FormData) {
  const tokenHash = formData.get("token_hash");
  const type = linkType(formData.get("type"));
  const next = safeNext(formData.get("next"));
  if (typeof tokenHash !== "string" || !tokenHash || !type) {
    redirect("/auth/confirm?error=1");
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.verifyOtp({
    type,
    token_hash: tokenHash,
  });
  if (error) redirect("/auth/confirm?error=1");
  redirect(next);
}

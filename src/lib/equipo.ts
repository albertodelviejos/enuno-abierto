import { adminClient } from "@/lib/supabase/admin";
import { getBranding } from "@/lib/branding";
import { sendEmail } from "@/lib/resend";
import { accessEmail } from "@/lib/emails";

// Alta y reenvío de acceso para el equipo (EQP-04). El correo lo mandamos por
// Resend en vez de dejárselo a Supabase: el mailer de GoTrue va limitado ("For
// security purposes, you can only request this after N seconds") y tumbaba el
// alta de coaches.

// Enlace mágico de un solo uso hacia /auth/confirm (mismo mecanismo que el
// acceso de soporte de /ops). Devuelve null si GoTrue no lo genera.
export async function accessLink(origin: string, email: string) {
  const { data, error } = await adminClient().auth.admin.generateLink({
    type: "magiclink",
    email,
  });
  const tokenHash = data?.properties?.hashed_token;
  if (error || !tokenHash) return null;
  return `${origin}/auth/confirm?token_hash=${encodeURIComponent(tokenHash)}&type=magiclink&next=/panel`;
}

export async function sendAccessEmail(
  email: string,
  fullName: string,
  link: string
) {
  const brand = await getBranding();
  const { subject, html } = accessEmail({ fullName, brandName: brand.name, link });
  return sendEmail(email, subject, html);
}

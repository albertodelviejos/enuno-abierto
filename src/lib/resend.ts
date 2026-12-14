// Envío de email transaccional vía Resend (mismo remitente que el cron de
// recordatorios). Best effort: devuelve false si no hay clave o falla.
export async function sendEmail(
  to: string,
  subject: string,
  html: string
): Promise<boolean> {
  if (!process.env.RESEND_API_KEY || !to) return false;
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: "EnUno <enuno@entellya.com>",
      to: [to],
      subject,
      html,
    }),
  });
  return res.ok;
}

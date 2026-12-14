import { timingSafeEqual } from "node:crypto";

// Autoriza las llamadas de Vercel Cron (Authorization: Bearer <CRON_SECRET>).
// Falla cerrado: antes se comparaba con `Bearer ${process.env.CRON_SECRET}`, y si la
// variable faltaba (en Preview, por ejemplo) bastaba con mandar "Bearer undefined".
export function isCronRequest(request: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const got = Buffer.from(request.headers.get("authorization") ?? "");
  const want = Buffer.from(`Bearer ${secret}`);
  return got.length === want.length && timingSafeEqual(got, want);
}

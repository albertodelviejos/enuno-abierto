import type { Metadata } from "next";
import Link from "next/link";
import { EnunoMark } from "@/components/enuno-mark";
import { createClient } from "@/lib/supabase/server";
import { confirmLink } from "./actions";
import { linkType, safeNext } from "./validate";

// El token va en la URL: que no viaje en el Referer ni acabe indexado
export const metadata: Metadata = {
  title: "Entrar · EnUno",
  referrer: "no-referrer",
  robots: { index: false, follow: false },
};

function one(value: string | string[] | undefined) {
  return typeof value === "string" ? value : undefined;
}

// Enlaces de acceso de un solo uso (equipo y soporte desde /ops). Abrirlo solo
// muestra esta página; la sesión empieza al pulsar «Entrar» (ver actions.ts).
// No se liga a una cookie del navegador que lo pidió porque aquí nunca es el
// mismo: el enlace de equipo lo genera el admin y se abre donde sea (a menudo
// en el móvil), y el de soporte nace en el host de /ops.
export default async function ConfirmPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const tokenHash = one(params.token_hash);
  const type = linkType(one(params.type) ?? null);
  const next = safeNext(one(params.next));
  const valid = !params.error && !!tokenHash && !!type;

  let currentEmail: string | null = null;
  if (valid) {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    currentEmail = user ? (user.email ?? "otra cuenta") : null;
  }

  return (
    <main className="flex flex-1 items-center justify-center p-4">
      <div className="w-full max-w-sm space-y-6">
        <h1 className="flex items-center justify-center gap-2 text-2xl font-semibold">
          <EnunoMark size={26} />
          enuno
        </h1>

        {valid ? (
          <form action={confirmLink} className="space-y-3">
            <input type="hidden" name="token_hash" value={tokenHash} />
            <input type="hidden" name="type" value={type} />
            <input type="hidden" name="next" value={next} />
            <p className="text-center text-sm opacity-70">
              Pulsa para entrar con tu enlace de acceso.
            </p>
            {/* Quien ya tiene sesión es justo a quien un enlace ajeno podría
                cambiar de cuenta sin que se diera cuenta: se lo decimos. */}
            {currentEmail && (
              <p className="rounded-lg bg-warning-wash p-3 text-sm text-warning-ink">
                Ahora tienes la sesión abierta como <b>{currentEmail}</b>. Si
                continúas, se cambiará por la cuenta de este enlace. Si no lo has
                pedido tú, no sigas.
              </p>
            )}
            <button
              type="submit"
              className="w-full rounded-button bg-action py-2 text-sm font-medium text-action-ink"
            >
              Entrar
            </button>
          </form>
        ) : (
          <div className="space-y-3 text-center text-sm">
            <p className="font-medium">El enlace no es válido o ya ha caducado.</p>
            <p className="opacity-60">
              Los enlaces de acceso sirven una sola vez. Pide a tu admin que te
              reenvíe uno desde Equipo, o entra con tu email.
            </p>
            <Link
              href="/login"
              className="inline-block rounded-button border border-border px-4 py-2 font-medium hover:bg-hovered"
            >
              Ir al inicio de sesión
            </Link>
          </div>
        )}
      </div>
    </main>
  );
}

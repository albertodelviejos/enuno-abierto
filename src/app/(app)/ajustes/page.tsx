import { createClient } from "@/lib/supabase/server";
import { requireStaff } from "@/lib/auth";
import { must } from "@/lib/supabase/must";
import { adminClient } from "@/lib/supabase/admin";
import { ProfileForm } from "@/components/profile-form";
import { CalendlyConnect } from "@/components/calendly-connect";
import { BrandingForm, type Brand } from "@/components/branding-form";
import { StripeConnectForm } from "@/components/stripe-connect-form";
import { accountUrlById } from "@/lib/account-url-server";

export default async function AjustesPage({
  searchParams,
}: {
  searchParams: Promise<{ google?: string }>;
}) {
  const { google } = await searchParams;
  // requireStaff() lee el perfil con must(): con uno vacío el formulario guardaría campos
  // en blanco. Y un «no conectado» falso invita a reconectar Google, Calendly o Stripe.
  const { user, profile } = await requireStaff();
  const supabase = await createClient();
  const [googleResult, landingResult] = await Promise.all([
    supabase.from("google_tokens").select("email").eq("user_id", user.id).maybeSingle(),
    supabase.from("landing_config").select("data").maybeSingle(),
  ]);
  const googleToken = must(googleResult, "ajustes google_tokens");
  const landing = must(landingResult, "ajustes landing_config");
  const landingData = (landing?.data as Record<string, unknown>) ?? {};
  const isAdmin = profile.role === "admin";
  const accountId = profile.account_id;

  // la tabla es solo service role (guarda la clave de firma); aquí solo estado
  const calendly =
    isAdmin && accountId
      ? must(
          await adminClient()
            .from("calendly_settings")
            .select("connected_email")
            .eq("account_id", accountId)
            .maybeSingle(),
          "ajustes calendly_settings"
        )
      : null;

  // Stripe del account (service role): solo si está conectado + URL del webhook a pegar
  const stripeSecret =
    isAdmin && accountId
      ? must(
          await adminClient()
            .from("account_secrets")
            .select("stripe_secret_key")
            .eq("account_id", accountId)
            .maybeSingle(),
          "ajustes account_secrets"
        )
      : null;
  // en el host del negocio, no en el de la petición (un preview, enuno.vercel.app…)
  const stripeWebhookUrl =
    isAdmin && accountId
      ? await accountUrlById(accountId, `/api/stripe/webhook/${accountId}`)
      : "";

  return (
    <div className="space-y-8 max-w-md">
      <div className="space-y-4">
        <h1 className="text-xl font-semibold">Ajustes</h1>
        <ProfileForm profile={profile} email={user.email ?? ""} />
      </div>

      <section className="space-y-3">
        <h2 className="text-lg font-medium">Integraciones</h2>
        {google === "ok" && (
          <p className="text-sm text-success">Google Calendar conectado ✓</p>
        )}
        {google === "error" && (
          <p className="text-sm text-danger">
            No se pudo conectar Google Calendar. Inténtalo de nuevo.
          </p>
        )}
        <div className="flex items-center justify-between rounded-xl border border-border p-4 text-sm">
          <div>
            <p className="font-medium">Google Calendar</p>
            <p className="opacity-60">
              {googleToken
                ? `Conectado como ${googleToken.email}`
                : "Filtra tus huecos por tu calendario real y genera el enlace de Meet en cada cita."}
            </p>
            {/* A quién se cuelga el calendario, a la vista antes de pulsar: tras un
                login CSRF, aquí se vería el usuario del atacante. */}
            <p className="mt-1 text-xs opacity-60">
              Se vincula a tu usuario {user.email}
            </p>
          </div>
          {/* POST y no un enlace: la conexión solo arranca pulsando aquí */}
          <form method="post" action="/api/google/connect">
            <button
              type="submit"
              className="rounded-button bg-action px-3 py-1.5 font-medium text-action-ink whitespace-nowrap"
            >
              {googleToken ? "Reconectar" : "Conectar"}
            </button>
          </form>
        </div>
        {isAdmin && (
          <CalendlyConnect
            connectedEmail={calendly?.connected_email ?? null}
          />
        )}
        {isAdmin && (
          <StripeConnectForm
            configured={!!stripeSecret?.stripe_secret_key}
            webhookUrl={stripeWebhookUrl}
          />
        )}
      </section>


      {isAdmin && (
        <>
          <BrandingForm
            data={landingData}
            brand={(landingData.brand as Brand) ?? {}}
          />
        </>
      )}
    </div>
  );
}

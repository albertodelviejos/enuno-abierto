// Pegamento entre las rutas del webhook y lib/billing con las dependencias reales.
import { NextResponse, type NextRequest } from "next/server";
import { adminClient } from "@/lib/supabase/admin";
import { sendEmail } from "@/lib/resend";
import { cancelSubscription } from "@/lib/stripe";
import { supabaseBillingStore } from "./supabase-store";
import { receiveStripeWebhook } from "./webhook";

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function stripeWebhookResponse(
  request: NextRequest,
  accountId: string,
  secret: string,
  admin: ReturnType<typeof adminClient> = adminClient()
) {
  const payload = await request.text();
  const result = await receiveStripeWebhook(
    {
      payload,
      signature: request.headers.get("stripe-signature"),
      secret,
      accountId,
    },
    {
      store: supabaseBillingStore(admin),
      cancelSubscription,
      sendEmail,
      log: (message) => console.error(message),
    }
  );
  return NextResponse.json(result.body, { status: result.status });
}

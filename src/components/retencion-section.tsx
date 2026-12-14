import { createClient } from "@/lib/supabase/server";
import type { Client } from "@/lib/types";
import {
  CLIENT_STATUS_LABELS,
  HEALTH_CHIP,
  HEALTH_DOT,
  HEALTH_LABELS,
  healthAxes,
} from "@/lib/crm";
import { HealthOverrideControl } from "@/components/health-override";
import Link from "next/link";
import { Briefcase, CreditCard, Hand, LifeBuoy } from "lucide-react";
import { Panel } from "@/components/panel";


// Fase 5 (RET): bloque de retención en la ficha del cliente — motivo
// detallado del riesgo, impago abierto (dunning) y referidos. Componente
// propio para integrarse en la ficha con un cambio mínimo aditivo.
export async function RetencionSection({ client }: { client: Client }) {
  const supabase = await createClient();

  const [{ data: failures }, { data: referrer }, { data: referred }] =
    await Promise.all([
      supabase
        .from("payment_failures")
        .select("*")
        .eq("client_id", client.id)
        .is("resolved_at", null)
        .order("created_at", { ascending: false })
        .limit(1),
      client.referred_by
        ? supabase
            .from("clients")
            .select("id, full_name")
            .eq("id", client.referred_by)
            .maybeSingle()
        : Promise.resolve({ data: null }),
      supabase
        .from("clients")
        .select("id, full_name, status")
        .eq("referred_by", client.id)
        .is("archived_at", null)
        .order("created_at", { ascending: false }),
    ]);

  const failure = (failures ?? [])[0];
  // el impago ya tiene su propio bloque, con reintento y enlace de pago
  const comercial = client.commercial_flags.filter(
    (f) => !f.startsWith("Impago")
  );
  const referredList =
    referred ??
    [];

  return (
    <Panel icon={LifeBuoy} title="Retención" bodyClassName="space-y-3">

      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`size-3 rounded-full ${HEALTH_DOT[client.health_level]}`}
          />
          <p className="text-sm font-medium">
            {HEALTH_LABELS[client.health_level]}
          </p>
          {client.health_override && (
            <span
              title={`Puesto a mano: ${client.health_override_reason}`}
              className="rounded-full border border-border px-2 py-0.5 text-xs opacity-70"
            >
              <Hand className="inline h-4 w-4 shrink-0 align-[-3px]" aria-hidden="true" /> Editado
            </span>
          )}
          {client.risk_checked_at && (
            <span className="text-xs opacity-50">
              evaluado el{" "}
              {new Date(client.risk_checked_at).toLocaleDateString("es-ES")}
            </span>
          )}
        </div>

        <HealthOverrideControl client={client} />

        {/* el color del cliente es el peor de los tres ejes; los grises no cuentan */}
        <div className="grid gap-1.5 sm:grid-cols-3">
          {healthAxes(client.health_detail).map((a) => (
            <div key={a.key} className="rounded-lg border border-border px-3 py-2">
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-xs opacity-60">
                  <span className={`size-2 rounded-full ${HEALTH_DOT[a.level]}`} />
                  {a.label}
                </span>
                <b className="text-sm">{a.display}</b>
              </div>
              <p className="mt-0.5 text-xs opacity-50">{a.detail}</p>
            </div>
          ))}
        </div>

        {client.risk_reasons.length > 0 && (
          // estas razones las escribe el cálculo, así que se tiñen con SU color, no
          // con el del cliente: con un override en verde, un "adherencia baja" sobre
          // fondo verde se lee como lo contrario de lo que dice
          <div
            className={`rounded-lg px-3 py-2 text-sm ${
              HEALTH_CHIP[client.health_detail.auto_level ?? client.health_level]
            }`}
          >
            {client.risk_reasons.map((r) => (
              <p key={r}>· {r}</p>
            ))}
          </div>
        )}
      </div>

      {comercial.length > 0 && (
        <div className="rounded-lg border border-warning/30 bg-warning-wash px-3 py-2 text-sm text-warning-ink">
          <p className="font-medium"><Briefcase className="inline h-4 w-4 shrink-0 align-[-3px]" aria-hidden="true" /> Aviso comercial</p>
          {comercial.map((f) => (
            <p key={f}>· {f}</p>
          ))}
        </div>
      )}

      {(failure || client.payment_failed_at) && (
        <div className="rounded-lg border border-danger/30 bg-danger-wash px-3 py-2 text-sm text-danger-ink">
          <p className="font-medium"><CreditCard className="inline h-4 w-4 shrink-0 align-[-3px]" aria-hidden="true" /> Impago de suscripción</p>
          {failure ? (
            <p>
              Cobro fallido (intento {failure.attempt})
              {failure.next_retry_at &&
                ` · Stripe reintenta el ${new Date(
                  failure.next_retry_at
                ).toLocaleDateString("es-ES")}`}
            </p>
          ) : (
            <p>El último cobro automático falló; Stripe está reintentando</p>
          )}
          {failure?.hosted_invoice_url && (
            <a
              href={failure.hosted_invoice_url}
              target="_blank"
              className="underline"
            >
              Enlace de pago para el cliente
            </a>
          )}
        </div>
      )}

      <div className="text-sm">
        <p className="text-xs opacity-60">
          Código de referido: <b>{client.referral_code}</b>
        </p>
        {referrer && (
          <p className="mt-1">
            Referido por{" "}
            <Link href={`/clientes/${referrer.id}`} className="underline">
              {referrer.full_name}
            </Link>
          </p>
        )}
        {referredList.length > 0 && (
          <div className="mt-1">
            <p>Ha referido a:</p>
            {referredList.map((r) => (
              <p key={r.id} className="opacity-80">
                ·{" "}
                <Link href={`/clientes/${r.id}`} className="underline">
                  {r.full_name}
                </Link>{" "}
                ({CLIENT_STATUS_LABELS[r.status]})
              </p>
            ))}
          </div>
        )}
      </div>
    </Panel>
  );
}

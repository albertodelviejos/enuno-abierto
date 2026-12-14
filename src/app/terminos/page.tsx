import type { Metadata } from "next";
import Link from "next/link";
import { MarketingScripts } from "@/components/marketing-scripts";

export const metadata: Metadata = {
  title: "Condiciones del Servicio — EnUno",
  description: "Condiciones de uso de la plataforma EnUno.",
  alternates: { canonical: "/terminos" },
};

const CONTACT_EMAIL = "albertodelviejo@flutterlabapps.com";

export default function TerminosPage() {
  return (
    <main className="mx-auto max-w-3xl px-4 py-16">
      <MarketingScripts />
      <p className="text-sm font-medium text-accent">EnUno</p>
      <h1 className="mt-2 text-3xl font-semibold sm:text-4xl">
        Condiciones del Servicio
      </h1>
      <p className="mt-2 text-sm opacity-60">
        Última actualización: 16 de julio de 2026
      </p>

      <div className="mt-10 space-y-8 text-sm leading-relaxed opacity-80">
        <section className="space-y-3">
          <h2 className="text-lg font-semibold opacity-100">1. El servicio</h2>
          <p>
            EnUno es una plataforma de gestión todo-en-uno para entrenadores,
            fisioterapeutas y nutricionistas: CRM, programas de entrenamiento,
            agendado, pagos, comunidad y métricas. Cada negocio opera sobre una
            instancia propia.
          </p>
        </section>

        <section className="space-y-3">
          <h2 className="text-lg font-semibold opacity-100">2. Cuentas</h2>
          <p>
            Eres responsable de la actividad realizada con tu cuenta y de
            mantener la confidencialidad de tus credenciales. Los accesos de
            clientes finales se gestionan mediante códigos de un solo uso
            enviados por email.
          </p>
        </section>

        <section className="space-y-3">
          <h2 className="text-lg font-semibold opacity-100">
            3. Uso aceptable
          </h2>
          <p>
            No puedes usar EnUno para actividades ilegales, para enviar spam ni
            para vulnerar derechos de terceros. Los datos de tus clientes que
            registres en la plataforma son responsabilidad tuya como negocio;
            EnUno actúa como encargado del tratamiento.
          </p>
        </section>

        <section className="space-y-3">
          <h2 className="text-lg font-semibold opacity-100">
            4. Integraciones de terceros
          </h2>
          <p>
            EnUno se integra con servicios de terceros como Stripe (pagos) y
            Google Calendar (agendado). El uso de cada integración está sujeto a
            las condiciones del tercero correspondiente y a nuestra{" "}
            <Link href="/privacidad" className="text-accent underline">
              Política de Privacidad
            </Link>
            . Puedes desactivar las integraciones en cualquier momento.
          </p>
        </section>

        <section className="space-y-3">
          <h2 className="text-lg font-semibold opacity-100">
            5. Pagos y facturación
          </h2>
          <p>
            Los cobros a tus clientes se procesan a través de tu propia cuenta
            de Stripe. Las condiciones económicas del servicio EnUno se acuerdan
            con cada negocio en su contrato correspondiente.
          </p>
        </section>

        <section className="space-y-3">
          <h2 className="text-lg font-semibold opacity-100">
            6. Disponibilidad y responsabilidad
          </h2>
          <p>
            Trabajamos para ofrecer el servicio con la máxima disponibilidad,
            pero no garantizamos que esté libre de interrupciones. En la medida
            permitida por la ley, EnUno no será responsable de daños indirectos
            derivados del uso del servicio.
          </p>
        </section>

        <section className="space-y-3">
          <h2 className="text-lg font-semibold opacity-100">7. Terminación</h2>
          <p>
            Puedes dejar de usar el servicio en cualquier momento y solicitar la
            eliminación de tus datos según lo descrito en la{" "}
            <Link href="/privacidad" className="text-accent underline">
              Política de Privacidad
            </Link>
            . Podremos suspender cuentas que incumplan estas condiciones.
          </p>
        </section>

        <section className="space-y-3">
          <h2 className="text-lg font-semibold opacity-100">
            8. Ley aplicable y contacto
          </h2>
          <p>
            Estas condiciones se rigen por la legislación española. Para
            cualquier duda escríbenos a{" "}
            <a
              href={`mailto:${CONTACT_EMAIL}`}
              className="text-accent underline"
            >
              {CONTACT_EMAIL}
            </a>
            .
          </p>
        </section>
      </div>

      <p className="mt-12 text-sm">
        <Link href="/" className="text-accent underline">
          ← Volver a EnUno
        </Link>
      </p>
    </main>
  );
}

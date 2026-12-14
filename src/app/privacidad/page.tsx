import type { Metadata } from "next";
import Link from "next/link";
import { MarketingScripts } from "@/components/marketing-scripts";

export const metadata: Metadata = {
  title: "Política de Privacidad — EnUno",
  description:
    "Cómo EnUno recoge, usa y protege tus datos, incluidos los datos de Google Calendar.",
  alternates: { canonical: "/privacidad" },
};

const CONTACT_EMAIL = "albertodelviejo@flutterlabapps.com";

export default function PrivacidadPage() {
  return (
    <main className="mx-auto max-w-3xl px-4 py-16">
      <MarketingScripts />
      <p className="text-sm font-medium text-accent">EnUno</p>
      <h1 className="mt-2 text-3xl font-semibold sm:text-4xl">
        Política de Privacidad
      </h1>
      <p className="mt-2 text-sm opacity-60">
        Última actualización: 3 de agosto de 2026
      </p>

      <div className="mt-10 space-y-8 text-sm leading-relaxed opacity-80">
        <section className="space-y-3">
          <h2 className="text-lg font-semibold opacity-100">1. Responsable</h2>
          <p>
            EnUno (&laquo;nosotros&raquo;) es la plataforma de gestión para
            entrenadores, fisioterapeutas y nutricionistas disponible en{" "}
            <a href="https://enuno.app" className="text-accent underline">
              enuno.app
            </a>
            . Para cualquier cuestión relacionada con esta política puedes
            escribirnos a{" "}
            <a
              href={`mailto:${CONTACT_EMAIL}`}
              className="text-accent underline"
            >
              {CONTACT_EMAIL}
            </a>
            .
          </p>
        </section>

        <section className="space-y-3">
          <h2 className="text-lg font-semibold opacity-100">
            2. Datos que recogemos
          </h2>
          <ul className="list-disc space-y-2 pl-5">
            <li>
              <strong>Datos de cuenta:</strong> nombre, email y rol dentro del
              negocio que usa EnUno.
            </li>
            <li>
              <strong>Datos operativos del negocio:</strong> clientes, leads,
              programas de entrenamiento, citas, pagos y facturas que el propio
              negocio registra en la plataforma.
            </li>
            <li>
              <strong>Datos de uso:</strong> registros técnicos necesarios para
              operar y proteger el servicio.
            </li>
          </ul>
        </section>

        <section className="space-y-3">
          <h2 className="text-lg font-semibold opacity-100">
            3. Datos de Google (Google Calendar)
          </h2>
          <p>
            Si decides vincular tu cuenta de Google, EnUno solicita acceso a los
            siguientes ámbitos de la API de Google Calendar:
          </p>
          <ul className="list-disc space-y-2 pl-5">
            <li>
              <strong>Disponibilidad (free/busy):</strong> consultamos tus
              huecos ocupados para mostrar únicamente disponibilidad real en tu
              página de agendado. No leemos el contenido de tus eventos.
            </li>
            <li>
              <strong>Creación de eventos:</strong> creamos el evento de la cita
              en tu calendario, con el enlace de Google Meet, cuando alguien
              reserva contigo.
            </li>
          </ul>
          <p>
            Los tokens de acceso se almacenan cifrados y solo se usan para las
            dos funciones anteriores. Nunca vendemos tus datos de Google ni los
            usamos para publicidad, y ningún humano los lee salvo que lo
            autorices expresamente para soporte, sea necesario por seguridad o
            lo exija la ley.
          </p>
          <p>
            El uso que EnUno hace de la información recibida de las APIs de
            Google se adhiere a la{" "}
            <a
              href="https://developers.google.com/terms/api-services-user-data-policy"
              className="text-accent underline"
            >
              Política de Datos de Usuario de los Servicios API de Google
            </a>
            , incluidos los requisitos de Uso Limitado (Limited Use).
          </p>
          <p>
            Puedes revocar el acceso en cualquier momento desde los ajustes de
            EnUno o desde{" "}
            <a
              href="https://myaccount.google.com/permissions"
              className="text-accent underline"
            >
              los permisos de tu cuenta de Google
            </a>
            . Al revocarlo, eliminamos los tokens asociados.
          </p>
        </section>

        <section className="space-y-3">
          <h2 className="text-lg font-semibold opacity-100">
            4. Finalidad y base legal
          </h2>
          <p>
            Tratamos los datos para prestar el servicio contratado (ejecución de
            contrato), cumplir obligaciones legales y, con tu consentimiento,
            para las integraciones que actives (como Google Calendar). No
            vendemos datos personales a terceros.
          </p>
        </section>

        <section className="space-y-3">
          <h2 className="text-lg font-semibold opacity-100">
            5. Dónde se almacenan los datos
          </h2>
          <p>
            Cada negocio tiene su propia instancia con base de datos en Supabase
            (región UE) y despliegue en Vercel. Aplicamos permisos por rol y
            medidas técnicas y organizativas conformes al RGPD, incluyendo el
            tratamiento de datos de salud cuando el negocio los registra.
          </p>
        </section>

        <section className="space-y-3">
          <h2 className="text-lg font-semibold opacity-100">
            6. Conservación y eliminación
          </h2>
          <p>
            Conservamos los datos mientras exista la relación contractual con el
            negocio. Puedes solicitar la eliminación de tu cuenta y de tus datos
            escribiendo a{" "}
            <a
              href={`mailto:${CONTACT_EMAIL}`}
              className="text-accent underline"
            >
              {CONTACT_EMAIL}
            </a>
            ; los eliminaremos en un plazo máximo de 30 días salvo obligación
            legal de conservación. Los pasos, y el detalle de qué se borra y qué
            se conserva, están en{" "}
            <Link href="/borrar-datos" className="text-accent underline">
              Eliminar tu cuenta y tus datos
            </Link>
            .
          </p>
        </section>

        {/* Apple y Google exigen que la política cubra explícitamente la app móvil y
            declare qué recoge. Va aquí y no en una página aparte porque dos políticas que
            se contradicen es peor que una. */}
        <section className="space-y-3">
          <h2 className="text-lg font-semibold opacity-100">
            7. La app móvil (enuno para clientes)
          </h2>
          <p>
            La app <strong>enuno</strong> para iOS y Android es la versión para
            clientes: la usa quien entrena con un profesional dado de alta en la
            plataforma. Trata los mismos datos descritos arriba, con estas
            particularidades:
          </p>
          <ul className="ml-5 list-disc space-y-2">
            <li>
              <strong>Identificación.</strong> Se entra con el email y un código
              de seis dígitos. No se usan contraseñas ni se accede a tu agenda
              de contactos.
            </li>
            <li>
              <strong>Datos de entrenamiento y salud.</strong> Series, pesos,
              repeticiones, sensaciones, medidas corporales y seguimiento de
              comidas. Los introduces tú o tu profesional, y solo son visibles
              para ti y para el equipo del profesional con el que entrenas.
            </li>
            <li>
              <strong>Guardado en el propio móvil.</strong> Para que la app
              funcione sin cobertura, tu plan y las series que registras se
              guardan en el dispositivo. Se borran al cerrar sesión.
            </li>
            <li>
              <strong>No hay publicidad ni rastreo.</strong> La app no incluye
              redes publicitarias, ni identificadores de seguimiento, ni
              analítica de terceros, y no vende ni cede datos a nadie.
            </li>
            <li>
              <strong>Permisos.</strong> Solo se piden cuando hacen falta para
              una función que tú inicias, y puedes negarlos y seguir usando el
              resto de la app.
            </li>
          </ul>
          <p>
            Puedes pedir la eliminación de tu cuenta y de tus datos escribiendo
            a{" "}
            <a
              href={`mailto:${CONTACT_EMAIL}`}
              className="text-accent underline"
            >
              {CONTACT_EMAIL}
            </a>
            ; se atiende en un máximo de 30 días.
          </p>
        </section>

        <section className="space-y-3">
          <h2 className="text-lg font-semibold opacity-100">8. Tus derechos</h2>
          <p>
            Puedes ejercer tus derechos de acceso, rectificación, supresión,
            oposición, limitación y portabilidad escribiendo a{" "}
            <a
              href={`mailto:${CONTACT_EMAIL}`}
              className="text-accent underline"
            >
              {CONTACT_EMAIL}
            </a>
            . También puedes reclamar ante la Agencia Española de Protección de
            Datos (aepd.es).
          </p>
        </section>

        <section className="space-y-3">
          <h2 className="text-lg font-semibold opacity-100">9. Cambios</h2>
          <p>
            Si modificamos esta política lo anunciaremos en esta página. El uso
            continuado del servicio tras un cambio implica su aceptación.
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

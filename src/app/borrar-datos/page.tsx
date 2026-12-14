import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Eliminar tu cuenta y tus datos — enuno",
  description:
    "Cómo pedir que eliminemos tu cuenta de la app enuno y los datos asociados: qué se borra, qué se conserva y en cuánto tiempo.",
};

// Google Play exige una URL pública de borrado de cuenta para cualquier app que permita
// crear cuenta, y la valida contra tres requisitos concretos: que nombre la app o al
// desarrollador, que enseñe los pasos, y que diga qué se borra y qué se conserva. Esta
// página existe para eso, así que si se reescribe hay que mantener las tres cosas.
const CONTACT_EMAIL = "albertodelviejo@flutterlabapps.com";

const ASUNTO = encodeURIComponent("Eliminar mi cuenta de enuno");
const CUERPO = encodeURIComponent(
  "Hola:\n\nQuiero que eliminéis mi cuenta de la app enuno y los datos asociados.\n\n" +
    "Email con el que entro en la app: \nNombre de mi entrenador o negocio: \n\nGracias.",
);

export default function BorrarDatosPage() {
  return (
    <main className="mx-auto max-w-3xl px-4 py-16">
      <p className="text-sm font-medium text-accent">enuno</p>
      <h1 className="mt-2 text-3xl font-semibold sm:text-4xl">
        Eliminar tu cuenta y tus datos
      </h1>
      <p className="mt-2 text-sm opacity-60">
        Última actualización: 4 de agosto de 2026
      </p>

      <div className="mt-10 space-y-8 text-sm leading-relaxed opacity-80">
        <section className="space-y-3">
          <p>
            Esta página explica cómo pedir que eliminemos tu cuenta de{" "}
            <strong>enuno</strong>, la app para clientes de entrenadores,
            fisioterapeutas y nutricionistas que usan la plataforma{" "}
            <a href="https://enuno.app" className="text-accent underline">
              enuno.app
            </a>
            .
          </p>
        </section>

        <section className="space-y-3">
          <h2 className="text-lg font-semibold opacity-100">
            Cómo pedirlo
          </h2>
          <ol className="list-decimal space-y-2 pl-5">
            <li>
              Escríbenos a{" "}
              <a
                href={`mailto:${CONTACT_EMAIL}?subject=${ASUNTO}&body=${CUERPO}`}
                className="text-accent underline"
              >
                {CONTACT_EMAIL}
              </a>{" "}
              <strong>desde el mismo email con el que entras en la app</strong>.
              Es la forma de comprobar que la cuenta es tuya.
            </li>
            <li>
              Dinos si quieres eliminar <strong>toda la cuenta</strong> o solo{" "}
              <strong>parte de tus datos</strong> (por ejemplo, únicamente las
              fotos de progreso).
            </li>
            <li>
              Te confirmamos por email cuando esté hecho. Como muy tarde, en{" "}
              <strong>30 días</strong> desde tu solicitud.
            </li>
          </ol>
          <p>
            También puedes iniciar la solicitud desde la propia app, en{" "}
            <strong>Perfil → Eliminar mi cuenta</strong>.
          </p>
        </section>

        <section className="space-y-3">
          <h2 className="text-lg font-semibold opacity-100">Qué se elimina</h2>
          <ul className="list-disc space-y-2 pl-5">
            <li>El acceso a la app y el email asociado a tu cuenta.</li>
            <li>
              Tu ficha de cliente: nombre, teléfono y datos de facturación que
              hubieras rellenado.
            </li>
            <li>
              Tus entrenamientos y todo lo que hayas registrado en ellos: series,
              repeticiones, pesos y sensaciones.
            </li>
            <li>Tus medidas corporales y su histórico.</li>
            <li>Tus fotos de progreso.</li>
            <li>
              Tu plan de nutrición y el seguimiento de comidas que hayas marcado.
            </li>
            <li>
              Los mensajes del chat con tu profesional, y los archivos que
              hubieras enviado.
            </li>
            <li>
              El identificador del dispositivo que usamos para mandarte avisos.
            </li>
          </ul>
        </section>

        <section className="space-y-3">
          <h2 className="text-lg font-semibold opacity-100">
            Qué se conserva, y por qué
          </h2>
          <p>
            Solo lo que la ley obliga a guardar: las{" "}
            <strong>facturas y justificantes de pago</strong>, cuando existan,
            porque la normativa fiscal y mercantil española exige a tu
            profesional conservarlos hasta <strong>seis años</strong> desde su
            emisión. Esos documentos contienen los datos de facturación y el
            importe, y no incluyen tus entrenamientos, tus medidas, tus fotos ni
            tus mensajes.
          </p>
          <p>
            Pasado ese plazo también se eliminan. No conservamos nada más
            &laquo;por si acaso&raquo;.
          </p>
        </section>

        <section className="space-y-3">
          <h2 className="text-lg font-semibold opacity-100">
            Si solo quieres dejar de entrenar
          </h2>
          <p>
            No hace falta borrar nada: dile a tu profesional que te dé de baja.
            Tu historial se queda guardado por si vuelves, y dejas de aparecer
            entre sus clientes activos. Eliminar la cuenta es irreversible; darse
            de baja, no.
          </p>
        </section>

        <section className="space-y-3">
          <h2 className="text-lg font-semibold opacity-100">Tus otros derechos</h2>
          <p>
            Además de la supresión, puedes ejercer los derechos de acceso,
            rectificación, oposición, limitación y portabilidad escribiendo a la
            misma dirección. Tienes el detalle en la{" "}
            <Link href="/privacidad" className="text-accent underline">
              Política de Privacidad
            </Link>
            .
          </p>
        </section>
      </div>
    </main>
  );
}

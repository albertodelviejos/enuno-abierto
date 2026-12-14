import type { Metadata } from "next";
import Link from "next/link";
import { EnunoMark } from "@/components/enuno-mark";
import { MarketingScripts } from "@/components/marketing-scripts";

// Satoshi es la única familia del sistema, display y body: la jerarquía la
// marca el peso, no el contraste de familias.
const heading = { className: "font-bold tracking-tight" };

const TITLE = "EnUno — El negocio al completo en un solo panel";
const DESCRIPTION =
  "La plataforma todo-en-uno para entrenadores, fisios y nutricionistas: CRM, programas de entrenamiento, pagos, comunidad, finanzas e IA sobre tus propios datos.";

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  // Absoluta contra metadataBase: esta misma página responde bajo el dominio de cada coach
  // y sin canónica Google elegiría él cuál es la buena.
  alternates: { canonical: "/" },
  openGraph: {
    title: TITLE,
    description: DESCRIPTION,
    url: "/",
    siteName: "EnUno",
    locale: "es_ES",
    type: "website",
  },
  twitter: { card: "summary_large_image", title: TITLE, description: DESCRIPTION },
};

const replaces = ["Notion", "Harbiz", "Skool", "Hojas de cálculo", "Tu CRM"];

const pillars = [
  {
    tag: "Coaching",
    icon: "activity",
    title: "Acompaña a tus clientes sin perder tiempo",
    description:
      "Biblioteca de ejercicios y programas, constructor de sesiones por bloques, calendario con arrastrar y soltar, cumplimiento con RPE y escala de dolor, y adaptación de WODs con IA a partir de una foto de la pizarra.",
    items: [
      "Programas y rutinas reutilizables",
      "Cumplimiento y feedback por sesión",
      "Métricas evolutivas por cliente",
      "Formularios y check-ins periódicos",
    ],
  },
  {
    tag: "Gestión",
    icon: "users",
    title: "Del lead a la llamada, sin herramientas sueltas",
    description:
      "Landing de agendado conectada a Google Calendar con Meet automático, pipeline de leads por estados, casos de éxito enviados por WhatsApp con un clic y ficha completa de cada cliente.",
    items: [
      "CRM comercial con estados y recordatorios",
      "Agenda con huecos reales de tu equipo",
      "Onboarding con contrato y firma",
      "Equipo con roles e impersonación",
    ],
  },
  {
    tag: "Pagos",
    icon: "card",
    title: "Cobra, renueva y factura en automático",
    description:
      "Links de pago de Stripe vinculados al cliente, detección de renovaciones con enlace listo para enviar, facturas a clientes y del equipo generadas solas, y finanzas siempre al día.",
    items: [
      "Suscripciones y pausas con Stripe",
      "Renovaciones detectadas a tiempo",
      "Facturas de equipo con comisiones",
      "Ingresos y gastos con gráficas",
    ],
  },
  {
    tag: "Crecimiento",
    icon: "trending",
    title: "Contenido, comunidad y números claros",
    description:
      "Generación de guiones con IA que aprende de tu feedback, comunidad con cursos propios, y un cuadro de mandos con CAC, LTV y tasa de renovación calculados solos desde tus pagos.",
    items: [
      "Calendario de contenido con IA",
      "Comunidad y cursos tipo classroom",
      "Cuadro de mandos automático",
      "App del cliente con tu marca",
    ],
  },
];

const highlights = [
  {
    title: "Tu marca, en su bolsillo",
    description:
      "Tus clientes entran a una app instalable con tu nombre y tu estilo: plan de la semana, registro de entrenos, progreso y comunidad. Sin pasar por ninguna store.",
  },
  {
    title: "IA que trabaja sobre tus datos",
    description:
      "Anamnesis desde transcripciones, guiones de contenido, planes de nutrición y adaptación de entrenos. Cada corrección tuya se guarda como regla: la IA se entrena contigo.",
  },
  {
    title: "Tu negocio en números claros",
    description:
      "Facturación, CAC, LTV, show rate y renovaciones calculados desde los pagos reales. Nada de contadores manuales ni hojas de cálculo que se quedan viejas.",
  },
];

const testimonials = [
  {
    quote:
      "Sustituí Notion, Harbiz, Skool y mis hojas de cálculo. Todo el negocio vive en un solo panel y la IA me hace la anamnesis de cada paciente.",
    name: "Álex",
    role: "Fisioterapia online para crossfitters",
  },
  {
    quote:
      "Genero planes de nutrición con una IA entrenada con mi filosofía. Cada «me gusta / no me gusta» se convierte en una regla que mejora el siguiente plan.",
    name: "Instancia de nutrición",
    role: "Nutricionista",
  },
  {
    quote:
      "Cada rol ve su propio panel: fisios, closer y setter trabajan sobre los mismos datos sin pisarse. Y yo lo audito todo desde el cuadro de mandos.",
    name: "Head coach",
    role: "Equipo de 6 personas",
  },
];

const stats = [
  { value: "5", label: "herramientas sustituidas" },
  { value: "6", label: "roles con panel propio" },
  { value: "1", label: "sola fuente de verdad" },
  { value: "100%", label: "personalizable por negocio" },
];

const faqs = [
  {
    q: "¿Qué herramientas sustituye EnUno?",
    a: "La operativa de Notion, la app de coaching tipo Harbiz, la comunidad y cursos de Skool, las hojas de cálculo de finanzas y métricas, y buena parte de tu CRM comercial. Todo el negocio vive en una sola aplicación con vistas distintas por rol.",
  },
  {
    q: "¿Mis clientes tienen que pagar o instalar algo?",
    a: "No. Tus clientes acceden gratis desde una app instalable (PWA) con tu marca, entrando con un código que reciben por email. Sin contraseñas que olvidar y sin pasar por ninguna store.",
  },
  {
    q: "¿Cómo se cobran los pagos?",
    a: "Con tu propia cuenta de Stripe: links de pago, suscripciones, pausas y renovaciones. Cada pago alimenta automáticamente la facturación, las comisiones del equipo y las métricas del cuadro de mandos.",
  },
  {
    q: "¿Puedo adaptar el panel a mi negocio?",
    a: "Sí, es la idea central. Las pestañas que ve cada rol son configuración, no código: la misma base sirve para un negocio de fisioterapia y para una consulta de nutrición con módulos radicalmente distintos.",
  },
  {
    q: "¿Qué pasa con mis datos?",
    a: "Cada negocio tiene su propia instancia: tus datos no se mezclan con los de nadie. La base de datos vive en Supabase (región UE) con permisos por rol y cumplimiento RGPD, incluyendo datos clínicos.",
  },
  {
    q: "¿Cómo empiezo?",
    a: "Agenda una llamada y vemos tu operativa actual. Montamos tu instancia con tus programas, tu equipo y tu marca, y migras a tu ritmo sin contaminar las métricas.",
  },
];

const footerLinks = [
  { href: "#funcionalidades", label: "Funcionalidades" },
  { href: "#resultados", label: "Resultados" },
  { href: "#faq", label: "Preguntas frecuentes" },
  { href: "/agenda", label: "Agenda una demo" },
  { href: "/login", label: "Acceso equipo" },
  { href: "/app/login", label: "Acceso clientes" },
  { href: "/privacidad", label: "Privacidad" },
  { href: "/terminos", label: "Términos" },
];

/* Iconos SVG (trazo Lucide, 2px) — nada de emojis ni glifos de texto */

function CheckIcon({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <path d="M20 6 9 17l-5-5" />
    </svg>
  );
}

function ArrowRightIcon({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <path d="M5 12h14" />
      <path d="m12 5 7 7-7 7" />
    </svg>
  );
}

function ChevronDownIcon({ className = "h-5 w-5" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <path d="m6 9 6 6 6-6" />
    </svg>
  );
}

function StarIcon({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
      <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" />
    </svg>
  );
}

function PillarIcon({ name, className = "h-5 w-5" }: { name: string; className?: string }) {
  const paths: Record<string, React.ReactNode> = {
    activity: <path d="M22 12h-4l-3 9L9 3l-3 9H2" />,
    users: (
      <>
        <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
        <circle cx="9" cy="7" r="4" />
        <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
        <path d="M16 3.13a4 4 0 0 1 0 7.75" />
      </>
    ),
    card: (
      <>
        <rect x="2" y="5" width="20" height="14" rx="2" />
        <path d="M2 10h20" />
      </>
    ),
    trending: (
      <>
        <path d="m22 7-8.5 8.5-5-5L2 17" />
        <path d="M16 7h6v6" />
      </>
    ),
  };
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      {paths[name]}
    </svg>
  );
}

function Logo() {
  return (
    <span className={`flex items-center gap-2 text-lg font-semibold ${heading.className}`}>
      <EnunoMark size={22} />
      enuno
    </span>
  );
}

function MockPanel() {
  return (
    <div className="overflow-hidden rounded-2xl border border-border bg-background ring-hairline">
      <div className="flex items-center gap-1.5 border-b border-border px-4 py-2.5 ">
        <span className="h-2.5 w-2.5 rounded-full bg-sunken" />
        <span className="h-2.5 w-2.5 rounded-full bg-sunken" />
        <span className="h-2.5 w-2.5 rounded-full bg-sunken" />
        <span className="ml-3 hidden rounded-md bg-sunken px-2 py-0.5 text-[10px] opacity-60 sm:block">
          tunegocio.enuno.app/panel
        </span>
      </div>
      <div className="grid grid-cols-[auto_1fr] gap-4 p-4 sm:grid-cols-[130px_1fr] sm:p-5">
        <div className="hidden flex-col gap-1.5 text-xs sm:flex">
          {["Panel", "Leads", "Clientes", "Programas", "Finanzas", "Cuadro de mandos"].map(
            (item, i) => (
              <span
                key={item}
                className={`rounded-lg px-2.5 py-1.5 ${
                  i === 0 ? "bg-accent-soft font-medium text-accent" : "opacity-60"
                }`}
              >
                {item}
              </span>
            ),
          )}
        </div>
        <div className="space-y-4">
          <div className="grid grid-cols-3 gap-3">
            {[
              { label: "Facturación", value: "12.480 €" },
              { label: "Clientes activos", value: "64" },
              { label: "Renovación", value: "89%" },
            ].map((kpi) => (
              <div
                key={kpi.label}
                className="rounded-xl border border-border p-3 "
              >
                <p className="text-[10px] uppercase tracking-wide opacity-50">
                  {kpi.label}
                </p>
                <p className="text-sm font-semibold tabular-nums sm:text-lg">{kpi.value}</p>
              </div>
            ))}
          </div>
          <div className="rounded-xl border border-border p-3 ">
            <p className="mb-3 text-[10px] uppercase tracking-wide opacity-50">
              Ingresos por mes
            </p>
            <div className="flex h-24 items-end gap-2">
              {[35, 50, 42, 65, 58, 78, 70, 92, 85, 100].map((h, i) => (
                <span
                  key={i}
                  className="flex-1 rounded-t-md bg-accent/70"
                  style={{ height: `${h}%` }}
                />
              ))}
            </div>
          </div>
          <div className="flex items-center justify-between rounded-xl bg-accent-soft px-3 py-2.5 text-xs">
            <span className="font-medium text-accent">
              3 renovaciones detectadas esta semana
            </span>
            <span className="rounded-md bg-action px-2 py-1 font-medium text-action-ink">
              Enviar enlaces
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function LandingPage() {
  return (
    <div className="flex-1">
      <MarketingScripts ga />
      <header className="sticky top-0 z-10 border-b border-border bg-background/80 backdrop-blur ">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3">
          <Logo />
          <nav className="hidden items-center gap-6 text-sm opacity-80 md:flex">
            <a
              href="#funcionalidades"
              className="transition-opacity duration-200 hover:opacity-100"
            >
              Funcionalidades
            </a>
            <a href="#resultados" className="transition-opacity duration-200 hover:opacity-100">
              Resultados
            </a>
            <a href="#faq" className="transition-opacity duration-200 hover:opacity-100">
              FAQ
            </a>
          </nav>
          <div className="flex items-center gap-3 text-sm">
            <Link
              href="/login"
              className="opacity-70 transition-opacity duration-200 hover:opacity-100"
            >
              Iniciar sesión
            </Link>
            <Link
              href="/agenda"
              className="rounded-button bg-action px-4 py-2 font-medium text-action-ink transition-colors duration-200"
            >
              Agenda una demo
            </Link>
          </div>
        </div>
      </header>

      <main>
        <section className="relative mx-auto max-w-6xl overflow-x-clip px-4 pb-16 pt-14 sm:pt-20">
          {/* decoración sutil del hero: mancha radial esmeralda, sin robar contraste */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 -top-24 mx-auto h-105 max-w-3xl rounded-full bg-accent/10 blur-3xl dark:bg-accent/15"
          />
          <div className="relative mx-auto max-w-3xl space-y-6 text-center">
            <p className="inline-flex items-center gap-2 rounded-full border border-border px-4 py-1.5 text-xs font-medium opacity-80 ">
              <span className="relative flex h-2 w-2">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-accent opacity-60 motion-reduce:animate-none" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-accent" />
              </span>
              La plataforma todo-en-uno para entrenadores, fisios y nutricionistas
            </p>
            <h1
              className={`text-4xl leading-tight tracking-tight sm:text-6xl ${heading.className}`}
            >
              Ahorra tiempo, gana clientes,{" "}
              <span className="text-accent">cambia más vidas</span>
            </h1>
            <p className="mx-auto max-w-2xl text-base opacity-70 sm:text-lg">
              EnUno sustituye tu CRM, tu app de entrenos, tu comunidad y tus
              hojas de cálculo. El negocio al completo en un solo panel, con IA
              que trabaja sobre tus propios datos.
            </p>
            <div className="flex flex-col items-center justify-center gap-3 sm:flex-row">
              <Link
                href="/agenda"
                className="group inline-flex items-center gap-2 rounded-button bg-action px-6 py-3 font-medium text-action-ink shadow-sm transition-colors duration-150 hover:bg-action-hover"
              >
                Agenda una demo
                <ArrowRightIcon className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-0.5 motion-reduce:transition-none" />
              </Link>
              <a
                href="#funcionalidades"
                className="rounded-lg border border-border px-6 py-3 font-medium transition-colors duration-200 hover:border-accent/50 hover:text-accent "
              >
                Ver funcionalidades
              </a>
            </div>
            <ul className="flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-sm opacity-70">
              {["Instancia propia por negocio", "Tus pagos, en tu Stripe", "IA incluida"].map(
                (item) => (
                  <li key={item} className="flex items-center gap-1.5">
                    <CheckIcon className="h-3.5 w-3.5 text-accent" />
                    {item}
                  </li>
                ),
              )}
            </ul>
          </div>
          <div className="relative mx-auto mt-12 max-w-4xl">
            <MockPanel />
          </div>
        </section>

        <section className="border-y border-border">
          <div className="mx-auto max-w-6xl px-4 py-8">
            <p className="text-center text-xs uppercase tracking-wide opacity-50">
              Una sola app que sustituye a
            </p>
            <ul className="mt-4 flex flex-wrap items-center justify-center gap-3">
              {replaces.map((tool) => (
                <li
                  key={tool}
                  className="rounded-full border border-border px-4 py-1.5 text-sm opacity-70 transition-colors duration-200 hover:border-accent/40 hover:opacity-100 "
                >
                  {tool}
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section id="funcionalidades" className="reveal mx-auto max-w-6xl scroll-mt-20 px-4 py-20">
          <div className="mx-auto mb-12 max-w-2xl space-y-3 text-center">
            <p className="text-sm font-medium text-accent">Funcionalidades</p>
            <h2 className={`text-3xl tracking-tight sm:text-4xl ${heading.className}`}>
              Todo lo que necesitas, en una sola app
            </h2>
            <p className="opacity-70">
              Coaching, gestión, pagos y crecimiento. Cada módulo comparte los
              mismos datos, así que nada se apunta dos veces.
            </p>
          </div>
          <div className="grid gap-6 md:grid-cols-2">
            {pillars.map((pillar) => (
              <article
                key={pillar.tag}
                className="group rounded-2xl border border-border p-6 transition-all duration-200 hover:border-line-strong hover:bg-hovered"
              >
                <div className="mb-3 flex items-center gap-3">
                  <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-accent-soft text-accent">
                    <PillarIcon name={pillar.icon} />
                  </span>
                  <p className="text-sm font-medium text-accent">{pillar.tag}</p>
                </div>
                <h3 className={`text-xl ${heading.className}`}>{pillar.title}</h3>
                <p className="mt-2 text-sm opacity-70">{pillar.description}</p>
                <ul className="mt-4 space-y-2 text-sm">
                  {pillar.items.map((item) => (
                    <li key={item} className="flex items-start gap-2">
                      <CheckIcon className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
                      {item}
                    </li>
                  ))}
                </ul>
              </article>
            ))}
          </div>
        </section>

        <section className="border-y border-border bg-accent-soft/40 ">
          <div className="mx-auto grid max-w-6xl gap-8 px-4 py-12 text-center sm:grid-cols-4">
            {stats.map((stat) => (
              <div key={stat.label}>
                <p
                  className={`text-4xl tabular-nums text-accent ${heading.className}`}
                >
                  {stat.value}
                </p>
                <p className="mt-1 text-sm opacity-70">{stat.label}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="reveal mx-auto max-w-6xl px-4 py-20">
          <div className="mx-auto mb-12 max-w-2xl space-y-3 text-center">
            <h2 className={`text-3xl tracking-tight sm:text-4xl ${heading.className}`}>
              El mismo panel que mueve a los grandes, ahora en tus manos
            </h2>
            <p className="opacity-70">
              Tu trabajo, más simple. Tu marca, más grande.
            </p>
          </div>
          <div className="grid gap-6 md:grid-cols-3">
            {highlights.map((h) => (
              <article
                key={h.title}
                className="rounded-2xl border border-border p-6 transition-all duration-200 hover:border-line-strong hover:bg-hovered"
              >
                <h3 className={`text-lg ${heading.className}`}>{h.title}</h3>
                <p className="mt-2 text-sm opacity-70">{h.description}</p>
              </article>
            ))}
          </div>
        </section>

        <section
          id="resultados"
          className="reveal scroll-mt-20 border-y border-border"
        >
          <div className="mx-auto max-w-6xl px-4 py-20">
            <div className="mx-auto mb-12 max-w-2xl space-y-3 text-center">
              <h2 className={`text-3xl tracking-tight sm:text-4xl ${heading.className}`}>
                Resultados reales. Historias reales.
              </h2>
              <p className="opacity-70">
                Negocios que ya operan al completo desde EnUno.
              </p>
            </div>
            <div className="grid gap-6 md:grid-cols-3">
              {testimonials.map((t) => (
                <figure
                  key={t.name}
                  className="flex flex-col rounded-2xl border border-border p-6 transition-all duration-200 hover:border-line-strong hover:bg-hovered"
                >
                  <div
                    className="mb-3 flex gap-0.5 text-warning"
                    role="img"
                    aria-label="5 de 5 estrellas"
                  >
                    {Array.from({ length: 5 }).map((_, i) => (
                      <StarIcon key={i} className="h-4 w-4" />
                    ))}
                  </div>
                  <blockquote className="flex-1 text-sm opacity-80">
                    «{t.quote}»
                  </blockquote>
                  <figcaption className="mt-4 flex items-center gap-3">
                    <span
                      aria-hidden="true"
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-accent-soft text-sm text-accent ${heading.className}`}
                    >
                      {t.name.charAt(0)}
                    </span>
                    <span>
                      <p className="font-medium">{t.name}</p>
                      <p className="text-sm opacity-60">{t.role}</p>
                    </span>
                  </figcaption>
                </figure>
              ))}
            </div>
          </div>
        </section>

        <section className="reveal mx-auto max-w-6xl px-4 py-20">
          <div className="relative overflow-hidden rounded-3xl bg-action px-6 py-14 text-center text-action-ink sm:px-12">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -right-20 -top-20 h-64 w-64 rounded-full bg-white/10 blur-2xl"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -bottom-24 -left-16 h-64 w-64 rounded-full bg-black/10 blur-2xl"
            />
            <h2
              className={`relative mx-auto max-w-2xl text-3xl tracking-tight sm:text-4xl ${heading.className}`}
            >
              ¿Listo para simplificar tu gestión y centrarte en tus clientes?
            </h2>
            <p className="relative mx-auto mt-3 max-w-xl opacity-90">
              Cuéntanos cómo trabaja tu negocio hoy y te enseñamos cómo se ve
              dentro de EnUno.
            </p>
            <div className="relative mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
              <Link
                href="/agenda"
                className="group inline-flex items-center gap-2 rounded-lg bg-action-ink px-6 py-3 font-medium text-action transition-shadow duration-150 hover:shadow-[0_0_0_4px_var(--role-action-hover)]"
              >
                Agenda una demo
                <ArrowRightIcon className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-0.5 motion-reduce:transition-none" />
              </Link>
              <Link
                href="/login"
                className="rounded-lg border border-action-ink/40 px-6 py-3 font-medium transition-colors duration-150 hover:border-action-ink"
              >
                Ya tengo cuenta
              </Link>
            </div>
            <ul className="relative mt-6 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-sm opacity-90">
              {["Sin permanencia", "Migración a tu ritmo", "Tu marca desde el día uno"].map(
                (item) => (
                  <li key={item} className="flex items-center gap-1.5">
                    <CheckIcon className="h-3.5 w-3.5" />
                    {item}
                  </li>
                ),
              )}
            </ul>
          </div>
        </section>

        <section id="faq" className="reveal mx-auto max-w-3xl scroll-mt-20 px-4 pb-20">
          <div className="mb-10 space-y-3 text-center">
            <h2 className={`text-3xl tracking-tight sm:text-4xl ${heading.className}`}>
              Preguntas frecuentes
            </h2>
            <p className="opacity-70">
              Si te queda alguna duda, te la resolvemos en la demo.
            </p>
          </div>
          <div className="space-y-3">
            {faqs.map((faq) => (
              <details
                key={faq.q}
                className="group rounded-xl border border-border px-5 py-4 transition-colors duration-200 open:border-accent/40 hover:border-accent/40 "
              >
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-medium [&::-webkit-details-marker]:hidden">
                  {faq.q}
                  <ChevronDownIcon className="h-5 w-5 shrink-0 text-accent transition-transform duration-200 group-open:rotate-180 motion-reduce:transition-none" />
                </summary>
                <p className="mt-3 text-sm opacity-70">{faq.a}</p>
              </details>
            ))}
          </div>
        </section>
      </main>

      <footer className="border-t border-border">
        <div className="mx-auto flex max-w-6xl flex-col items-center gap-6 px-4 py-10 text-center sm:flex-row sm:justify-between sm:text-left">
          <div className="space-y-2">
            <Logo />
            <p className="max-w-xs text-sm opacity-60">
              El negocio al completo en un solo panel.
            </p>
          </div>
          <nav className="flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-sm opacity-70">
            {footerLinks.map((link) =>
              link.href.startsWith("#") ? (
                <a
                  key={link.href}
                  href={link.href}
                  className="transition-opacity duration-200 hover:opacity-100"
                >
                  {link.label}
                </a>
              ) : (
                <Link
                  key={link.href}
                  href={link.href}
                  className="transition-opacity duration-200 hover:opacity-100"
                >
                  {link.label}
                </Link>
              ),
            )}
          </nav>
        </div>
        <p className="pb-6 text-center text-xs opacity-40">
          © {new Date().getFullYear()} EnUno. Todos los derechos reservados.
        </p>
      </footer>
    </div>
  );
}

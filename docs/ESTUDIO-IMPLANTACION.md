# Estudio de implantación — EnUno: panel de negocio completo

> Basado en el análisis del video de Loom "El negocio al completo en un solo panel"
> (FisioFit Cross, 59 min). Transcripción completa extraída y analizada el 2026-07-04.

## 1. Contexto del video

El autor (Alex, fisioterapeuta, negocio online de fisioterapia para crossfitters con
equipo de setter, closer, head coach y fisioterapeutas) ha construido con **Claude Code**
un panel web que **sustituye a la vez**: Notion (operativa), Harbiz (app de coaching y
programas de entrenamiento), Skool (comunidad + cursos), hojas de cálculo (finanzas y
métricas) y parte del CRM comercial. Todo el negocio vive en una sola aplicación con
vistas distintas por rol, y la IA opera sobre los datos del negocio (generación de
contenido, resúmenes de leads, anamnesis desde transcripciones, planes de nutrición
en otra instancia del mismo motor).

Idea clave del video: **la interfaz es 100% personalizable por negocio** — enseña una
segunda instancia (nutricionista) con módulos radicalmente distintos (generador de
planes de nutrición con IA entrenable por feedback) sobre la misma base.

## 2. Funcionalidad extraída (inventario completo)

### 2.1 Panel personal (home por rol)
- Foco del mes, objetivos de la semana, 3 "dianas" del día, tareas rápidas.
- Tareas pendientes por departamento/prioridad con etiquetas personalizables.
- Notas.
- Métricas rápidas: agendas, llamadas hechas, ventas del día.
- Notificaciones (lead confirmado, paciente nuevo, factura recibida…).

### 2.2 CRM comercial (leads y llamadas)
- **Landing pública de agendado** personalizable (autoridad, casos de éxito, video).
  Formulario de cualificación (dolencia, tiempo, qué ha probado, Instagram, teléfono).
- Selección de hueco conectada a **Google Calendar** (detecta huecos libres y a qué
  closer asignar el lead según el calendario de closers).
- Página de **confirmación de cita** con branding: video pre-llamada, preparación,
  política de cancelación, contacto.
- Estados del lead: sin contactar → avisado → caso de éxito enviado → recordatorio →
  llamada (vendido / perdido / cancelado / no acude).
- Marca "agendado por IA setter vs. setter manual" (para métricas y afinar la IA).
- **Resumen con IA de la conversación de Instagram** del lead (identificado por su @).
- **Envío de caso de éxito**: selector de casos catalogados por lesión → abre WhatsApp
  (deep link wa.me) con mensaje pre-escrito con variables (`nombre`, `closer.intro`,
  `caso.nombre`, `caso.lesión`) y link al video de YouTube.
- **Recordatorio 24h antes** con mensaje pre-escrito + link a Google Meet
  **autogenerado por la aplicación**.
- **Venta**: generar link de pago de Stripe (programa, meses, precio) vinculado a la
  cuenta del cliente → landing de pago con branding (Stripe Checkout, admite Klarna) →
  al pagar, el lead pasa a "vendido" y se crea el paciente "por asignar".

### 2.3 Gestión de pacientes/clientes (el módulo más grande)
- Alta automática al pagar + alta manual (referidos, repescas, migración sin métricas).
- Asignación a fisioterapeuta por el head coach (con notificación y criterio de carga
  fácil/medio/difícil).
- **Onboarding in-app**: el paciente no accede a la app hasta rellenar el formulario de
  onboarding (personalizable) y **firmar el contrato** (DNI + checkbox + firma dibujada).
- **Anamnesis con IA**: transcripción de la videollamada de Google Meet → prompt →
  análisis estructurado en la ficha (hoy vía n8n).
- Ficha clínica: diagnóstico, zona corporal, link al **grupo de WhatsApp de
  seguimiento** (clic → abre el grupo), programa contratado, enlaces de pago/renovación,
  perfil de cargas, anotaciones con indicador visual (amarillo = hay nota).
- **Calendario de entrenamiento tipo Harbiz**: asignar programas de biblioteca, varios
  programas simultáneos, drag & drop, duplicar, editar sesiones, añadir sesiones sueltas
  (formulario, video/miniclase, registro de métricas).
- **Cumplimiento**: cada sesión es una tarea → % de cumplimiento para el fisio y para
  el paciente (con mensajes motivacionales configurables).
- **Control de cargas (CrossFit)**: adaptaciones, condiciones y bloqueos por ejercicio;
  el paciente fotografía la pizarra del WOD → la IA transcribe y devuelve su versión
  adaptada; registra RPE y escala de dolor (slider) → llega todo a la ficha.
- **Métricas evolutivas** personalizadas por paciente (p. ej. "dolor durmiendo" 0-10),
  registro por el paciente o manual.
- Formularios periódicos: check-in semanal, pre-llamada de optimización, pre-renovación.
- **Renovaciones**: la app detecta el fin del periodo contratado, genera enlace de
  renovación → al pagar registra métricas, comisión del fisio, LTV, nº de renovaciones.
- **Facturas a pacientes** autogeneradas con los datos fiscales que el propio paciente
  rellenó en la app (pedidos "camuflados" como datos de envío de regalo).
- Plantillas de mensajes WhatsApp por contexto (agendar optimización, etc.) → abre el
  grupo del paciente con el texto listo.
- Navegación entre pacientes sin salir de la ficha.

### 2.4 Programa "Advance" (suscripción grupal)
- Programa **rolling** a tiempo corrido (todos ven la semana actual, sin asignación).
- Métricas agregadas: fatiga, RPE, sueño → tendencia global para ajustar programación.
- **Retos mensuales con leaderboard**.

### 2.5 Contenido (marketing orgánico)
- Vista calendario por **semanas temáticas**: tipo (educativa, conversión, lanzamiento…),
  zona corporal, lead magnet, keyword de ManyChat, PDF de estrategia adjunto.
- 7 piezas por semana + historias diarias; **generación con IA** de guiones e historias
  usando: brief de marca (voz, tono, filosofía), plantillas de estructura (AIDA,
  antes/después/puente…), hooks probados, contexto de la semana.
- Iteración: "regenerar con este ajuste" + **"convertir ajuste en regla general"**
  (la IA acumula reglas — feedback loop de entrenamiento sin tocar prompts).
- Estados: idea → guión → grabado → publicado. Pestaña "para grabar" + **modo
  grabación** (guión en grande, tipo teleprompter).
- Notas para el editor, URL del archivo final, caption listo para publicar.
- **Integración con Instagram**: vincular publicación → trae métricas (alcance, likes,
  guardados, comentarios, DMs) → analítica de hooks/formatos → export CSV/PDF.
- Banco de recursos: ideas de contenido etiquetadas, ganchos, casos de éxito, lead magnets.

### 2.6 Anuncios (paid)
- Métricas Meta Ads: gasto diario (gráfica), coste por seguidor, coste por lead, ROAS
  de altas nuevas vs. inversión.
- Planificación de anuncios por ángulos, generación de guiones con IA (skill propia),
  pendientes de grabación con modo grabación.

### 2.7 Biblioteca
- **Programas de entrenamiento**: constructor semanal (L-V configurable), bloques
  (movilidad, workout…), ejercicios vinculados desde biblioteca (búsqueda inline, videos
  de YouTube), etiquetas (zona, capacidad), añadir formularios/métricas/clases a sesiones.
- Ejercicios, entrenamientos, formularios (builder), videos/miniclases, catálogos de
  cargas, **casos de éxito** (nombre + lesión, para el flujo comercial), métricas.
- **Landings editables**: agendado, contratación, confirmación de cita.
- Mensajes in-app que ve el cliente al entrar (por programa/semana).
- (Instancia nutrición) **Brief de IA entrenable**: filosofía, fórmulas de cálculo,
  dietas de ejemplo, por objetivo; feedback "me gusta / no me gusta y por qué".

### 2.8 Comunidad (sustituye a Skool)
- Feed tipo Twitter: posts con imagen/video embebido, verificados para el equipo,
  fijar posts, fotos de perfil.
- **Cursos**: bloques → secciones → lecciones con video (igual que Skool classroom).
- **Plan de contenido interno**: calendario que asigna posts a miembros del equipo
  (tema + responsable + notificación ese día) + banco de ideas filtrable con estado
  "usado" para no repetir temas.

### 2.9 Reuniones
- Tipos: sesiones clínicas (casos de pacientes con situación/propuesta/estado),
  comercial, head coach, otras.
- Preparación visible solo para managers, asistentes, orden del día, transcripción/
  puntos con IA, tareas asignables a la reunión.

### 2.10 Calendario global
- Agendas de venta, huecos de setter, llamadas de optimización/renovación de fisios,
  reuniones. Filtrado por rol (cada uno ve lo suyo).

### 2.11 Tareas de equipo + auditoría
- Tareas semanales recurrentes y puntuales por rol (fisios, head coach, comercial),
  con rango de fechas o día fijo y enlaces.
- **Auditoría**: contador de tareas sin marcar por persona.

### 2.12 Recursos internos
- Mensajes prefijados con variables por miembro del equipo.
- Tutoriales (Google Docs, Looms embebidos), documentos de estrategia.

### 2.13 Cuadro de mandos (BI) — todo automático
- Facturación (de los links de pago), gastos (facturas del equipo + **facturas que
  llegan por email y la IA vuelca a la app**), beneficio y %.
- Llamadas agendadas/realizadas → show rate.
- Altas nuevas, ticket medio, **CAC** (ads + fijo/comisión closer + setter…).
- Clientes activos, tasa de renovación (segmentable por fisio), **LTV, LTV/CAC**.
- Filtros por periodo; vista mensual y general (trimestral/anual).

### 2.14 Finanzas
- Ingresos, gastos con gráficas.
- **Facturas del equipo autogeneradas**: la closer factura su fijo (200 €) + 10% de
  comisión calculada de sus ventas, con su IRPF y datos fiscales → el admin la ve,
  la marca como pagada → impacta gastos y CAC automáticamente.
- Facturas a pacientes (desde la ficha o desde pagos de suscripción).

### 2.15 Equipo
- Miembros, condiciones laborales (fijo, % comisión), horarios.
- **Impersonación**: el super admin entra al panel de cualquier miembro.
- **Vacaciones con efecto en negocio**: registrar vacaciones de un fisio extiende
  automáticamente +1 semana los programas de todos sus clientes activos.
- Calendario de llamadas por closer (horario general + excepciones semanales) → el
  agendado enruta el lead al closer correcto.

### 2.16 Chat interno (beta)
- Tipo Slack, canales por área, audios/videos/fotos. Extensible a chat con pacientes.

### 2.17 Ajustes
- Tema claro/oscuro, perfil + datos fiscales, integraciones (Google Calendar, Stripe),
  preferencias de notificaciones.

### 2.18 App del paciente (móvil)
- Login con **código OTP por email**.
- Plan de la semana, sesiones (workout con bloques / formulario / clase), botón
  "terminar y dar feedback" → abre el grupo de WhatsApp de seguimiento.
- % de cumplimiento con mensajes según tramo.
- **Adaptar WOD**: foto de la pizarra o texto → IA devuelve versión adaptada según
  sus bloqueos/condiciones → registra RPE y dolor.
- Mis adaptaciones, biblioteca de recursos, comunidad, cursos.
- Datos fiscales/dirección, foto de perfil, recordatorio diario configurable (7:00),
  tema claro/oscuro.

### 2.19 Roles y permisos (transversal)
- Super admin, head coach, fisioterapeuta, closer, setter, paciente.
- **Cada rol tiene un panel distinto** (pestañas visibles, métricas propias, su
  calendario, sus chats). La navegación es configurable (sidebar/arriba, subpestañas).

## 3. Integraciones externas requeridas

| Integración | Uso | Dificultad |
|---|---|---|
| Stripe | Payment links por venta/renovación, webhooks de pago, Klarna | Baja |
| Google Calendar | Huecos libres, crear eventos | Baja-media (OAuth) |
| Google Meet | Autogenerar link de videollamada por cita | Baja (API Calendar) |
| WhatsApp | Deep links `wa.me/<tel>?text=...` y links a grupos — **sin API oficial** | Trivial |
| Instagram Graph API | Métricas de posts propios (alcance, likes, saves, DMs) | Media-alta (app review de Meta) |
| Meta Marketing API | Gasto diario, métricas de campañas | Media (ya hay MCP de Meta Ads disponible) |
| Email (ingesta) | Facturas recibidas → gastos (hoy lo hace con "su cloud") | Media (webhook de inbound email) |
| IA (Claude API) | Guiones, resúmenes, anamnesis, adaptación de WOD (visión), planes | Baja |
| n8n | Hoy: transcripción Meet → anamnesis. Reemplazable por cron + API | Opcional |

Punto fuerte del diseño original: **WhatsApp sin API** — todos los mensajes se abren
pre-escritos en WhatsApp Web del usuario (deep links). Cero coste, cero verificación
de Meta, y el humano da al enter. Mantener este enfoque.

## 4. Arquitectura propuesta

### Stack (alineado con tu tooling actual: Vercel + Supabase)
- **Web**: Next.js (App Router) en Vercel. Una sola app con layouts por rol.
- **Base de datos/Auth/Storage**: Supabase (Postgres + RLS por rol/tenant, Auth con
  OTP por email para pacientes, Storage para videos/imágenes/PDFs/firmas).
- **Pagos**: Stripe Checkout + webhooks (Vercel Functions).
- **IA**: Claude API vía Vercel AI Gateway (guiones, resúmenes, anamnesis, visión
  para la foto de pizarra).
- **Jobs**: Vercel Cron (recordatorios 24h, detección de renovaciones, notificación
  diaria 7:00, cierre de métricas semanales).
- **App paciente**: **PWA** del mismo Next.js (instalable, push web) como v1.
  Flutter nativo solo si más adelante hace falta App Store/notificaciones nativas.
- **Realtime** (chat, notificaciones): Supabase Realtime.

### Modelo de datos (núcleo, ~25 tablas)
`users` (rol, condiciones laborales, datos fiscales, horarios, vacaciones) ·
`leads` (estado, origen, formulario, closer, agenda) · `appointments` ·
`closer_schedules` · `patients` (fisio asignado, diagnóstico, grupo WhatsApp, estado) ·
`subscriptions` (programa, periodo, pagos, renovaciones) · `payments` (Stripe) ·
`invoices` (equipo y pacientes) · `expenses` · `programs` / `sessions` / `exercises` /
`session_exercises` · `patient_programs` · `session_logs` (cumplimiento, RPE, dolor) ·
`load_profiles` (adaptaciones/bloqueos) · `metrics_definitions` / `metric_entries` ·
`forms` / `form_submissions` · `success_stories` · `content_weeks` / `content_pieces`
(estado, guión, métricas IG) · `ai_briefs` / `ai_rules` · `posts` / `comments` (comunidad) ·
`courses` / `course_sections` / `course_lessons` · `meetings` · `tasks` (equipo y panel) ·
`message_templates` · `notifications` · `chat_channels` / `chat_messages` · `settings`.

### Decisiones de diseño clave
1. **Permisos = configuración, no código**: tabla `role_tabs` (rol → pestañas visibles
   → posición). Es lo que hace el panel "personalizable" sin tocar código.
2. **Todo evento de dinero pasa por Stripe webhooks** → una sola fuente de verdad para
   facturación, comisiones, CAC, LTV. Las métricas del cuadro de mandos son **vistas
   SQL sobre datos transaccionales**, nunca contadores manuales.
3. **Variables en plantillas de mensajes** (`{{nombre}}`, `{{caso.lesion}}`…) con un
   renderizador único, usado por casos de éxito, recordatorios y plantillas de paciente.
4. **El feedback a la IA se guarda como reglas** (tabla `ai_rules` por dominio:
   contenido, anuncios, nutrición) que se inyectan en cada prompt — es el mecanismo de
   "entrenamiento" del video y es barato de implementar.
5. **Landings públicas** (`/agenda`, `/pago/[id]`, `/confirmacion/[id]`) son rutas
   públicas del mismo Next.js con branding configurable desde la Biblioteca.

## 5. Plan de implantación por fases

La regla del video aplica: el valor está en el **flujo comercial de dinero** primero
(lead → llamada → pago → paciente → renovación); el resto son capas.

### Fase 0 — Fundaciones (1 semana)
Proyecto Next.js + Supabase, auth (email/password equipo, OTP pacientes), roles y RLS,
layout con navegación configurable por rol, sistema de notificaciones básico.

### Fase 1 — Flujo comercial completo (2-3 semanas) ← **MVP con ROI**
Landing de agendado + formulario de cualificación, Google Calendar (huecos + evento +
Meet), calendario de closers, pipeline de leads con estados, casos de éxito + deep links
WhatsApp con plantillas, recordatorio 24h (cron), venta → Stripe payment link → webhook
→ paciente por asignar, panel de closer con sus métricas y comisión.

### Fase 2 — Pacientes y operativa clínica (3-4 semanas)
Ficha de paciente, onboarding + contrato con firma, asignación a fisio, biblioteca
(ejercicios, programas, constructor de sesiones), calendario del paciente, cumplimiento,
métricas evolutivas, formularios, plantillas de mensajes, anotaciones.

### Fase 3 — App del paciente (PWA) (2 semanas)
Login OTP, plan semanal, registro de sesiones (RPE/dolor), adaptar WOD con foto (IA
visión), cumplimiento, recordatorio diario, enlace a grupo de WhatsApp.

### Fase 4 — Dinero y dirección (2 semanas)
Renovaciones automáticas (detección + enlace + webhook), facturas a pacientes y del
equipo (comisiones automáticas), gastos (ingesta de email opcional al final), cuadro de
mandos (show rate, CAC, LTV, LTV/CAC, tasa de renovación), vacaciones → extensión de
programas.

### Fase 5 — Contenido + IA (2-3 semanas)
Semanas temáticas, generación de guiones/historias con brief + reglas acumulativas,
estados y modo grabación, banco de recursos, métricas de Instagram (empezar con
entrada manual o export si el app review de Meta se atasca), módulo de anuncios.

### Fase 6 — Comunidad y colaboración (2 semanas)
Feed, cursos, plan de contenido interno, reuniones, tareas de equipo + auditoría,
chat interno (Supabase Realtime).

**Total estimado: 12-16 semanas** de una persona con Claude Code a ritmo del video
(el autor lo construyó iterativamente mientras operaba el negocio).

## 6. Riesgos y puntos de atención

1. **Instagram Graph API**: requiere cuenta business + app review de Meta. Plan B:
   entrada manual de métricas o export CSV. No bloquear la Fase 5 por esto.
2. **RLS multi-rol**: la matriz rol × recurso es grande; definirla al principio
   (Fase 0) y testearla — es el error caro de detectar tarde.
3. **Datos clínicos = RGPD categoría especial**: cifrado, consentimiento explícito
   (ya hay contrato con firma), DPA con Supabase (región UE), derecho de supresión.
4. **Contrato con firma dibujada**: valor legal limitado en España sin sellado de
   tiempo; suficiente como evidencia de consentimiento, no equivale a firma electrónica
   avanzada. Aceptable como en el video; escalable a Signaturit si hiciera falta.
5. **Dependencia de deep links de WhatsApp**: requiere sesión de WhatsApp Web del
   operador; es manual por diseño (el humano envía). No prometer automatización total.
6. **Métricas fiables solo si se usa la app**: el propio autor lo repite ("usar la
   aplicación, usar la aplicación"). La migración de clientes existentes debe entrar
   sin contaminar métricas (alta manual sin registro de pago, como hace él).
7. **Stripe Connect no es necesario** (un solo negocio cobra); las "facturas del
   equipo" son documentos generados, no pagos reales por plataforma.

## 7. Qué NO construir en v1 (recorte deliberado)

- Chat interno (WhatsApp ya funciona; el del video está "en fase muy beta").
- App nativa (PWA cubre; el patrón Harbiz de "descarga la app" se emula con
  instalación PWA).
- Ingesta de facturas por email con IA (entrada manual de gastos primero).
- Programa Advance/retos/leaderboard (solo si existe ese modelo de suscripción).
- Métricas automáticas de Meta Ads (el propio autor dice que ya las movió a otro panel).
- Multi-tenancy real: construir single-tenant con la config por rol bien hecha;
  clonar la base para un segundo negocio es más barato que multi-tenant prematuro.

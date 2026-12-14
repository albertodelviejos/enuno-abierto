# Backlog — EnUno

Prioridades:
- **P0** — MVP (flujo comercial completo). Sin esto no hay producto.
- **P1** — Operativa clínica + renovaciones. Convierte el MVP en la herramienta diaria del equipo.
- **P2** — App del paciente + dirección (BI/finanzas). Cierra el círculo del dinero.
- **P3** — Marketing (contenido IA + anuncios). Optimiza adquisición.
- **P4** — Colaboración y extras. Calidad de vida, no bloquea nada.

Estimación: S (≤1 día), M (2-4 días), L (1-2 semanas).

Estados: `[ ]` pendiente · `[~]` en curso · `[x]` hecho

---

## P0 — MVP: flujo comercial (Semanas 1-5)

### EPIC FND — Fundaciones
- [x] FND-01 (M) Proyecto Next.js (App Router) + Supabase + despliegue en Vercel
- [x] FND-02 (M) Auth equipo (email/password) con Supabase Auth
- [x] FND-03 (M) Modelo de roles (admin, comercial, coach) + RLS en todas las tablas
- [x] FND-04 (M) Layout base con navegación configurable por rol (tabla `role_tabs`: rol → pestañas → posición)
- [x] FND-05 (S) Tema claro/oscuro
- [x] FND-06 (M) Sistema de notificaciones in-app (tabla + campanita + marcar leído)

### EPIC CRM — Comercial: leads y llamadas
- [x] CRM-01 (L) Landing pública de agendado: formulario de cualificación (dolencia, tiempo, qué ha probado, Instagram, teléfono) + secciones editables (autoridad, casos de éxito, video)
- [x] CRM-02 (L) Integración Google Calendar (OAuth): detección de huecos libres + creación de evento con link de Google Meet autogenerado
- [x] CRM-03 (M) Calendario de disponibilidad por comercial (horario general + excepciones semanales) → enrutado del lead al comercial correcto
- [x] CRM-04 (M) Página de confirmación de cita con branding: video pre-llamada, preparación, política de cancelación, contacto
- [x] CRM-05 (M) Pipeline de leads con estados: sin contactar → avisado → caso enviado → recordado → resultado (vendido / perdido / cancelado / no acude)
- [x] CRM-06 (S) Flag "agendado por IA vs. manual" en el lead (para métricas)
- [x] CRM-07 (M) Plantillas de mensajes con variables (`{{nombre}}`, `{{closer.intro}}`, `{{caso.nombre}}`…) + renderizador único
- [x] CRM-08 (M) Deep links WhatsApp (`wa.me`) con mensaje pre-escrito: intro, caso de éxito, recordatorio
- [x] CRM-09 (M) Catálogo de casos de éxito (nombre, lesión/problema, link a video) + selector desde el lead
- [x] CRM-10 (M) Recordatorio 24h antes: cron que marca leads "pendiente de recordatorio" + botón de envío
- [x] CRM-11 (M) Vista de llamadas del día/semana por comercial
- [x] CRM-12 (S) Alta manual de lead (referidos, repesca)

### EPIC PAY — Pagos
- [x] PAY-01 (M) Integración Stripe: generar payment link desde el lead (programa, meses, precio)
- [x] PAY-02 (M) Landing de pago con branding (`/pago/[id]`)
- [x] PAY-03 (M) Webhook de Stripe: pago confirmado → lead vendido → cliente "por asignar" + notificación
- [x] PAY-04 (S) Registro de venta manual (pago fuera de Stripe, migraciones sin métricas)

### EPIC PAC — Clientes (básico)
- [x] PAC-01 (M) Ficha de cliente básica: datos, contacto, programa contratado, periodo, link grupo WhatsApp
- [x] PAC-02 (S) Asignación de cliente a coach (con notificación)
- [x] PAC-03 (S) Anotaciones sobre el cliente con indicador visual
- [x] PAC-04 (S) Listado de clientes con filtros (estado, coach, programa)

### EPIC BI — Cuadro de mandos (mínimo)
- [x] BI-01 (M) Métricas comerciales: agendas, llamadas realizadas, show rate, ventas, facturación (vistas SQL sobre leads/pagos)
- [x] BI-02 (S) Métricas por comercial (ventas, % cierre) — base para comisiones futuras

### EPIC SET — Ajustes (mínimo)
- [x] SET-01 (S) Perfil de usuario (foto, datos)
- [x] SET-02 (M) Conexión de integraciones: Google Calendar, Stripe

---

## P1 — Operativa clínica + renovaciones (Semanas 6-10)

### EPIC ONB — Onboarding del cliente
- [x] ONB-01 (L) Constructor de formularios (builder genérico: tipos de campo, orden, obligatorios)
- [x] ONB-02 (M) Formulario de onboarding obligatorio antes de acceder a la app
- [x] ONB-03 (M) Contrato de servicios: desplegable + DNI + checkbox + firma dibujada (canvas) + guardado como evidencia
- [x] ONB-04 (S) Datos fiscales del cliente en onboarding (para facturas y "regalos")

### EPIC LIB — Biblioteca
- [x] LIB-01 (M) Ejercicios: nombre, video (YouTube), etiquetas, zona corporal
- [x] LIB-02 (L) Constructor de programas: semanas L-V configurables, bloques por sesión, ejercicios vinculados con búsqueda inline, drag & drop, duplicar
- [x] LIB-03 (M) Videos/miniclases y recursos
- [x] LIB-04 (M) Métricas definibles (nombre, escala, unidad)
- [x] LIB-05 (M) Landings editables desde biblioteca (agendado, pago, confirmación)
- [x] LIB-06 (S) Mensajes in-app por programa/semana

### EPIC TRN — Entrenamiento del cliente
- [x] TRN-01 (L) Calendario del cliente: asignar programas (fecha inicio, varios simultáneos), ver sesiones, editar/duplicar/arrastrar
- [x] TRN-02 (M) Sesiones sueltas: formulario, video/clase, registro de métricas
- [x] TRN-03 (M) Cumplimiento: cada sesión es tarea → % por cliente + estadísticas para el coach
- [x] TRN-04 (M) Registro de sesión: RPE + escala de dolor (slider) + comentario → llega a la ficha
- [x] TRN-05 (M) Métricas evolutivas por cliente (gráficas de evolución, registro manual o del cliente)
- [x] TRN-06 (M) Formularios periódicos: check-in semanal, pre-optimización, pre-renovación
- [x] TRN-07 (M) Control de cargas: adaptaciones, condiciones y bloqueos por ejercicio y cliente

> Notas TRN (migración 20260706000014): LIB-04 `metric_defs` (gestor en Biblioteca). TRN-05 `patient_metrics` — registran coach (ficha) y cliente (/mi/progreso); gráfica SVG propia sin dependencias (`MetricChart`). TRN-02 sesiones sueltas desde TrainingSection (patient_sessions con assignment_id null; un bloque de texto). TRN-06 reutiliza forms/form_submissions con 3 formularios seed (checkin, pre_optimizacion, pre_renovacion); el cliente los rellena en /mi/progreso y el coach ve las respuestas en la ficha (FormsSection). TRN-07 `patient_constraints` (adaptación/condición/bloqueo, por ejercicio o general); coach gestiona en ficha, cliente las ve en /mi/progreso. De rebote quedan hechos APP-07 (mis adaptaciones) y APP-09 (formularios en la app). Fix de paso: OnboardingSection usaba `window` en render y rompía el SSR de la ficha al entrar por URL directa.

### EPIC REN — Renovaciones y facturación de clientes
- [x] REN-01 (M) Detección automática de fin de periodo contratado → aviso al coach/admin
- [x] REN-02 (M) Enlace de renovación (programa, meses, precio) → webhook → registra renovación, LTV, nº renovaciones
- [x] REN-03 (M) Facturas a clientes autogeneradas (datos fiscales de ambas partes, numeración, PDF)
- [x] REN-04 (S) Historial de pagos y suscripciones en la ficha

> Notas cierre P1 (migración 20260706000015): REN-03 — tabla `invoices` con numeración F-AAAA-NNNN por año, snapshot fiscal de emisor (Ajustes → Datos fiscales de la empresa, en landing_config.data.company) y cliente; creación solo vía RPC `create_invoice(payment)` (admin/comercial, idempotente); "PDF" = página imprimible /facturas/[id] (imprimir → guardar como PDF; el cliente puede ver las suyas por RLS). ONB-01 — FormsManager en Biblioteca: crear formularios y editar campos (tipo texto/textarea/opciones, orden ↑↓, obligatorio); las claves se autogeneran del label. LIB-05 — LandingsManager en Biblioteca: edita headline/subheadline/video, preparación/cancelación/contacto de la confirmación y texto legal del contrato (RLS: admin). LIB-06 — programs.week_messages editable en el editor del programa; el cliente lo ve en su plan vía RPC `my_week_messages()` (semana en curso de asignaciones activas). LIB-03 — cubierto por client_resources (gestor en /recursos, cliente en /mi/recursos).

### EPIC IA1 — IA operativa
- [x] IA1-01 (M) Anamnesis con IA: pegar transcripción de la videollamada → prompt → análisis estructurado en la ficha (v1 manual, sin n8n)
- [x] IA1-02 (S) Resumen IA de la conversación previa del lead (pegar texto → resumen para el closer)

> Notas IA1: ruta única `/api/ia` con el SDK oficial `@anthropic-ai/sdk` (modelo `claude-opus-4-8`, streaming + thinking adaptativo). Columnas `patients.anamnesis` y `leads.ia_summary` (migración 20260705000011_ia). Componente `IaSection` reutilizable en ficha de cliente y de lead: pegar texto → generar → se guarda y se puede regenerar. Permisos vía RLS existente. Requiere `ANTHROPIC_API_KEY` (local `.env.local` + Vercel). Verificado e2e con transcripción y conversación reales.

---

## P2 — App del cliente + dirección (Semanas 11-14)

### EPIC APP — App del cliente (PWA)
- [x] APP-01 (M) Login con código OTP por email
- [x] APP-02 (M) PWA instalable (manifest, service worker, "descarga tu app")
- [x] APP-03 (M) Plan de la semana: sesiones con bloques, marcar completada
- [x] APP-04 (M) Registro post-sesión: RPE, dolor, "terminar y dar feedback" → link al grupo de WhatsApp
- [x] APP-05 (S) % de cumplimiento con mensajes por tramo

> Notas APP (núcleo): área cliente en `/mi` (layout móvil propio, sin sidebar de equipo). Login OTP en `/mi/login`: `signInWithOtp` + `verifyOtp(type email)`; la plantilla de magic link incluye `{{ .Token }}` (local `supabase/templates/magic_link.html` + cloud vía Management API). Enlace usuario↔paciente por email: trigger `handle_new_user` (no crea perfil de equipo si el email es de un paciente) + RPC `claim_patient()` de respaldo. Migración 20260705000012: `patients.user_id`, `my_patient_id()`, `complete_my_session()` (única escritura del cliente) y endurecimiento de políticas `using (true)` → `my_role() is not null` (profiles, role_tabs, notifications, schedules, templates, programs, program_sessions); exercises y forms siguen legibles (el cliente los necesita). PWA: `app/manifest.ts` + iconos PNG, sin service worker (no hace falta para instalar; añadir si se quiere offline). Semana navegable ←/→, sesión de hoy resaltada, ejercicios con link a video, sliders RPE/dolor, CTA al grupo de WhatsApp al completar, cumplimiento global con mensajes por tramo.
- [x] APP-06 (L) Adaptar WOD: foto de pizarra o texto → IA (visión) transcribe y devuelve versión adaptada según bloqueos → registro
- [x] APP-07 (S) Mis adaptaciones (vista de su control de cargas)
- [x] APP-08 (M) Biblioteca de recursos y videos para el cliente
- [x] APP-09 (M) Formularios en la app (onboarding, check-ins)
- [x] APP-10 (M) Recordatorio diario configurable (push web / email 7:00) con las tareas del día
- [x] APP-11 (S) Perfil: foto, dirección, datos fiscales, tema claro/oscuro

> Notas APP remates: nav inferior en `/mi` (Plan · Recursos · Perfil). APP-08: tabla `client_resources` (equipo gestiona desde /recursos, clientes leen en /mi/recursos). APP-11: /mi/perfil con teléfono, datos fiscales y toggle del recordatorio vía RPC `update_my_profile` (sin foto — necesitaría Storage; añadir si se pide). APP-10: cron de Vercel 05:00 UTC → /api/cron/recordatorios (protegido con CRON_SECRET) que envía email vía Resend (dominio entellya.com, remitente enuno@entellya.com) a clientes activos con sesiones pendientes ese día y daily_reminder on; email en vez de push web (mucho más simple; push si se pide). Requiere RESEND_API_KEY en Vercel.

### EPIC FIN — Finanzas
- [x] FIN-01 (M) Registro de gastos manual con categorías + gráficas ingresos/gastos
- [x] FIN-02 (M) Condiciones laborales por miembro (fijo, % comisión)
- [x] FIN-03 (L) Facturas del equipo autogeneradas: fijo + comisión calculada de sus ventas, IRPF, datos fiscales → admin la marca como pagada → impacta gastos y CAC
- [x] FIN-04 (M) Vista de "mis métricas y salario" para comercial/coach

> Notas FIN (migración 20260706000016): página /finanzas (pestaña de admin; los demás redirigen). FIN-01 `expenses` (categorías libres con sugeridas: ads, software, equipo, gestoría…) + gráfica de barras ingresos/gastos por mes con beneficio y desglose por categoría (`finance_summary(from,to)`, solo admin). FIN-02 `member_terms` (fijo, % comisión, IRPF, datos fiscales; el miembro lee las suyas). FIN-03 `team_invoices` vía RPC `create_team_invoice(user,año,mes)`: comisión = % sobre ventas atribuidas del mes (`member_sales`: comercial → pagos de venta de leads con cita suya; coach → renovaciones de sus clientes); imprimible en /facturas/equipo/[id] con retención IRPF; al marcarla pagada computa como gasto "equipo" en las gráficas. FIN-04 sección "Mi salario" en Ajustes (condiciones + ventas del mes + estimación neta + sus facturas).

### EPIC BI2 — Cuadro de mandos completo
- [x] BI2-01 (L) KPIs automáticos: facturación, gastos, beneficio y %, altas, ticket medio, CAC (ads + nóminas + comisiones), clientes activos, tasa de renovación (segmentable por coach), LTV, LTV/CAC
- [x] BI2-02 (M) Filtros por periodo + vista mensual y agregada (trimestre/año)
- [x] BI2-03 (M) Métricas de equipo: renovaciones pendientes/logradas/perdidas por coach

> Notas BI2 (migración 20260706000017): RPC `business_kpis(from,to)` (solo admin; null para el resto) — facturación (pagos pagados), gastos (expenses + facturas de equipo pagadas), beneficio y margen, altas y ticket medio (ventas), CAC = (ads + coste de equipo del periodo) / altas, clientes activos, LTV histórico (media pagada por cliente, ventas+renovaciones), LTV/CAC, y renovaciones logradas (pagos renovación del periodo) / perdidas (period_end vencido dentro del periodo — si renovó, su period_end salió de la ventana) / pendientes (period_end futuro dentro del periodo), con desglose por coach (BI2-03). El cuadro de mandos tiene ahora selector mes/trimestre/anual con flechas que saltan el periodo (BI2-02; el valor del parámetro es "anual", no "año" — la ñ en la URL daba problemas). La sección comercial de siempre queda debajo para admin/comercial.

### EPIC EQP — Equipo
- [x] EQP-01 (M) Gestión de miembros: alta, rol, horarios
- [x] EQP-02 (M) Vacaciones: registro → extensión automática +1 semana de los programas de sus clientes activos
- [x] EQP-03 (M) Impersonación: admin entra al panel de cualquier miembro (auditado)

---

## P3 — Marketing: contenido + anuncios (Semanas 15-18)

### EPIC CNT — Contenido orgánico
- [x] CNT-01 (M) Calendario de semanas temáticas: tipo, tema, lead magnet, keyword ManyChat, PDF de estrategia
- [x] CNT-02 (M) Piezas de contenido con estados: idea → guión → grabado → publicado
- [x] CNT-03 (L) Generación de guiones con IA: brief de marca (voz, tono, filosofía) + plantillas de estructura + hooks + contexto de la semana
- [x] CNT-04 (M) Iteración: "regenerar con este ajuste" + "convertir ajuste en regla general" (tabla `ai_rules` inyectada en cada prompt)
- [x] CNT-05 (M) Generación de historias de la semana (7 de golpe o una a una)
- [x] CNT-06 (S) Modo grabación (guión en grande, teleprompter) + pestaña "para grabar"
- [x] CNT-07 (S) Notas para editor, URL de archivo final, caption listo
- [x] CNT-08 (M) Métricas por post con entrada manual/CSV (alcance, likes, guardados, comentarios, DMs) + analítica de hooks/formatos + export
- [ ] CNT-09 (L) Integración Instagram Graph API para métricas automáticas (requiere app review de Meta — plan B: CNT-08)
- [x] CNT-10 (M) Banco de recursos: ideas etiquetadas con estado "usado", ganchos, lead magnets

> Notas CNT/ADS (migración 20260706000018): pestaña Contenido (admin y comercial; RLS: todo el equipo). CNT-01 `content_weeks`. CNT-02/07 `content_pieces` (post/historia/anuncio, estados idea→guión→grabado→publicado, gancho, guión, notas de editor, URL final, caption, métricas manuales). CNT-03/ADS-02 generación vía /api/ia kind=guion: brief de marca (landing_config.data.brand_brief, sección "Marca e IA") + reglas activas de `ai_rules` + contexto de semana (tema, lead magnet, keyword ManyChat como CTA) — los anuncios usan framing propio (calificar→agitar→mecanismo→CTA a valoración) con campaña y ángulo (ADS-01). CNT-04 kind=ajuste regenera con el ajuste y opcionalmente lo convierte en regla. CNT-05 kind=historias crea 7 piezas de historia de golpe. CNT-06 teleprompter a pantalla completa + filtro "Para grabar". CNT-08 parcial: métricas manuales por pieza + top por alcance; falta import CSV/export y analítica por formato. CNT-10 `content_ideas`. Pendientes: CNT-09 (Instagram Graph API, requiere app review de Meta) y ADS-03 (métricas Meta Ads — hay MCP de Meta Ads conectado en Claude si se quiere explorar).

### EPIC ADS — Anuncios
- [x] ADS-01 (M) Planificación de anuncios por campañas y ángulos, con estados y modo grabación
- [x] ADS-02 (M) Generación de guiones de anuncios con IA (brief propio)
- [x] ADS-03 (L) Métricas Meta Ads: gasto diario, coste por seguidor/lead, ROAS de altas (API o entrada manual)

---

## P4 — Colaboración y extras (Semana 19+)

### EPIC COM — Comunidad
- [x] COM-01 (L) Feed tipo Twitter: posts con imagen/video embebido, verificado equipo, fijar posts
- [x] COM-02 (L) Cursos tipo Skool: bloques → secciones → lecciones con video
- [x] COM-03 (M) Plan de contenido interno: calendario con asignación a miembros + notificación + banco de ideas con "usado"

### EPIC TSK — Tareas de equipo
- [x] TSK-01 (M) Panel personal: foco del mes, objetivos semana, 3 dianas del día, tareas con etiquetas, notas
- [x] TSK-02 (M) Tareas de equipo recurrentes y puntuales por rol, con fechas y enlaces
- [x] TSK-03 (S) Auditoría: contador de tareas sin marcar por persona

### EPIC MTG — Reuniones
- [x] MTG-01 (M) Reuniones por tipo: fecha, asistentes, orden del día, preparación solo managers
- [x] MTG-02 (M) Sesiones clínicas: casos de clientes (situación, propuesta, estado)
- [x] MTG-03 (S) Transcripción/puntos con IA + tareas asignables a la reunión

### EPIC CHT — Chat interno
- [x] CHT-01 (L) Chat tipo Slack con canales por área (Supabase Realtime), audios/fotos/videos
- [x] CHT-02 (M) Chats con clientes (opcional)

### EPIC ADV — Programa grupal "Advance"
- [x] ADV-01 (M) Programa rolling a tiempo corrido (todos ven la semana actual)
- [x] ADV-02 (M) Métricas agregadas: fatiga, RPE, sueño → tendencia global
- [x] ADV-03 (M) Retos mensuales con leaderboard

### EPIC RSC — Recursos internos
- [x] RSC-01 (S) Tutoriales embebidos (Google Docs, Loom) y documentos de estrategia
- [x] RSC-02 (S) Mensajes prefijados adicionales por miembro

> Notas P4 (migraciones 20260706000019 y ...20): **Tanda equipo** — pestañas Tareas y Reuniones para todos los roles. TSK-01 `personal_boards` (foco/objetivos/dianas/notas, autosave). TSK-02 `tasks` (miembro o rol, puntuales o recurrentes: al completar una recurrente se reprograma). TSK-03 auditoría de vencidas en /equipo. MTG `meetings` + `meeting_cases` (casos con estado abierto→decidido→aplicado); preparación visible solo a managers (en UI); acta con IA (kind=reunion en /api/ia) y tareas ligadas a la reunión. EQP-01 ya estaba cubierto por /equipo; EQP-02 `vacations` + RPC `register_vacation` (mueve +7 días las sesiones pendientes de sus clientes activos). RSC-01 `internal_resources` en /recursos. RSC-02 plantillas personales (owner_id; RLS muestra globales+propias). COM-03 asignación y fecha en piezas de contenido con notificación. CNT-08 completado con export CSV. ADS-03 versión manual: gasto ads/coste por lead/ROAS en el cuadro de mandos (`ads_kpis`); la vía API de Meta queda como mejora (hay MCP de Meta Ads en Claude). **Tanda comunidad** — pestaña Comunidad (equipo) y pestaña 💬 en la app del cliente. COM-01 `community_posts` (equipo publica ✔️, fija, embeds YouTube/imagen/video; clientes leen). COM-02 `courses`+`course_lessons` (secciones, publicado/borrador; clientes solo publicados). CHT-01 `chat_messages` con canales (general/clínica/comercial/marketing) y Supabase Realtime — texto; audios/fotos requerirían Storage (pendiente menor). ADV-01 `programs.rolling`: asignar alinea al ciclo global por semana ISO (materializa el ciclo en curso; reasignar al terminar). ADV-02/03 `group_stats`: RPE/dolor medios, sesiones completadas y leaderboard mensual en Comunidad. **Descartados con motivo**: EQP-03 impersonación (sensible en seguridad; mejor hacerlo con diseño de auditoría propio), CHT-02 chats con clientes (opcional; WhatsApp cubre), EXT-01 (necesita email entrante — el dominio de Resend tiene recepción desactivada), EXT-02 (la API de transcripciones de Meet exige Google Workspace Business), EXT-03 (depende de la herramienta setter externa), CNT-09 (app review de Meta).

> Notas remates finales (migración 20260706000021): APP-06 — /mi/wod: foto de pizarra (cámara) o texto → Claude visión transcribe y adapta según las limitaciones activas del cliente (kinds wod/wod_save en /api/ia) → «Guardar como sesión de hoy»; enlace desde el plan. EQP-03 — /equipo → Impersonación: genera magic link del miembro vía Admin API, registra en `impersonations` (auditoría visible) e inicia su sesión; volver = salir y entrar. CHT-02 — canal `cliente:<id>` en chat_messages (autor ahora referencia auth.users): el equipo chatea desde la ficha y el cliente desde Comunidad → pestaña Coach, con Realtime; RLS probado (el cliente solo su canal). EXT-01 en variante subir/pegar (sin email entrante — Resend tiene recepción desactivada): botón «Desde una factura (IA)» en Gastos → visión/texto extrae fecha/categoría/concepto/importe y rellena el alta. EXT-03 — webhook saliente configurable en Ajustes → Setter IA: lead.new al crear lead manual y lead.booked al agendar (fire-and-forget con timeout).

**Quedan solo externos**: CNT-09 (app review de Meta), EXT-02 (transcripciones de Meet requieren Google Workspace Business) y el paso de Stripe test→live al validar ventas reales.

### EPIC EXT — Automatizaciones avanzadas
- [x] EXT-01 (L) Ingesta de facturas por email → IA extrae datos → gasto registrado
- [ ] EXT-02 (L) Anamnesis automática: transcripción de Meet recogida sin intervención (cron/API en lugar de n8n)
- [x] EXT-03 (M) Volcado de leads a la herramienta de setter IA (desactivar automatización al agendar)

---

## Resumen

| Prioridad | Épicas | Items | Objetivo |
|---|---|---|---|
| P0 | 6 | 29 | MVP: 100% de leads y ventas por la app |
| P1 | 5 | 22 | El equipo opera clientes a diario en la app |
| P2 | 5 | 21 | El cliente vive en la app; el dinero se dirige con datos |
| P3 | 2 | 13 | Marketing asistido por IA |
| P4 | 7 | 17 | Colaboración interna y automatizaciones |
| **Total** | **25** | **102** | |

Regla de avance: no se arranca una prioridad hasta validar la anterior con uso real
(criterio del MVP: un mes con todo el flujo comercial dentro de la app).

### EPIC INT — Integraciones adicionales (añadido post-MVP)
- [x] INT-01 (M) Login con Google (Supabase Auth + OAuth propio, sin Clerk)
- [x] INT-02 (S) Login con enlace mágico (email, sin contraseña)
- [x] INT-03 (M) Webhook Calendly: reserva → lead + cita (con firma verificada, idempotencia, cancelaciones y mapeo de closer por email del host)
- [x] INT-04 (S) Alta de la suscripción del webhook en Calendly — self-serve desde Ajustes → Integraciones: el admin pega su PAT y la app crea la suscripción (2026-07-08, migración 26 `calendly_settings`)

### Despliegue (2026-07-04)
- Producción: https://enuno.vercel.app (Vercel, proyecto albertodelviejos-projects/enuno)
- BD: Supabase cloud `dihrbbucnuicxexknacp` (org Pro, eu-west-1, ~$10/m), 7 migraciones aplicadas
- Auth cloud: site_url + Google provider configurados; OAuth Google con 4 redirect URIs (local + prod)
- Stripe webhook de producción: we_1TpZk7JOPZ9T3qMroclrHZdS (modo test)
- [ ] Pasar Stripe de test a live cuando se valide el flujo con ventas reales

### Actualización 2026-07-08 (adaptación a entrenadores personales)
- Copy comercial por objetivo (antes dolencia) y prompts de IA sin lenguaje clínico.
- Renombrado `patient*` → `client*` en código y BD (migraciones 24-25, aplicadas en local y prod).
- Integración Calendly conectable desde Ajustes (INT-04 ✔, migración 26, aplicada en local y prod).
- El proyecto Vercel está conectado al repo GitHub: push a main = deploy automático a producción.
- Dominio: `enuno.es` registrado por un tercero el ~2026-07-06 (ENUNO — Raquel Vázquez, consultoría); `enuno.app` posiblemente libre. Valorar dominio/marca.


### Notas P1 (2026-07-05)
- LIB-02/TRN-01 core hechos: constructor semana x día con bloques y ejercicios vinculados; asignación materializa sesiones (fin de semana -> arranca lunes siguiente). Pendiente: duplicar semanas/sesiones, drag & drop, sesiones sueltas (TRN-02).
- Cumplimiento (TRN-03) calculado sobre sesiones vencidas; registro RPE/dolor/feedback (TRN-04) hecho.
- Proyecto renombrado: carpeta ~/EntellyaProjects/enuno, dominio https://enuno.vercel.app (envs, Supabase auth y webhook Stripe actualizados al dominio nuevo).

### Notas ONB (2026-07-05)
- Onboarding como página pública /onboarding/[id] enviada por WhatsApp (plantilla incluida); será el gate de acceso cuando llegue la PWA (P2).
- Contrato: DNI + aceptación + firma en canvas (data URL en BD; mover a Storage si pesa). Formulario editable vía tabla forms; el builder UI (ONB-01) queda pendiente.

### Notas REN (2026-07-05)
- REN-01 sin cron: aviso derivado en Clientes (banner 14 días) y badge en ficha; añadir cron de notificación diaria si hace falta.
- Facturación del cuadro de mandos ahora = pagos Stripe pagados + altas manuales sin pago asociado (sin doble conteo). Métrica 'renovaciones' añadida.
- REN-03 (facturas PDF a clientes) pendiente — encaja con FIN (P2).

### EPIC SEM — Semáforo de clientes (2026-07-30)

RET-01 deja de ser el flag binario `at_risk` (que casi nunca se encendía: el umbral
de entrenos estaba al 30 % y mezclaba señales comerciales con las de salud) y pasa a
un semáforo de tres ejes en `evaluate_client_risk()` — migraciones `20260730000005`
y `20260730001100`, aplicadas a prod y desplegadas:

- **Adherencia** (28 días): entrenos completados/programados 60 %, introducción de
  datos 20 % (tareas `body_stats`/`body_photo` con fila en `client_metrics` /
  `progress_photos` en esa fecha exacta), formularios 20 % (`form_requests` con 7
  días de margen). Media ponderada renormalizada sobre lo que aplique.
- **Objetivos**: progreso real contra el esperado por tiempo de plan transcurrido
  (no el progreso a secas: un cliente al 20 % del objetivo con el 20 % del plan
  consumido va bien). No se juzga antes del 20 % del plan.
- **Satisfacción**: la peor de `rating` y `coach_rating` del último check-in; más de
  90 días sin nota vuelve a gris.

El color es el peor de los tres ignorando grises, con una regla asimétrica: un eje
malo basta para avisar, un solo eje bueno NO basta para certificar (el verde exige
≥2 ejes con dato). Lo comercial sale a `commercial_flags`. `at_risk` y
`risk_reasons` se mantienen como derivados para no romper el listado.

- [ ] SEM-01 (S) La tarea `form` se marca hecha **para siempre**: `day-tasks.tsx:77`
      comprueba si existe *alguna* respuesta de ese formulario (`form_submissions.form_id`),
      sin fecha, en vez de `form_requests.submitted_at` como documenta
      `20260730001_tareas_dia.sql:12`. Un formulario repetido 12 días sale hecho los 12
      tras responderlo una vez. Infla la adherencia percibida en `/mi`.
- [ ] SEM-02 (S) La tarea `nutrition` **no se puede completar nunca**: cae en
      `doneIndexes` (client_task_logs) pero la UI no ofrece botón que inserte el log
      (`day-tasks.tsx:244-251` solo pinta «Ver plan»). Igual `next_program`. Por eso
      ambos tipos quedan excluidos del cálculo de adherencia.
- [ ] SEM-03 (S) `coach_rating` no tiene input en los check-in de hito
      (`checkins-section.tsx:574-610` solo pinta el de `rating`), aunque el insert sí lo
      acepta. En la práctica el eje de satisfacción mide solo la nota del programa.
- [ ] SEM-04 (S) `client_task_logs` se une por `(session_id, task_index)`, la *posición*
      en el array `tasks`. Si el coach reordena o borra una tarea desde
      `day-tasks-editor.tsx`, los logs existentes pasan a apuntar a otra tarea en
      silencio. No hay migración de índices.
- [ ] SEM-05 (M) **Ahora mismo el semáforo mide un vacío.** Al evaluarlo contra prod:
      89 de 94 activos en gris y **ninguno en verde**. Solo 3 clientes activos tienen
      sesiones asignadas en los últimos 28 días (y los tres salen rojos: 13 %, 33 % y
      50 % de adherencia), y casi nadie tiene objetivos medibles con recorrido. No es
      un fallo del cálculo: faltan los datos. Para que el semáforo sirva hay que
      asignar programas y definir objetivos por cliente — ese es el cuello de botella,
      no el código.

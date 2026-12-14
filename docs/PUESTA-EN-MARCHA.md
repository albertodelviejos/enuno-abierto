# Puesta en marcha de EnUno

> Guía de julio de 2026, de cuando había una sola instancia en `enuno.vercel.app`. Hoy
> cada negocio tiene su subdominio en el pool (`INSTANCIAS.md`), y la app oculta desde
> julio Datos fiscales, Setter IA, Horarios de closers y «Mi salario». El §7 (Stripe)
> está al día.

Guía de configuración para dejar la plataforma operativa con datos reales.
URL: https://enuno.vercel.app · App del cliente: /app/login · Landing pública: /agenda

## 0. Cuenta admin ✅ (hecho)
El primer usuario registrado es admin. Los siguientes miembros se registran en
/login y entran como coach; el admin les cambia el rol en **Equipo**.

## 1. Ajustes (admin)
- **Datos fiscales de la empresa**: nombre, CIF y dirección → salen como emisor
  en todas las facturas a clientes y del equipo.
- **Google Calendar**: "Conectar" → autoriza tu cuenta. Con esto los huecos de
  la landing de agendado se filtran por tu calendario real y cada cita crea el
  evento con enlace de Meet automático. Cada closer conecta el suyo.
- **Setter IA** (opcional): URL del webhook de tu herramienta de setter si usas una.
- **Tu perfil**: nombre y foto.

## 2. Equipo (admin)
- Cada miembro se registra en /login → asígnale su **rol** (comercial / coach).
- **Horarios de closers**: días y franjas en que aceptan llamadas → esto define
  los huecos que ve el lead en la landing pública.
- **Condiciones laborales** (en Finanzas): fijo, % comisión e IRPF de cada
  miembro → habilita las facturas de equipo automáticas y su vista "Mi salario".

## 3. Biblioteca (coach/admin)
- **Ejercicios**: nombre + link de YouTube + zona corporal.
- **Programas**: constructor semana × día con bloques y ejercicios; mensajes
  por semana; marca "rolling" los programas grupales.
- **Métricas**: qué mides a los clientes (peso, dolor, marcas…).
- **Formularios**: revisa el onboarding y los check-ins seed; edítalos con el builder.
- **Landings**: titular, video y textos de la página pública de agendado, la
  confirmación de cita y el texto legal del contrato.

## 4. Recursos (comercial/admin)
- **Plantillas de WhatsApp**: revisa los textos seed (aviso, caso, recordatorio,
  onboarding, renovación) y adáptalos a tu voz. Cada miembro puede crear las suyas.
- **Casos de éxito**: nombre, problema y video → se envían al lead con un clic.
- **Recursos para clientes**: guías y videos que ven en su app.
- **Recursos internos**: Looms y docs de estrategia del equipo.

## 5. Contenido (marketing)
- **Brief de marca**: voz, tono, filosofía, público, qué no decir → alimenta
  todos los guiones que genera la IA.
- Planifica la primera **semana temática** (tipo, tema, lead magnet, keyword).
- Las **reglas de IA** se van creando solas desde "regenerar con ajuste → regla general".

## 6. Flujo del cliente (así entra un cliente real)
1. El lead reserva en **/agenda** (o lo creas a mano) → llamada con Meet.
2. Vendes → generas el **link de pago** de Stripe desde el lead → al pagar se
   crea el cliente "por asignar" automáticamente.
3. Asignas coach → le envías el **onboarding** por WhatsApp (formulario + contrato
   con firma) → le asignas **programa**.
4. El cliente entra en **/app/login** con el email de su ficha (código por email,
   sin contraseña). Su app: plan, progreso, comunidad, recursos, chat y perfil.
5. Recordatorio diario a las 7:00 por email (cada cliente puede apagarlo).
6. Renovación: banner a 14 días → link de renovación → el periodo se extiende solo.

## 7. Pasar Stripe a modo live (cuando valides el flujo)
Hoy está en modo test (las "ventas" no cobran de verdad). Para activar cobros:
1. Completa la activación de tu cuenta en el dashboard de Stripe.
2. Recrea el webhook en modo live apuntando a la URL que enseña **Ajustes → Stripe**:
   `https://<tu-dominio>/api/stripe/webhook/<account_id>`, con los eventos
   `checkout.session.completed`, `invoice.paid`, `invoice.payment_failed` y
   `customer.subscription.updated`.
3. En **Ajustes → Stripe**, guarda la clave live (`sk_live_…`) y el secreto de firma del
   webhook nuevo (`whsec_…`). Se guardan en tu negocio (`account_secrets`): no hay que
   tocar Vercel ni redesplegar.

El webhook antiguo, `https://enuno.vercel.app/api/stripe/webhook` sin `<account_id>`, con
`STRIPE_SECRET_KEY` y `STRIPE_WEBHOOK_SECRET` en Vercel, es del modelo de una instancia:
solo sirve al negocio de `STRIPE_LEGACY_ACCOUNT_ID` y, sin esa variable, responde 503.

## Pendientes externos (opcionales)
- **Calendly** (si lo usas): crear la suscripción del webhook con tu PAT
  (plan Standard+) apuntando a /api/calendly/webhook.
- **Instagram Graph API** (métricas automáticas de posts): requiere app review
  de Meta; mientras, la entrada manual de métricas cubre el análisis.
- **Transcripción automática de Meet** (anamnesis sin pegar texto): requiere
  Google Workspace Business; mientras, se pega la transcripción a mano.

## Datos de demo
La cuenta tiene datos de demostración (María García, leads, contenido, gastos…).
Cuando quieras arrancar en serio, pide a Claude que los limpie.

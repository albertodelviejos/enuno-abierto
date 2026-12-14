import type {
  Database,
  Enums,
  Tables,
} from "@/lib/supabase/database.types";

// Tipos de la app. Las filas de tabla son alias de los tipos que genera
// `supabase gen types` (database.types.ts, comprobado en CI): una columna que cambia
// o desaparece rompe el build aquí y no en producción.
//
// `Refine` afina columnas que el generador solo puede ver como `string` o `Json`:
// texto con un CHECK de valores (o una convención fija de la app) y jsonb con la
// forma que la app escribe. Las lecturas de esas filas necesitan un cast en el
// borde (`data as Lead[]`): es ahí donde se afirma lo que la base no tipa.

type Flatten<T> = { [K in keyof T]: T[K] };

// Fila `R` con las columnas de `O` sustituidas. `O` solo puede nombrar columnas
// que existan: si una desaparece de la tabla, esto deja de compilar.
type Refine<R, O extends { [K in keyof O]: K extends keyof R ? unknown : never }> =
  Flatten<Omit<R, keyof O> & O>;

// Las vistas salen con todas las columnas nullable (Postgres no propaga NOT NULL a
// una vista). `NotNull` quita el null de las que la tabla de origen garantiza.
type NotNull<R, K extends keyof R> = Flatten<
  Omit<R, K> & { [P in K]: NonNullable<R[P]> }
>;

// Fila de una función que devuelve `setof`/`table`.
type RpcRow<F extends keyof Database["public"]["Functions"]> =
  Database["public"]["Functions"][F]["Returns"] extends (infer Row)[] ? Row : never;

export type AppRole = Enums<"app_role">;

export type Profile = Tables<"profiles">;

export type RoleTab = Tables<"role_tabs">;

export type LeadStatus = Enums<"lead_status">;

// form: respuestas del formulario de captación (texto libre por clave)
export type Lead = Refine<Tables<"leads">, { form: Record<string, string> }>;

export type AppointmentStatus = Enums<"appointment_status">;

export type Appointment = Tables<"appointments">;

export type CloserSchedule = Tables<"closer_schedules">;

export type SuccessStory = Tables<"success_stories">;

export type MessageTemplate = Tables<"message_templates">;

export type PaymentMode = "completo" | "fraccionado";

export type Plan = Tables<"plans">;

// Modalidad de pago de un plan (contado alternativo, fraccionados, promos):
// el plan sigue siendo único (define precio base y seguimiento) y sus
// modalidades cuelgan de él.
export type PlanPaymentOption = Tables<"plan_payment_options">;

export type ClientStatus = Enums<"client_status">;

// Semáforo: el color del cliente es el PEOR de los tres ejes, ignorando los
// grises. Gris = sin datos suficientes para juzgar ese eje (no es un aprobado).
// azul > verde > ambar > rojo. blanco ("no empezó") y gris ("sin datos") no son
// notas: son las dos formas de no tener nota, y conviene no confundirlas.
export type HealthLevel =
  | "azul"
  | "verde"
  | "ambar"
  | "rojo"
  | "blanco"
  | "gris";

export type HealthDetail = {
  adherencia?: {
    level: HealthLevel;
    score: number | null;
    entrenos: number | null;
    datos: number | null;
    formularios: number | null;
  };
  metricas?: {
    level: HealthLevel;
    score: number | null;
    objetivos: number | null;
  };
  satisfaccion?: {
    level: HealthLevel;
    nota: number | null;
    fecha: string | null;
  };
  // color que calculó la última pasada del cron. Con un override activo,
  // health_level lleva el forzado y esto conserva lo que dicen los datos
  auto_level?: HealthLevel;
};

// Color forzado a mano: manda sobre health_level hasta que se quita o caduca.
// Gris no se puede forzar — "sin datos" es una conclusión sobre lo que sabemos,
// no una decisión. Blanco sí: "no ha empezado" es algo que se afirma.
export type HealthOverride = Exclude<HealthLevel, "gris">;

export type ActivityLevel =
  | "sedentario"
  | "ligero"
  | "moderado"
  | "alto"
  | "muy_alto";

// Otras columnas con historia: at_risk queda como derivado de health_level ===
// "rojo"; archived_at es la baja sin borrado (sale de la operativa y pierde el
// acceso a /app, pero conserva el histórico y los pagos siguen atribuidos en
// business_kpis).
export type Client = Refine<
  Tables<"clients">,
  {
    payment_mode: PaymentMode | null;
    // Perfil nutricional: datos estables de la ficha con los que se calculan las
    // kcal del plan. El peso vive en client_metrics, no aquí.
    sex: "hombre" | "mujer" | null;
    activity_level: ActivityLevel | null;
    health_level: HealthLevel;
    health_detail: HealthDetail;
    // color forzado a mano; null = manda el cálculo del cron
    health_override: HealthOverride | null;
  }
>;

export type CheckinKind =
  | "control"
  | "control_bloque"
  | "llamada"
  | "renovacion"
  | "final"
  | "formulario";

// progress_pct: % entero (0-100) hacia el objetivo, o null si aún no hay valor
// actual. No es una columna: lo calcula la base con public.progress_pct() —la misma
// definición que usa el semáforo— y solo viene si el select lo pide:
// "*, progress_pct". El generador no lo pone en la fila (lo ve como función).
export type ClientGoal = Tables<"client_goals"> & { progress_pct?: number | null };

export type CheckinGoalValue = Tables<"checkin_goal_values">;

export type PlanCheckpoint = Refine<Tables<"plan_checkpoints">, { kind: CheckinKind }>;

export type ClientCheckin = Tables<"client_checkins">;

export type MetricDef = Tables<"metric_defs">;

export type ClientMetric = Tables<"client_metrics">;

export type ClientConstraint = Refine<
  Tables<"client_constraints">,
  { kind: "adaptacion" | "condicion" | "bloqueo" }
>;

export type Expense = Tables<"expenses">;

export type MemberTerms = Tables<"member_terms">;

export type TeamInvoice = Refine<
  Tables<"team_invoices">,
  {
    status: "pendiente" | "pagada";
    seller: { name?: string; nif?: string; address?: string };
    buyer: { name?: string; nif?: string; address?: string };
  }
>;

export type FinanceSummary = {
  months: { month: string; income: number; expenses: number }[];
  by_category: Record<string, number>;
};

export type ContentWeek = Tables<"content_weeks">;

export type ContentPiece = Refine<
  Tables<"content_pieces">,
  {
    kind: "post" | "historia" | "anuncio";
    status: "idea" | "guion" | "grabado" | "publicado";
  }
>;

export type Task = Tables<"tasks">;

export type PersonalBoard = Tables<"personal_boards">;

export type Meeting = Tables<"meetings">;

export type MeetingCase = Tables<"meeting_cases">;

export type InternalResource = Tables<"internal_resources">;

export type Vacation = Tables<"vacations">;

export type AiRule = Refine<Tables<"ai_rules">, { scope: "contenido" | "nutricion" }>;

export type ContentIdea = Refine<
  Tables<"content_ideas">,
  { kind: "idea" | "gancho" | "lead_magnet" }
>;

export type CommunityPost = Tables<"community_posts">;

export type Course = Tables<"courses">;

export type CourseLesson = Tables<"course_lessons">;

export type ChatMessage = Tables<"chat_messages">;

export type ClientResource = Tables<"client_resources">;

// biblioteca: etiquetas libres, miniatura del vídeo y quién lo creó (la cuenta
// puede ser un equipo, así que el admin filtra por autor). source_ref es el id
// de origen cuando el ejercicio vino de una importación.
export type Exercise = Tables<"exercises">;

// Fichas de cardio y vídeos formativos: se asignan a un día del programa.
// Llamada con el cliente: la transcripción pegada por el coach y su resumen por IA.
export type ClientCall = Tables<"client_calls">;

export type CardioTemplate = Tables<"cardio_templates">;

export type VideoSession = Tables<"video_sessions">;

// Tarea de un día que NO es el entreno (el entreno son los blocks de la sesión).
export type DayTaskKind =
  | "cardio"
  | "video"
  | "body_stats"
  | "body_photo"
  | "form"
  | "nutrition"
  | "next_program";

export type DayTask = {
  kind: DayTaskKind;
  title: string;
  text?: string;
  url?: string;
  thumbnail_url?: string;
  ref_id?: string | null;
  at_hour?: number;
  source_ref?: string | null;
};

// Filas de las vistas routine_summaries / program_summaries: lo mismo que la tabla
// pero con recuentos ya hechos y SIN el jsonb, que en una biblioteca real son megas.
export type RoutineSummary = NotNull<
  Tables<"routine_summaries">,
  "id" | "name" | "description" | "tags" | "author" | "created_at" | "block_count" | "exercise_count"
>;

export type ProgramSummary = NotNull<
  Tables<"program_summaries">,
  | "id"
  | "name"
  | "description"
  | "body_zone"
  | "weeks"
  | "author"
  | "created_at"
  | "session_count"
  | "message_count"
>;

export type BlockKind = "normal" | "superserie" | "circuito";

// Serie objetivo. Texto libre para admitir rangos ("8-10", "AMRAP", "70 %")
export type SetPrescription = {
  reps: string;
  weight: string;
  rpe: string;
  tempo: string;
  rest: string;
  notes: string;
};

export type ExercisePrescription = {
  exercise_id: number;
  notes: string;
  sets: SetPrescription[];
};

export type SessionBlock = {
  name: string;
  content: string;
  exercise_ids: number[];
  // modo detallado del creador de rutinas (opcional, retrocompatible)
  kind?: BlockKind;
  rounds?: number;
  rest_seconds?: number;
  exercises?: ExercisePrescription[];
};

export type RoutineTemplate = Refine<Tables<"routine_templates">, { blocks: SessionBlock[] }>;

export type SetLog = Tables<"set_logs">;

export type Program = Refine<
  Tables<"programs">,
  { week_messages: { week: number; text: string }[] }
>;

export type Invoice = Refine<
  Tables<"invoices">,
  {
    seller: { name?: string; nif?: string; address?: string };
    buyer: { name?: string; nif?: string; address?: string; email?: string };
  }
>;

export type ProgramSession = Refine<
  Tables<"program_sessions">,
  {
    blocks: SessionBlock[];
    // lo que ese día NO es el entreno: cardio, vídeo, peso y medidas, fotos…
    tasks: DayTask[];
  }
>;

export type ClientProgram = Tables<"client_programs">;

// status: convención de la app (la columna no tiene CHECK)
export type ClientSession = Refine<
  Tables<"client_sessions">,
  {
    blocks: SessionBlock[];
    tasks: DayTask[];
    status: "pendiente" | "completada" | "saltada";
  }
>;

// Vínculo opcional de un campo con datos del cliente. Nada se aplica solo:
// las respuestas precargan campos que el coach revisa y confirma.
export type FormFieldMap =
  | { target: "objective" }
  | { target: "goal"; goal_name: string }
  | { target: "rating" }
  | { target: "rating_coach" };

export type FormField = {
  key: string;
  label: string;
  map?: FormFieldMap;
  type:
    | "text"
    | "textarea"
    | "number"
    | "select"
    | "checkbox"
    | "scale"
    | "date";
  options?: string[];
  required?: boolean;
};

export type FormRequest = Tables<"form_requests">;

// kind: convención de la app (la columna no tiene CHECK)
export type AppForm = Refine<
  Tables<"forms">,
  {
    kind: "onboarding" | "checkin" | "pre_optimizacion" | "pre_renovacion" | "custom";
    fields: FormField[];
  }
>;

export type FormSubmission = Refine<
  Tables<"form_submissions">,
  { answers: Record<string, string> }
>;

export type Contract = Tables<"contracts">;

export type Notification = Tables<"notifications">;

// Fase 2 (CHT2): chat coach<->cliente por hilos, separado del chat de equipo

export type ChatThreadKind = Enums<"chat_thread_kind">;

export type ChatThread = Tables<"chat_threads">;

export type ChatAttachmentKind = "" | "imagen" | "audio" | "documento";

export type ChatThreadMessage = Refine<
  Tables<"chat_thread_messages">,
  { attachment_kind: ChatAttachmentKind }
>;

export type ChatBroadcast = Refine<
  Tables<"chat_broadcasts">,
  { filters: { status?: string; plan?: string; program?: string } }
>;

// CHT2-06: suscripción web push de un navegador/dispositivo del usuario
export type PushSubscriptionRow = Tables<"push_subscriptions">;

export type ProgramMessage = Tables<"program_messages">;

// Fase 3 (NUT): nutrición — alimentos, recetas y planes nutricionales

export type FoodSource = "seed" | "propio" | "off";

export type Food = Refine<Tables<"foods">, { source: FoodSource }>;

export type Recipe = Tables<"recipes">;

export type RecipeIngredient = Tables<"recipe_ingredients">;

export type MealSlot =
  | "desayuno"
  | "media_manana"
  | "comida"
  | "merienda"
  | "cena"
  | "snack";

export type MealPlan = Tables<"meal_plans">;

export type MealPlanDay = Tables<"meal_plan_days">;

export type Meal = Refine<Tables<"meals">, { slot: MealSlot }>;

export type MealAlternative = Tables<"meal_alternatives">;

export type MealLog = Tables<"meal_logs">;

// Fase 4 (RSV): reservas grupales, lista de espera y bonos de sesiones

export type GroupSessionKind = "presencial" | "online";

export type GroupSession = Refine<Tables<"group_sessions">, { kind: GroupSessionKind }>;

export type SessionBookingStatus =
  | "reservada"
  | "cancelada"
  | "asistio"
  | "no_show";

export type SessionBooking = Refine<
  Tables<"session_bookings">,
  { status: SessionBookingStatus }
>;

export type SessionWaitlistEntry = Tables<"session_waitlist">;

export type SessionPack = Tables<"session_packs">;

export type PackUse = Tables<"pack_uses">;

export type BookingSettings = Tables<"booking_settings">;

// fila de available_group_sessions() (catálogo del cliente)
// fila de available_group_sessions() (catálogo del cliente). El generador da
// todas las columnas de una función como no nulas: aquí van las que sí lo son.
export type AvailableGroupSession = Refine<
  RpcRow<"available_group_sessions">,
  {
    kind: GroupSessionKind;
    my_booking_id: string | null;
    my_status: "reservada" | "lista_espera" | null;
    waitlist_pos: number | null;
  }
>;

// fila de session_roster() (asistentes + lista de espera, panel)
// fila de session_roster() (asistentes + lista de espera, panel)
export type SessionRosterEntry = Refine<
  RpcRow<"session_roster">,
  { booking_id: string | null; waitlist_id: number | null }
>;

// Fase 5 (RET): retención — dunning, referidos, logros y fotos de progreso

export type PaymentFailure = Tables<"payment_failures">;

export type ReferralSettings = Tables<"referral_settings">;

export type AchievementDef = Tables<"achievement_defs">;

export type ClientAchievement = Tables<"client_achievements">;

export type ProgressPhoto = Tables<"progress_photos">;

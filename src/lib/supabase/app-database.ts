import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./database.types";

// El esquema que reciben los clientes de Supabase: el que genera `supabase gen types`
// (database.types.ts, que no se toca a mano y el CI regenera) con dos correcciones
// que el generador no puede ver. Cada una está justificada abajo; si el esquema cambia
// y una deja de aplicar, esto deja de compilar.

type PublicSchema = Database["public"];
type PublicTables = PublicSchema["Tables"];
type PublicFunctions = PublicSchema["Functions"];

type Flatten<T> = { [K in keyof T]: T[K] };

// ---------------------------------------------------------------------------------------
// 1. Funciones: NULL en argumentos y en resultados.
//
// El generador tipa todo argumento y todo resultado escalar como no nulo. Pero una
// función SQL que hace `select … into` o `select x from … where …` devuelve NULL si no
// hay fila, y una sin STRICT acepta NULL en cualquier argumento. Sin esto, `must()` daría
// `string` donde llega `null` (my_role de alguien sin perfil en el negocio activo,
// my_client_id de un miembro del equipo…) y el null sin tratar no lo vería nadie.

// Resultado NULL cuando no hay fila: sin rol en el negocio activo, sin ficha de cliente,
// sin claim de negocio en el token, sin hilo, sin nada que reclamar, sin perfil con ese
// email, sin nadie en la lista de espera a quien promocionar, sin negocio para ese host.
type NullableReturns =
  | "my_role"
  | "my_client_id"
  | "current_account_id"
  | "my_direct_thread"
  | "claim_client"
  | "direct_thread"
  | "profile_id_by_email"
  | "cancel_group_booking"
  | "account_by_host";

// Argumentos a los que la app pasa NULL a propósito y la función lo trata.
type NullableArgs = {
  // quitar el coach: la ficha se queda sin asignar
  assign_coach: "p_coach";
  // sesión saltada o pendiente: sin RPE ni dolor (también lo hace la app Flutter)
  complete_my_session: "p_rpe" | "p_pain";
  // onboarding sin cuestionario: complete_onboarding salta las respuestas
  complete_onboarding: "p_form";
  // copia sin cambiar el nombre, o plantilla sin cliente
  duplicate_meal_plan: "p_name" | "p_client";
  // NULL = sin ese filtro. Ojo: omitir p_status NO es lo mismo, su default es 'activo'
  send_broadcast: "p_status" | "p_plan" | "p_program";
  // Webhook de Stripe: datos que el evento puede no traer (la función hace coalesce)
  stripe_apply_checkout_paid: "p_amount_cents" | "p_currency" | "p_payment_link" | "p_subscription";
  stripe_apply_invoice_paid: "p_amount_cents" | "p_currency";
  stripe_apply_invoice_failed: "p_next_retry";
  // pago sin coach asignado: avisa solo a los admins
  stripe_notify_team: "p_coach";
};

type FixArgs<F extends keyof PublicFunctions> = F extends keyof NullableArgs
  ? {
      [A in keyof PublicFunctions[F]["Args"]]: A extends NullableArgs[F]
        ? PublicFunctions[F]["Args"][A] | null
        : PublicFunctions[F]["Args"][A];
    }
  : PublicFunctions[F]["Args"];

// Si una función o un argumento de las listas cambia de nombre o desaparece, esto no
// compila: la corrección no puede quedarse apuntando a algo que ya no existe.
type Assert<T extends true> = T;
export type NullableListsAreValid = Assert<
  NullableReturns extends keyof PublicFunctions
    ? {
        [F in keyof NullableArgs]: F extends keyof PublicFunctions
          ? NullableArgs[F] extends keyof PublicFunctions[F]["Args"]
            ? true
            : false
          : false;
      }[keyof NullableArgs]
    : false
>;

type FixReturns<F extends keyof PublicFunctions> = F extends NullableReturns
  ? PublicFunctions[F]["Returns"] | null
  : PublicFunctions[F]["Returns"];

type AppFunctions = {
  [F in keyof PublicFunctions]: Flatten<
    Omit<PublicFunctions[F], "Args" | "Returns"> & {
      Args: FixArgs<F>;
      Returns: FixReturns<F>;
    }
  >;
};

// Lo usa el cliente con service role (admin.ts), sin sesión: ahí `account_id` sigue
// siendo obligatorio en cada insert, que es justo la regla de ese cliente.
export type AppDatabase = Omit<Database, "public"> & {
  public: Omit<PublicSchema, "Functions"> & { Functions: AppFunctions };
};

// ---------------------------------------------------------------------------------------
// 2. Con sesión, `account_id` es opcional en los inserts.
//
// En el tipo generado es obligatorio en toda tabla tenant (NOT NULL sin default). Pero
// esas tablas tienen el trigger `set_account_id`, que rellena el negocio activo
// (`current_account_id()`) si el insert llega sin él, y el meta-test
// 00_tenant_structure_test.sql exige ese trigger en todas salvo `profiles`. Con sesión
// (navegador y servidor con cookies) omitirlo es lo correcto: el trigger lo sella y la
// policy restrictiva impide escribir en otro negocio. Con service role no hay sesión, el
// trigger no puede sellar nada y por eso admin.ts usa AppDatabase tal cual.

// `profiles` no tiene el trigger: el negocio de un staff viene de su invitación.
type UnsealedTable = "profiles";

type SealedInsert<I> = "account_id" extends keyof I
  ? Flatten<Omit<I, "account_id"> & { account_id?: I["account_id"] }>
  : I;

type SessionTables = {
  [T in keyof PublicTables]: T extends UnsealedTable
    ? PublicTables[T]
    : {
        Row: PublicTables[T]["Row"];
        Insert: SealedInsert<PublicTables[T]["Insert"]>;
        Update: PublicTables[T]["Update"];
        Relationships: PublicTables[T]["Relationships"];
      };
};

export type SessionDatabase = Omit<AppDatabase, "public"> & {
  public: Omit<AppDatabase["public"], "Tables"> & { Tables: SessionTables };
};

// El cliente con sesión, para tipar los helpers que lo reciben como parámetro.
export type SessionClient = SupabaseClient<SessionDatabase>;

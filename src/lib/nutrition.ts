import type {
  ActivityLevel,
  Food,
  Meal,
  MealPlanDay,
  MealSlot,
  Recipe,
  RecipeIngredient,
} from "@/lib/types";

export type { ActivityLevel };

// Franjas de comida en el orden del día (paridad Harbiz: 5 comidas + snack)
export const MEAL_SLOTS: { key: MealSlot; label: string }[] = [
  { key: "desayuno", label: "Desayuno" },
  { key: "media_manana", label: "Media mañana" },
  { key: "comida", label: "Comida" },
  { key: "merienda", label: "Merienda" },
  { key: "cena", label: "Cena" },
  { key: "snack", label: "Snack" },
];

export const SLOT_LABEL = Object.fromEntries(
  MEAL_SLOTS.map((s) => [s.key, s.label])
) as Record<MealSlot, string>;

export const SLOT_ORDER = Object.fromEntries(
  MEAL_SLOTS.map((s, i) => [s.key, i])
) as Record<MealSlot, number>;

export const WEEKDAY_NAMES = [
  "Lunes",
  "Martes",
  "Miércoles",
  "Jueves",
  "Viernes",
  "Sábado",
  "Domingo",
];

export type Macros = {
  kcal: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
};

export const ZERO_MACROS: Macros = { kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0 };

export function addMacros(a: Macros, b: Macros): Macros {
  return {
    kcal: a.kcal + b.kcal,
    protein_g: a.protein_g + b.protein_g,
    carbs_g: a.carbs_g + b.carbs_g,
    fat_g: a.fat_g + b.fat_g,
  };
}

export function scaleMacros(m: Macros, factor: number): Macros {
  return {
    kcal: m.kcal * factor,
    protein_g: m.protein_g * factor,
    carbs_g: m.carbs_g * factor,
    fat_g: m.fat_g * factor,
  };
}

// Macros de `grams` gramos de un alimento (los del alimento son por 100 g)
export function foodMacros(food: Food, grams: number): Macros {
  return scaleMacros(
    {
      kcal: Number(food.kcal),
      protein_g: Number(food.protein_g),
      carbs_g: Number(food.carbs_g),
      fat_g: Number(food.fat_g),
    },
    grams / 100
  );
}

export function foodsById(foods: Food[]): Map<number, Food> {
  return new Map(foods.map((f) => [f.id, f]));
}

// Macros por ración de una receta (total de ingredientes / raciones)
export function recipeMacros(
  recipe: Recipe,
  ingredients: RecipeIngredient[],
  foods: Map<number, Food>
): Macros {
  const total = ingredients
    .filter((i) => i.recipe_id === recipe.id)
    .reduce((acc, i) => {
      const food = foods.get(i.food_id);
      return food ? addMacros(acc, foodMacros(food, Number(i.grams))) : acc;
    }, ZERO_MACROS);
  return scaleMacros(total, 1 / Math.max(1, recipe.servings));
}

// Macros de un día del plan: suma de las recetas principales (las
// alternativas no cuentan; son sustituciones, no añadidos)
export function dayMacros(
  meals: Meal[],
  recipes: Map<string, Recipe>,
  ingredients: RecipeIngredient[],
  foods: Map<number, Food>
): Macros {
  return meals.reduce((acc, m) => {
    const recipe = m.recipe_id ? recipes.get(m.recipe_id) : null;
    return recipe
      ? addMacros(acc, recipeMacros(recipe, ingredients, foods))
      : acc;
  }, ZERO_MACROS);
}

export type ShoppingItem = { food: Food; grams: number };

// Lista de la compra: agrega los gramos de los ingredientes de las recetas
// principales de los días indicados (por ración: total / raciones). Las
// alternativas se excluyen: solo se compra el menú principal.
export function shoppingList(
  days: MealPlanDay[],
  meals: Meal[],
  recipes: Map<string, Recipe>,
  ingredients: RecipeIngredient[],
  foods: Map<number, Food>
): ShoppingItem[] {
  const dayIds = new Set(days.map((d) => d.id));
  const byFood = new Map<number, number>();
  for (const meal of meals) {
    if (!dayIds.has(meal.day_id) || !meal.recipe_id) continue;
    const recipe = recipes.get(meal.recipe_id);
    if (!recipe) continue;
    const perServing = 1 / Math.max(1, recipe.servings);
    for (const ing of ingredients) {
      if (ing.recipe_id !== recipe.id) continue;
      byFood.set(
        ing.food_id,
        (byFood.get(ing.food_id) ?? 0) + Number(ing.grams) * perServing
      );
    }
  }
  return [...byFood.entries()]
    .flatMap(([foodId, grams]) => {
      const food = foods.get(foodId);
      return food ? [{ food, grams }] : [];
    })
    .sort(
      (a, b) =>
        a.food.category.localeCompare(b.food.category) ||
        a.food.name.localeCompare(b.food.name)
    );
}

// Formato compacto de macros: "520 kcal · P 32 · H 45 · G 18"
export function fmtMacros(m: Macros): string {
  return `${Math.round(m.kcal)} kcal · P ${Math.round(m.protein_g)} · H ${Math.round(
    m.carbs_g
  )} · G ${Math.round(m.fat_g)}`;
}

export function fmtGrams(grams: number): string {
  return grams >= 1000
    ? `${(grams / 1000).toFixed(1).replace(".", ",")} kg`
    : `${Math.round(grams)} g`;
}

// Día del plan que "toca" hoy: los planes se leen como menú semanal cíclico
// (día 1 = lunes); si el plan tiene menos días, se repite en ciclo.
export function todayDayIndex(numDays: number, date = new Date()): number {
  if (numDays < 1) return 1;
  const isoWeekday = (date.getDay() + 6) % 7; // 0 = lunes
  return (isoWeekday % numDays) + 1;
}

// ---------------------------------------------------------------------------
// Gasto energético
//
// Las kcal objetivo se calculan aquí y NO las estima el modelo: un LLM hace mal
// la aritmética, y aquí el error se traduce en un déficit mal puesto sobre una
// persona real. El modelo recibe el número ya hecho y solo compone el menú.
// ---------------------------------------------------------------------------

export const ACTIVITY_LEVELS: {
  key: ActivityLevel;
  label: string;
  factor: number;
}[] = [
  { key: "sedentario", label: "Sedentario (oficina, sin ejercicio)", factor: 1.2 },
  { key: "ligero", label: "Ligero (1-3 días/semana)", factor: 1.375 },
  { key: "moderado", label: "Moderado (3-5 días/semana)", factor: 1.55 },
  { key: "alto", label: "Alto (6-7 días/semana)", factor: 1.725 },
  { key: "muy_alto", label: "Muy alto (trabajo físico o doble sesión)", factor: 1.9 },
];

const ACTIVITY_FACTOR = Object.fromEntries(
  ACTIVITY_LEVELS.map((a) => [a.key, a.factor])
) as Record<ActivityLevel, number>;

export function ageFrom(birthDate: string, today = new Date()): number {
  const born = new Date(birthDate);
  let years = today.getFullYear() - born.getFullYear();
  const beforeBirthday =
    today.getMonth() < born.getMonth() ||
    (today.getMonth() === born.getMonth() && today.getDate() < born.getDate());
  if (beforeBirthday) years -= 1;
  return years;
}

// Metabolismo basal por Mifflin-St Jeor, la fórmula estándar en consulta.
export function bmr(input: {
  sex: "hombre" | "mujer";
  weightKg: number;
  heightCm: number;
  age: number;
}): number {
  const base = 10 * input.weightKg + 6.25 * input.heightCm - 5 * input.age;
  return input.sex === "hombre" ? base + 5 : base - 161;
}

// Gasto total = basal × factor de actividad.
export function tdee(input: {
  sex: "hombre" | "mujer";
  weightKg: number;
  heightCm: number;
  age: number;
  activityLevel: ActivityLevel;
}): number {
  return bmr(input) * ACTIVITY_FACTOR[input.activityLevel];
}

export type EnergyProfile = {
  sex: "hombre" | "mujer";
  weightKg: number;
  heightCm: number;
  age: number;
  activityLevel: ActivityLevel;
};

export type EnergyTarget = {
  bmr: number;
  tdee: number;
  kcal: number;
  /** true si el déficit pedido se recortó para no bajar del metabolismo basal */
  floored: boolean;
};

// kcal objetivo aplicando un ajuste porcentual sobre el gasto total.
// adjustPct negativo = déficit (perder grasa), positivo = superávit.
// Suelo de seguridad: nunca por debajo del basal, por agresivo que sea el ajuste.
export function energyTarget(
  profile: EnergyProfile,
  adjustPct: number
): EnergyTarget {
  const basal = bmr(profile);
  const total = tdee(profile);
  const raw = total * (1 + adjustPct / 100);
  const floored = raw < basal;
  return {
    bmr: Math.round(basal),
    tdee: Math.round(total),
    kcal: Math.round(floored ? basal : raw),
    floored,
  };
}

export type NutritionProfileInput = {
  sex: string | null;
  birth_date: string | null;
  height_cm: number | null;
  activity_level: string | null;
  weightKg: number | null;
};

const MISSING_LABEL: Record<string, string> = {
  sex: "sexo",
  birth_date: "fecha de nacimiento",
  height_cm: "altura",
  activity_level: "nivel de actividad",
  weightKg: "peso (regístralo en métricas)",
};

/**
 * Valida la ficha y devuelve el perfil listo para calcular, o qué falta.
 * Se usa igual en el navegador (para avisar antes de generar) y en el servidor
 * (para no generar un plan con datos inventados).
 */
export function readEnergyProfile(input: NutritionProfileInput):
  | { ok: true; profile: EnergyProfile }
  | { ok: false; missing: string[] } {
  const missing = (Object.keys(MISSING_LABEL) as (keyof NutritionProfileInput)[])
    .filter((k) => input[k] == null || input[k] === "")
    .map((k) => MISSING_LABEL[k]);
  if (missing.length) return { ok: false, missing };
  return {
    ok: true,
    profile: {
      sex: input.sex as "hombre" | "mujer",
      weightKg: Number(input.weightKg),
      heightCm: Number(input.height_cm),
      age: ageFrom(input.birth_date as string),
      activityLevel: input.activity_level as ActivityLevel,
    },
  };
}

import { requireStaffApi } from "@/lib/auth";
import { NextResponse, type NextRequest } from "next/server";

// NUT-02 (opcional): búsqueda en Open Food Facts para importar alimentos.
// Sin API key; se hace desde el servidor para evitar CORS y poner User-Agent
// (política de OFF). Devuelve macros por 100 g listas para insertar en foods.

type OffProduct = {
  code?: string | number;
  product_name?: string;
  product_name_es?: string;
  brands?: string;
  nutriments?: Record<string, number>;
};

function num(v: number | undefined): number {
  return typeof v === "number" && isFinite(v) && v >= 0 ? Math.round(v * 10) / 10 : 0;
}

export async function GET(request: NextRequest) {
  const q = request.nextUrl.searchParams.get("q")?.trim();
  if (!q || q.length > 200) return NextResponse.json({ error: "bad_request" }, { status: 400 });

  const auth = await requireStaffApi(["admin", "coach"]);
  if (!auth.ok) return auth.response;

  try {
    const url =
      "https://world.openfoodfacts.org/cgi/search.pl?action=process&json=1&search_simple=1" +
      `&page_size=10&fields=code,product_name,product_name_es,brands,nutriments` +
      `&search_terms=${encodeURIComponent(q)}`;
    const res = await fetch(url, {
      headers: { "User-Agent": "EnUno/1.0 (app de coaching; contacto del equipo)" },
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) return NextResponse.json({ error: "off_failed" }, { status: 502 });
    const data = (await res.json()) as { products?: OffProduct[] };

    const foods = (data.products ?? [])
      .map((p) => ({
        off_code: String(p.code ?? ""),
        name: [p.product_name_es || p.product_name, p.brands]
          .filter(Boolean)
          .join(" — ")
          .slice(0, 120),
        kcal: num(p.nutriments?.["energy-kcal_100g"]),
        protein_g: num(p.nutriments?.proteins_100g),
        carbs_g: num(p.nutriments?.carbohydrates_100g),
        fat_g: num(p.nutriments?.fat_100g),
        fiber_g: num(p.nutriments?.fiber_100g),
      }))
      .filter((f) => f.name && f.kcal > 0);

    return NextResponse.json({ foods });
  } catch (err) {
    console.error("[nutricion/off]", err);
    return NextResponse.json({ error: "off_failed" }, { status: 502 });
  }
}

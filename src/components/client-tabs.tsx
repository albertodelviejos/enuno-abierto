"use client";

import {
  LayoutGrid,
  CalendarCheck,
  Dumbbell,
  Apple,
  ClipboardList,
  CreditCard,
  Images,
} from "lucide-react";
import { Tabs, type TabItem } from "@/components/tabs";

/**
 * Pestañas de la ficha. `Resumen` es la ruta base (`/clientes/:id`) a
 * propósito: los enlaces que ya existen por toda la app apuntan ahí y siguen
 * valiendo. Por eso es la única `exact` — si no, se quedaría activa en todas.
 */
export function ClientTabs({ id, isCoach }: { id: string; isCoach: boolean }) {
  const base = `/clientes/${id}`;
  const items: (TabItem & { seg: string })[] = [
    { seg: "", href: base, label: "Resumen", icon: LayoutGrid, exact: true },
    { seg: "seguimiento", href: `${base}/seguimiento`, label: "Seguimiento", icon: CalendarCheck },
    { seg: "entrenamiento", href: `${base}/entrenamiento`, label: "Entrenamiento", icon: Dumbbell },
    { seg: "nutricion", href: `${base}/nutricion`, label: "Nutrición", icon: Apple },
    { seg: "formularios", href: `${base}/formularios`, label: "Formularios", icon: ClipboardList },
    { seg: "pagos", href: `${base}/pagos`, label: "Pagos", icon: CreditCard },
    { seg: "fotos", href: `${base}/fotos`, label: "Fotos", icon: Images },
  ];

  // los coaches no gestionan dinero — la RLS se lo impide igualmente
  return <Tabs items={isCoach ? items.filter((t) => t.seg !== "pagos") : items} />;
}

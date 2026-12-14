"use client";

import { Tabs } from "@/components/tabs";

// Secciones de la biblioteca. El orden es el del trabajo real del coach:
// primero lo que compone (ejercicios → rutinas → programas) y luego los extras.
const SECCIONES = [
  // exact: /biblioteca es la base y sería prefijo de todas las demás
  { href: "/biblioteca", label: "Ejercicios", exact: true },
  { href: "/biblioteca/rutinas", label: "Rutinas" },
  { href: "/biblioteca/programas", label: "Programas" },
  { href: "/biblioteca/cardio", label: "Cardio" },
  { href: "/biblioteca/videos", label: "Vídeos" },
];

export function LibraryTabs() {
  return <Tabs items={SECCIONES} />;
}

"use client";
import { Printer } from "lucide-react";

export function PrintButton() {
  return (
    <button
      onClick={() => window.print()}
      className="rounded-button border border-border px-3 py-1.5 text-sm print:hidden"
    >
      <Printer className="inline h-4 w-4 shrink-0 align-[-3px]" aria-hidden="true" /> Imprimir / PDF
    </button>
  );
}

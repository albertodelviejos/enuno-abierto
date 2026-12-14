"use client";

import { createClient } from "@/lib/supabase/client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { Profile } from "@/lib/types";

export function ProfileForm({
  profile,
  email,
}: {
  profile: Profile;
  email: string;
}) {
  const router = useRouter();
  const [fullName, setFullName] = useState(profile.full_name);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSaved(false);
    const supabase = createClient();
    const { error } = await supabase
      .from("profiles")
      .update({ full_name: fullName })
      .eq("id", profile.id);
    if (error) {
      setError(error.message);
      return;
    }
    setSaved(true);
    router.refresh();
  }

  async function signOut() {
    const supabase = createClient();
    await supabase.auth.signOut();
    router.push("/login");
    router.refresh();
  }

  return (
    <div className="space-y-6">
      <form onSubmit={save} className="space-y-3">
        <div className="space-y-1">
          <label className="text-sm opacity-60">Email</label>
          <input
            type="email"
            value={email}
            disabled
            className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm opacity-60"
          />
        </div>
        <div className="space-y-1">
          <label className="text-sm opacity-60">Nombre completo</label>
          <input
            type="text"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            className="w-full rounded-lg border border-border bg-transparent px-3 py-2 text-sm outline-none"
          />
        </div>
        <div className="space-y-1">
          <label className="text-sm opacity-60">Rol</label>
          <input
            type="text"
            value={profile.role}
            disabled
            className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm opacity-60 capitalize"
          />
        </div>
        {error && <p className="text-sm text-danger">{error}</p>}
        {saved && <p className="text-sm text-success">Guardado ✓</p>}
        <button
          type="submit"
          className="rounded-button bg-action text-action-ink px-4 py-2 text-sm font-medium"
        >
          Guardar
        </button>
      </form>

      <button
        onClick={signOut}
        className="rounded-button border border-border px-4 py-2 text-sm hover:bg-hovered"
      >
        Cerrar sesión
      </button>
    </div>
  );
}

import { createClient } from "@/lib/supabase/server";
import { TemplatesManager } from "@/components/templates-manager";
import { StoriesManager } from "@/components/stories-manager";
import { ClientResourcesManager } from "@/components/client-resources-manager";
import { InternalResourcesManager } from "@/components/internal-resources-manager";

export default async function RecursosPage() {
  const supabase = await createClient();
  const [
    { data: templates },
    { data: stories },
    { data: clientResources },
    { data: internalResources },
  ] = await Promise.all([
    supabase.from("message_templates").select("*").order("id"),
    supabase.from("success_stories").select("*").order("name"),
    supabase.from("client_resources").select("*").order("position").order("id"),
    supabase.from("internal_resources").select("*").order("created_at", { ascending: false }),
  ]);

  return (
    <div className="max-w-3xl space-y-8">
      <h1 className="text-xl font-semibold">Recursos</h1>
      <ClientResourcesManager
        resources={clientResources ?? []}
      />
      <InternalResourcesManager
        resources={internalResources ?? []}
      />
      <TemplatesManager templates={templates ?? []} />
      <StoriesManager stories={stories ?? []} />
    </div>
  );
}

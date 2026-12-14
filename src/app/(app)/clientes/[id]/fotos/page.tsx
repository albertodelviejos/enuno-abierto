import { FotosProgreso } from "@/components/fotos-progreso";

export default async function ClienteFotosPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <FotosProgreso clientId={id} canUpload={false} />;
}

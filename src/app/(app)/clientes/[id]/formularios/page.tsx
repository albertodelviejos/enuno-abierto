import { FormsSection } from "@/components/forms-section";
import { getClientHeader, getClientForms } from "@/lib/client-detail";
import { myAccountOrigin } from "@/lib/account-url-server";

export default async function ClienteFormulariosPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const { c } = await getClientHeader(id);
  const { forms, periodicSubmissions, formRequests } = await getClientForms(id);
  const appOrigin = await myAccountOrigin();

  return (
    <FormsSection
      forms={forms}
      submissions={periodicSubmissions}
      requests={formRequests}
      clientId={id}
      clientName={c.full_name}
      clientPhone={c.phone}
      appOrigin={appOrigin}
    />
  );
}

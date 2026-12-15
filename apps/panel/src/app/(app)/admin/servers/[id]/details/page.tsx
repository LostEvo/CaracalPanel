import { notFound } from "next/navigation";
import { requireAdminPermission } from "@/server/auth/guards";
import { getServerDetail, listOwnerOptions } from "@/server/services/servers";
import { DetailsForm } from "./details-form";

export default async function AdminServerDetailsPage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdminPermission("servers.manage");
  const { id } = await params;
  const [server, owners] = await Promise.all([getServerDetail(id), listOwnerOptions()]);
  if (!server) {
    notFound();
  }
  return (
    <DetailsForm
      owners={owners}
      values={{
        id: server.id,
        name: server.name,
        description: server.description ?? "",
        externalId: server.externalId ?? "",
        owner: server.owner.username,
      }}
    />
  );
}

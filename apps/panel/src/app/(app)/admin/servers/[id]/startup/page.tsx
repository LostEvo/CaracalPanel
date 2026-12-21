import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Notice } from "@/components/ui/notice";
import { carryOverVariables } from "@/lib/egg-change";
import { requireAdminPermission } from "@/server/auth/guards";
import {
  effectiveVariables,
  eggImages,
  getEggForChange,
  getServerDetail,
  listEggChoices,
} from "@/server/services/servers";
import { EggChangeForm } from "./egg-change-form";
import { EggPicker } from "./egg-picker";
import { StartupForm } from "./startup-form";

export default async function AdminServerStartupPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ egg?: string; eggChanged?: string }>;
}) {
  await requireAdminPermission("servers.manage");
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const [server, t] = await Promise.all([getServerDetail(id), getTranslations("admin.servers.egg")]);
  if (!server) {
    notFound();
  }
  const current = effectiveVariables(server);

  // Vorschau des Wechsels auf ein anderes Egg
  const target =
    query.egg && query.egg !== server.eggId ? await getEggForChange(query.egg.slice(0, 32)) : null;
  if (target) {
    const images = eggImages(target.dockerImages);
    const values = carryOverVariables(current, target.variables);
    return (
      <EggChangeForm
        id={server.id}
        eggId={target.id}
        from={server.egg.name}
        to={target.name}
        startup={target.startup}
        image={images.some((entry) => entry.image === server.image) ? server.image : (images[0]?.image ?? "")}
        images={images}
        variables={target.variables.map((variable) => ({
          envName: variable.envName,
          name: variable.name,
          description: variable.description,
          rules: variable.rules,
          value: values[variable.envName] ?? variable.defaultValue,
          editable: true,
        }))}
      />
    );
  }

  const eggs = await listEggChoices();
  return (
    <div className="grid gap-5">
      {query.eggChanged ? (
        <Notice tone="positive">
          {t(query.eggChanged === "reinstall" ? "changedReinstall" : "changed")}
        </Notice>
      ) : null}
      <Card>
        <CardHeader>
          <div className="space-y-0.5">
            <CardTitle>{t("title")}</CardTitle>
            <CardDescription>{t("description")}</CardDescription>
          </div>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm">{t("current", { egg: `${server.egg.nest.name} / ${server.egg.name}` })}</p>
          <EggPicker
            serverId={server.id}
            currentEggId={server.eggId}
            eggs={eggs.map((egg) => ({ id: egg.id, name: egg.name, nest: egg.nest.name }))}
          />
        </CardContent>
      </Card>
      <StartupForm
        id={server.id}
        startup={server.startup}
        image={server.image}
        images={eggImages(server.egg.dockerImages)}
        variables={current.map((variable) => ({
          envName: variable.envName,
          name: variable.name,
          description: variable.description,
          rules: variable.rules,
          value: variable.value,
          editable: true,
        }))}
      />
    </div>
  );
}

import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { getQueryClient, HydrateClient, prefetch, trpc } from "@/lib/trpc/server";
import { hasRole } from "@/server/trpc/init";
import { GeneralSettings } from "./general-settings";
import { HeatmapSettings } from "./heatmap-settings";
import { InviteSettings } from "./invite-settings";
import { WebhookSettings } from "./webhook-settings";
import { MemberSettings } from "./member-settings";
import { DangerZone } from "./danger-zone";

export async function generateMetadata() {
  return { title: (await getTranslations("settings"))("title") };
}

export default async function GroupSettingsPage({ params }: PageProps<"/g/[groupId]/settings">) {
  const { groupId } = await params;
  const group = await getQueryClient()
    .fetchQuery(trpc.group.get.queryOptions({ groupId }))
    .catch(() => null);
  if (!group) notFound();
  const isAdmin = hasRole(group.myRole, "ADMIN");
  if (isAdmin) await prefetch(trpc.group.listInvites.queryOptions({ groupId }));
  const t = await getTranslations("settings");

  return (
    <HydrateClient>
      <div className="mx-auto w-full max-w-3xl space-y-10 px-4 py-8">
        <h1 className="text-2xl font-semibold tracking-tight">{t("title")}</h1>
        {!isAdmin && <p className="text-sm text-muted-foreground">{t("adminOnly")}</p>}
        <GeneralSettings groupId={groupId} />
        <HeatmapSettings groupId={groupId} />
        <MemberSettings groupId={groupId} />
        {isAdmin && <InviteSettings groupId={groupId} />}
        {isAdmin && <WebhookSettings groupId={groupId} />}
        <DangerZone groupId={groupId} />
      </div>
    </HydrateClient>
  );
}

import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { SessionList } from "@/components/sessions/session-list";
import { getQueryClient, HydrateClient, prefetch, trpc } from "@/lib/trpc/server";

export async function generateMetadata() {
  return { title: (await getTranslations("sessions"))("title") };
}

export default async function SessionsPage({ params }: PageProps<"/g/[groupId]/sessions">) {
  const { groupId } = await params;
  const group = await getQueryClient()
    .fetchQuery(trpc.group.get.queryOptions({ groupId }))
    .catch(() => null);
  if (!group) notFound();
  await prefetch(trpc.session.overview.queryOptions({ groupId }));
  return (
    <HydrateClient>
      <SessionList groupId={groupId} />
    </HydrateClient>
  );
}

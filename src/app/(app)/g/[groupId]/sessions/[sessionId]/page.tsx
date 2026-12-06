import { notFound } from "next/navigation";
import { SessionDetail } from "@/components/sessions/session-detail";
import { getQueryClient, HydrateClient, prefetch, trpc } from "@/lib/trpc/server";

export async function generateMetadata({ params }: PageProps<"/g/[groupId]/sessions/[sessionId]">) {
  const { groupId, sessionId } = await params;
  const s = await getQueryClient()
    .fetchQuery(trpc.session.get.queryOptions({ groupId, sessionId }))
    .catch(() => null);
  return { title: s?.title };
}

export default async function SessionPage({ params }: PageProps<"/g/[groupId]/sessions/[sessionId]">) {
  const { groupId, sessionId } = await params;
  const qc = getQueryClient();
  const [group, session] = await Promise.all([
    qc.fetchQuery(trpc.group.get.queryOptions({ groupId })).catch(() => null),
    qc.fetchQuery(trpc.session.get.queryOptions({ groupId, sessionId })).catch(() => null),
  ]);
  if (!group || !session) notFound();
  await prefetch(trpc.session.attendance.queryOptions({ groupId, sessionId }));
  return (
    <HydrateClient>
      <SessionDetail groupId={groupId} sessionId={sessionId} />
    </HydrateClient>
  );
}

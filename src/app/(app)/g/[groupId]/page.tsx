import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { GroupCalendar } from "@/components/calendar/group-calendar";
import { getQueryClient, HydrateClient, trpc } from "@/lib/trpc/server";
import { getSession } from "@/server/auth";

export default async function GroupCalendarPage({ params }: PageProps<"/g/[groupId]">) {
  const { groupId } = await params;
  const session = await getSession();
  if (!session) redirect("/login");
  const group = await getQueryClient()
    .fetchQuery(trpc.group.get.queryOptions({ groupId }))
    .catch(() => null);
  if (!group) notFound();

  return (
    <HydrateClient>
      <h1 className="sr-only" data-testid="group-title">
        {group.name}
      </h1>
      <Suspense>
        <GroupCalendar groupId={groupId} userId={session.user.id} />
      </Suspense>
    </HydrateClient>
  );
}

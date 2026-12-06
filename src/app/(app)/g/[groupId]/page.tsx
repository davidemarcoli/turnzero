import { eq } from "drizzle-orm";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { GroupCalendar } from "@/components/calendar/group-calendar";
import { getQueryClient, HydrateClient, trpc } from "@/lib/trpc/server";
import { getSession } from "@/server/auth";
import { db } from "@/server/db";
import { user } from "@/server/db/schema";

export default async function GroupCalendarPage({ params }: PageProps<"/g/[groupId]">) {
  const { groupId } = await params;
  const session = await getSession();
  if (!session) redirect("/login");
  const group = await getQueryClient()
    .fetchQuery(trpc.group.get.queryOptions({ groupId }))
    .catch(() => null);
  if (!group) notFound();
  // Read fresh from the DB (the session cookie cache may still hold an old value).
  const me = await db.query.user.findFirst({
    where: eq(user.id, session.user.id),
    columns: { tourCompletedAt: true },
  });

  return (
    <HydrateClient>
      <h1 className="sr-only" data-testid="group-title">
        {group.name}
      </h1>
      <Suspense>
        <GroupCalendar groupId={groupId} userId={session.user.id} showTour={!me?.tourCompletedAt} />
      </Suspense>
    </HydrateClient>
  );
}

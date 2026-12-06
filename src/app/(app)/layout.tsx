import { redirect } from "next/navigation";
import { AppHeader, MobileTabBar } from "@/components/app/app-header";
import { HydrateClient, prefetch, trpc } from "@/lib/trpc/server";
import { getSession } from "@/server/auth";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const session = await getSession();
  if (!session) redirect("/login");
  await prefetch(trpc.group.list.queryOptions());

  return (
    <HydrateClient>
      <div className="flex min-h-dvh flex-col">
        <AppHeader user={{ name: session.user.name, image: session.user.image }} />
        <main className="flex flex-1 flex-col pb-(--tabbar-h)">{children}</main>
        <MobileTabBar />
      </div>
    </HydrateClient>
  );
}

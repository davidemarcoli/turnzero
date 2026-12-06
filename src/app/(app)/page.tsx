import { PlusIcon, UsersIcon } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { Button } from "@/components/ui/button";
import { serverCaller } from "@/lib/trpc/server";
import { getSession } from "@/server/auth";

export default async function HomePage() {
  const [session, caller, t] = await Promise.all([getSession(), serverCaller(), getTranslations()]);
  const groups = await caller.group.list();
  if (groups.length === 1) redirect(`/g/${groups[0].id}`);

  return (
    <div className="mx-auto w-full max-w-2xl px-4 py-10">
      <h1 className="text-2xl font-semibold tracking-tight">
        {t("home.welcome", { name: session?.user.name ?? "" })}
      </h1>

      {groups.length === 0 ? (
        <div className="mt-8 rounded-xl border border-dashed p-10 text-center">
          <UsersIcon className="mx-auto size-10 text-muted-foreground" />
          <h2 className="mt-4 font-medium">{t("home.noGroupsTitle")}</h2>
          <p className="mx-auto mt-1 max-w-sm text-sm text-muted-foreground">{t("home.noGroupsBody")}</p>
          <Button className="mt-6" size="lg" nativeButton={false}
                  render={<Link href="/groups/new" />}>
            <PlusIcon />
            {t("nav.newGroup")}
          </Button>
        </div>
      ) : (
        <ul className="mt-6 divide-y rounded-xl border">
          {groups.map((g) => (
            <li key={g.id}>
              <Link
                href={`/g/${g.id}`}
                className="flex items-center justify-between px-4 py-3 transition-colors hover:bg-muted/50"
              >
                <span className="font-medium">{g.name}</span>
                <span className="text-sm text-muted-foreground">
                  {t("home.members", { count: g.memberCount })} · {t(`roles.${g.role}`)}
                </span>
              </Link>
            </li>
          ))}
          <li>
            <Link
              href="/groups/new"
              className="flex items-center gap-2 px-4 py-3 text-sm text-muted-foreground hover:bg-muted/50 hover:text-foreground"
            >
              <PlusIcon className="size-4" />
              {t("nav.newGroup")}
            </Link>
          </li>
        </ul>
      )}
    </div>
  );
}

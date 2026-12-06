"use client";

import { useQuery } from "@tanstack/react-query";
import { CalendarDaysIcon, ChevronsUpDownIcon, DicesIcon, PlusIcon, SettingsIcon } from "lucide-react";
import Link from "next/link";
import { useParams, usePathname, useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect } from "react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useTRPC } from "@/lib/trpc/client";
import { cn } from "@/lib/utils";
import { Logo } from "./logo";
import { UserMenu } from "./user-menu";

function useGroupNav() {
  const t = useTranslations("nav");
  const pathname = usePathname();
  const { groupId } = useParams<{ groupId?: string }>();
  if (!groupId) return [];
  return [
    { href: `/g/${groupId}`, label: t("calendar"), icon: CalendarDaysIcon, exact: true },
    { href: `/g/${groupId}/sessions`, label: t("sessions"), icon: DicesIcon, exact: false },
    { href: `/g/${groupId}/settings`, label: t("settings"), icon: SettingsIcon, exact: false },
  ].map((i) => ({ ...i, active: i.exact ? pathname === i.href : pathname.startsWith(i.href) }));
}

export function AppHeader({ user }: { user: { name: string; image?: string | null } }) {
  const t = useTranslations("nav");
  const trpc = useTRPC();
  const router = useRouter();
  const { groupId } = useParams<{ groupId?: string }>();
  const { data: groups = [] } = useQuery(trpc.group.list.queryOptions());
  const current = groups.find((g) => g.id === groupId);
  const nav = useGroupNav();

  return (
    <header className="sticky top-0 z-40 border-b bg-background/80 backdrop-blur supports-backdrop-filter:bg-background/60">
      <div className="flex h-14 items-center gap-1 px-2 sm:gap-2 sm:px-4">
        <Link href="/" className="flex size-10 shrink-0 items-center justify-center sm:mr-1 sm:size-auto" aria-label="Home">
          <Logo className="max-sm:[&>span]:sr-only" />
        </Link>
        <span className="text-muted-foreground/50 max-sm:hidden">/</span>
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button
                variant="ghost"
                size="lg"
                className="h-10 min-w-0 px-2 max-sm:flex-1 max-sm:justify-start sm:max-w-56"
                data-testid="group-switcher"
              />
            }
          >
            <span className="truncate font-semibold sm:font-medium">{current?.name ?? t("groups")}</span>
            <ChevronsUpDownIcon className="text-muted-foreground" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-64 max-w-[calc(100vw-1rem)]">
            <DropdownMenuGroup>
              <DropdownMenuLabel>{t("switchGroup")}</DropdownMenuLabel>
              {groups.map((g) => (
                <DropdownMenuItem key={g.id} className="min-h-10" onClick={() => router.push(`/g/${g.id}`)}>
                  <span className="truncate">{g.name}</span>
                </DropdownMenuItem>
              ))}
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
            <DropdownMenuItem className="min-h-10" onClick={() => router.push("/groups/new")}>
              <PlusIcon />
              {t("newGroup")}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>

        <nav className="ml-2 hidden items-center gap-1 sm:flex">
          {nav.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className={cn(
                "inline-flex h-9 items-center gap-1.5 rounded-md px-3 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground",
                item.active && "bg-muted text-foreground",
              )}
            >
              <item.icon className="size-4" />
              {item.label}
            </Link>
          ))}
        </nav>

        <div className="flex shrink-0 items-center sm:ml-auto">
          <UserMenu user={user} />
        </div>
      </div>
    </header>
  );
}

/** Phones: primary navigation as a bottom tab bar (hidden in focused modes such as painting). */
export function MobileTabBar() {
  const nav = useGroupNav();
  const visible = nav.length > 0;
  useEffect(() => {
    if (!visible) return;
    document.documentElement.dataset.tabbar = "";
    return () => {
      delete document.documentElement.dataset.tabbar;
    };
  }, [visible]);
  if (!visible) return null;
  return (
    <nav
      className="mobile-tabbar fixed inset-x-0 bottom-0 z-40 border-t bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur sm:hidden"
      data-testid="mobile-tabbar"
    >
      <ul className="grid h-15 grid-cols-3">
        {nav.map((item) => (
          <li key={item.href}>
            <Link
              href={item.href}
              aria-current={item.active ? "page" : undefined}
              className={cn(
                "flex h-full flex-col items-center justify-center gap-1 text-[11px] font-medium text-muted-foreground transition-colors",
                item.active && "text-foreground",
              )}
            >
              <item.icon className={cn("size-5", item.active && "stroke-[2.25]")} />
              {item.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

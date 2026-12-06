"use client";

import { useQuery } from "@tanstack/react-query";
import { CalendarDaysIcon, ChevronsUpDownIcon, DicesIcon, PlusIcon, SettingsIcon } from "lucide-react";
import Link from "next/link";
import { useParams, usePathname, useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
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

export function AppHeader({ user }: { user: { name: string; image?: string | null } }) {
  const t = useTranslations("nav");
  const trpc = useTRPC();
  const router = useRouter();
  const pathname = usePathname();
  const { groupId } = useParams<{ groupId?: string }>();
  const { data: groups = [] } = useQuery(trpc.group.list.queryOptions());
  const current = groups.find((g) => g.id === groupId);

  const nav = groupId
    ? [
        { href: `/g/${groupId}`, label: t("calendar"), icon: CalendarDaysIcon, exact: true },
        { href: `/g/${groupId}/sessions`, label: t("sessions"), icon: DicesIcon },
        { href: `/g/${groupId}/settings`, label: t("settings"), icon: SettingsIcon },
      ]
    : [];

  return (
    <header className="sticky top-0 z-40 border-b bg-background/80 backdrop-blur supports-backdrop-filter:bg-background/60">
      <div className="flex h-14 items-center gap-2 px-3 sm:px-4">
        <Link href="/" className="mr-1 shrink-0" aria-label="Home">
          <Logo className="max-sm:[&>span]:sr-only" />
        </Link>
        <span className="text-muted-foreground/50">/</span>
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button variant="ghost" size="lg" className="max-w-48 min-w-0 px-2" data-testid="group-switcher" />
            }
          >
            <span className="truncate">{current?.name ?? t("groups")}</span>
            <ChevronsUpDownIcon className="text-muted-foreground" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-60">
            <DropdownMenuGroup>
              <DropdownMenuLabel>{t("switchGroup")}</DropdownMenuLabel>
              {groups.map((g) => (
                <DropdownMenuItem key={g.id} onClick={() => router.push(`/g/${g.id}`)}>
                  <span className="truncate">{g.name}</span>
                </DropdownMenuItem>
              ))}
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => router.push("/groups/new")}>
              <PlusIcon />
              {t("newGroup")}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>

        <nav className="ml-2 hidden items-center gap-1 sm:flex">
          {nav.map((item) => {
            const active = item.exact ? pathname === item.href : pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  "inline-flex h-9 items-center gap-1.5 rounded-md px-3 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground",
                  active && "bg-muted text-foreground",
                )}
              >
                <item.icon className="size-4" />
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="ml-auto flex items-center gap-1">
          {nav.length > 0 && (
            <div className="flex sm:hidden">
              {nav.map((item) => (
                <Button
                  key={item.href}
                  variant="ghost"
                  size="icon-lg"
                  className="size-11"
                  aria-label={item.label}
                  nativeButton={false}
                  render={<Link href={item.href} />}
                >
                  <item.icon />
                </Button>
              ))}
            </div>
          )}
          <UserMenu user={user} />
        </div>
      </div>
    </header>
  );
}

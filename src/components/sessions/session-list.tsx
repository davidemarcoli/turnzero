"use client";

import { useSuspenseQuery } from "@tanstack/react-query";
import { CalendarDaysIcon, MapPinIcon } from "lucide-react";
import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { useTRPC } from "@/lib/trpc/client";
import { cn } from "@/lib/utils";
import { StatusBadge } from "./status-badge";

export function SessionList({ groupId }: { groupId: string }) {
  const t = useTranslations("sessions");
  const format = useFormatter();
  const trpc = useTRPC();
  const { data: group } = useSuspenseQuery(trpc.group.get.queryOptions({ groupId }));
  const { data } = useSuspenseQuery(trpc.session.overview.queryOptions({ groupId }));
  const tz = group.timezone;

  const list = (items: typeof data.upcoming, empty: string) =>
    items.length === 0 ? (
      <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">{empty}</p>
    ) : (
      <ul className="divide-y rounded-xl border">
        {items.map((s) => (
          <li key={s.id}>
            <Link
              href={`/g/${groupId}/sessions/${s.id}`}
              className={cn(
                "flex items-center gap-4 px-4 py-3 transition-colors hover:bg-muted/50",
                s.status === "CANCELLED" && "opacity-60",
              )}
            >
              <div className="w-12 shrink-0 text-center">
                <div className="text-xs text-muted-foreground uppercase">
                  {format.dateTime(s.startsAt, { timeZone: tz, month: "short" })}
                </div>
                <div className="text-xl font-semibold tabular-nums">
                  {format.dateTime(s.startsAt, { timeZone: tz, day: "numeric" })}
                </div>
              </div>
              <div className="min-w-0 flex-1">
                <div className={cn("truncate font-medium", s.status === "CANCELLED" && "line-through")}>{s.title}</div>
                <div className="flex flex-wrap items-center gap-x-3 text-sm text-muted-foreground">
                  <span>
                    {format.dateTime(s.startsAt, { timeZone: tz, weekday: "short" })},{" "}
                    {format.dateTime(s.startsAt, { timeZone: tz, timeStyle: "short" })}–
                    {format.dateTime(s.endsAt, { timeZone: tz, timeStyle: "short" })}
                  </span>
                  {s.location && (
                    <span className="flex items-center gap-1">
                      <MapPinIcon className="size-3.5" />
                      {s.location}
                    </span>
                  )}
                </div>
              </div>
              <StatusBadge status={s.status} className="max-sm:hidden" />
            </Link>
          </li>
        ))}
      </ul>
    );

  return (
    <div className="mx-auto w-full max-w-3xl space-y-8 px-4 py-8">
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-2xl font-semibold tracking-tight">{t("title")}</h1>
        <Button variant="outline" nativeButton={false} render={<Link href={`/g/${groupId}`} />}>
          <CalendarDaysIcon />
          {t("openCalendar")}
        </Button>
      </div>
      <section className="space-y-3">
        <h2 className="text-sm font-medium text-muted-foreground">{t("upcoming")}</h2>
        {list(data.upcoming, t("emptyUpcoming"))}
      </section>
      <section className="space-y-3">
        <h2 className="text-sm font-medium text-muted-foreground">{t("past")}</h2>
        {list(data.past, t("emptyPast"))}
      </section>
    </div>
  );
}

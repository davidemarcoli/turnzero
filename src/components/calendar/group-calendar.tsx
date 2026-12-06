"use client";

import { useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { PlusIcon } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { useCallback, useMemo, useState } from "react";
import { DayNoteDialog } from "@/components/sessions/day-note-dialog";
import { defaultDraft, SessionDialog, type SessionDraft } from "@/components/sessions/session-dialog";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { addDays, createLocalPartsResolver, isValidISODate, localToInstant, startOfDayInstant } from "@/lib/calendar";
import { useTRPC } from "@/lib/trpc/client";
import { cn } from "@/lib/utils";
import { CalendarView } from "./calendar-view";
import { useCalendarFormat } from "./use-format";

const localParts = createLocalPartsResolver();

/** Calendar + group features: session overlays, day notes, "plan session". */
export function GroupCalendar({ groupId, userId, showTour }: { groupId: string; userId: string; showTour: boolean }) {
  const t = useTranslations();
  const fmt = useCalendarFormat();
  const trpc = useTRPC();
  const params = useSearchParams();
  const { data: group } = useSuspenseQuery(trpc.group.get.queryOptions({ groupId }));
  const tz = group.timezone;
  const editing = params.get("mode") === "edit";
  const [range, setRange] = useState<{ from: string; days: number } | null>(null);
  const [draft, setDraft] = useState<SessionDraft | null>(null);
  const [noteDate, setNoteDate] = useState<string | null>(null);

  const bounds = useMemo(
    () =>
      range && {
        from: new Date(startOfDayInstant(range.from, tz)),
        to: new Date(startOfDayInstant(addDays(range.from, range.days), tz)),
        lastDate: addDays(range.from, range.days - 1),
      },
    [range, tz],
  );
  const sessions = useQuery({
    ...trpc.session.list.queryOptions({ groupId, from: bounds?.from ?? new Date(0), to: bounds?.to ?? new Date(0) }),
    enabled: !!bounds,
  });
  const notes = useQuery({
    ...trpc.note.list.queryOptions({ groupId, from: range?.from ?? "2000-01-01", to: bounds?.lastDate ?? "2000-01-01" }),
    enabled: !!bounds,
  });
  const noteMap = useMemo(() => new Map(notes.data?.map((n) => [n.date, n.text])), [notes.data]);

  const confirmedOn = useCallback(
    (date: string) =>
      sessions.data?.filter((s) => s.status === "CONFIRMED" && localParts(s.startsAt.getTime(), tz).date === date)
        .length ?? 0,
    [sessions.data, tz],
  );

  const renderDayOverlay = useCallback(
    (date: string, rows: number[]) => {
      const dayStart = startOfDayInstant(date, tz);
      const dayEnd = startOfDayInstant(addDays(date, 1), tz);
      const first = rows[0];
      const last = rows[rows.length - 1] + 30;
      return sessions.data
        ?.filter((s) => s.startsAt.getTime() < dayEnd && s.endsAt.getTime() > dayStart)
        .map((s) => {
          const startMin = s.startsAt.getTime() <= dayStart ? 0 : localParts(s.startsAt.getTime(), tz).minute;
          const endMin = s.endsAt.getTime() >= dayEnd ? 1440 : localParts(s.endsAt.getTime(), tz).minute || 1440;
          const a = Math.max(startMin, first);
          const b = Math.min(endMin, last);
          if (b <= a) return null;
          return (
            // The frame is click-through so heatmap slots underneath stay usable; only the chip links.
            <div
              key={s.id}
              data-testid="session-overlay"
              data-status={s.status}
              className={cn(
                "pointer-events-none absolute inset-x-0.5 z-[5] rounded-md border-2",
                s.status === "CONFIRMED" && "border-session bg-session/8",
                s.status === "PROPOSED" && "border-dashed border-session",
                s.status === "CANCELLED" && "border-dashed border-muted-foreground/40",
                editing && "opacity-50",
              )}
              style={{
                top: `calc(var(--row-h) * ${(a - first) / 30} + 1px)`,
                height: `calc(var(--row-h) * ${(b - a) / 30} - 2px)`,
              }}
            >
              <Link
                href={`/g/${groupId}/sessions/${s.id}`}
                className={cn(
                  "m-0.5 block max-w-[calc(100%-4px)] overflow-hidden rounded-sm bg-background/90 px-1.5 py-0.5 text-[11px] leading-tight shadow-xs hover:bg-background",
                  s.status === "CANCELLED" && "text-muted-foreground line-through",
                  editing ? "pointer-events-none" : "pointer-events-auto",
                )}
              >
                <span className="block truncate font-semibold">
                  {s.status === "CONFIRMED" && "✓ "}
                  {s.title}
                </span>
                <span className="block truncate text-muted-foreground">
                  {fmt.time(localParts(s.startsAt.getTime(), tz).minute)}–{fmt.time(localParts(s.endsAt.getTime(), tz).minute)}
                </span>
              </Link>
            </div>
          );
        });
    },
    [editing, fmt, groupId, sessions.data, tz],
  );

  const date = params.get("date");
  const newSession = () => {
    const base = date && isValidISODate(date) ? date : null;
    setDraft(base ? { start: localToInstant(base, 19 * 60, tz), end: localToInstant(base, 23 * 60, tz) } : defaultDraft(tz));
  };

  return (
    <>
      <CalendarView
        groupId={groupId}
        userId={userId}
        autoStartTour={showTour}
        ext={{
          onRangeChange: setRange,
          onPlan: (req) => setDraft({ start: req.start, end: req.end }),
          onDayHeaderClick: setNoteDate,
          dayHasNote: (d) => noteMap.has(d),
          confirmedOn,
          renderDayOverlay,
          toolbarExtra: (
            <Tooltip>
              <TooltipTrigger
                render={<Button className="h-11 sm:h-8" onClick={newSession} data-testid="new-session" />}
              >
                <PlusIcon />
                <span className="max-sm:sr-only">{t("sessions.new")}</span>
              </TooltipTrigger>
              <TooltipContent>{t("sessions.newTitle")}</TooltipContent>
            </Tooltip>
          ),
        }}
      />
      <SessionDialog
        groupId={groupId}
        timezone={tz}
        members={group.members}
        canConfirm={group.myRole !== "MEMBER"}
        draft={draft}
        onOpenChange={(o) => !o && setDraft(null)}
      />
      <DayNoteDialog
        groupId={groupId}
        date={noteDate}
        initial={noteDate ? (noteMap.get(noteDate) ?? "") : ""}
        onOpenChange={(o) => !o && setNoteDate(null)}
      />
    </>
  );
}

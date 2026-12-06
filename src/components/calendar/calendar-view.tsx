"use client";

import { keepPreviousData, useQuery, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import {
  CalendarDaysIcon,
  CalendarRangeIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  ChevronsDownUpIcon,
  ChevronsUpDownIcon,
  CircleHelpIcon,
  PaintbrushIcon,
  UsersIcon,
} from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Segmented } from "@/components/app/segmented";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useMediaQuery, useVisibleDayCount } from "@/hooks/use-media-query";
import {
  addDays,
  addMonths,
  isoWeek,
  isValidISODate,
  monthGridStart,
  startOfWeek,
  todayIn,
} from "@/lib/calendar";
import { useTRPC } from "@/lib/trpc/client";
import { scoreInstants } from "./grid-model";
import { Legend } from "./legend";
import { MemberFilter } from "./member-filter";
import { MonthGrid } from "./month-grid";
import { PaintToolbar } from "./paint-toolbar";
import { RulesDialog } from "./rules-dialog";
import { SlotDetail, type PlanRequest } from "./slot-detail";
import { BRUSHES, type Brush, type CalendarMode, type CalendarViewKind, type CellRef } from "./types";
import { useAvailabilityEditor } from "./use-availability-editor";
import { useCalendarTour } from "./use-calendar-tour";
import { useCalendarFormat } from "./use-format";
import { WeekGrid, type WeekGridProps } from "./week-grid";

export type CalendarExtensions = {
  onPlan?: (req: PlanRequest) => void;
  onDayHeaderClick?: (date: string) => void;
  dayHasNote?: (date: string) => boolean;
  confirmedOn?: (date: string) => number;
  renderDayOverlay?: WeekGridProps["renderDayOverlay"];
  /** Called with the currently visible local date range [from, from + days). */
  onRangeChange?: (range: { from: string; days: number }) => void;
  toolbarExtra?: React.ReactNode;
};

export function CalendarView({
  groupId,
  userId,
  autoStartTour = false,
  ext = {},
}: {
  groupId: string;
  userId: string;
  autoStartTour?: boolean;
  ext?: CalendarExtensions;
}) {
  const t = useTranslations();
  const fmt = useCalendarFormat();
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const { data: group } = useSuspenseQuery(trpc.group.get.queryOptions({ groupId }));

  const today = useMemo(() => todayIn(group.timezone), [group.timezone]);
  const paramDate = params.get("date");
  const date = paramDate && isValidISODate(paramDate) ? paramDate : today;
  const view: CalendarViewKind = params.get("view") === "month" ? "month" : "week";
  const mode: CalendarMode = params.get("mode") === "edit" ? "edit" : "heatmap";

  const setParams = useCallback(
    (patch: Record<string, string | null>) => {
      const next = new URLSearchParams(params.toString());
      for (const [k, v] of Object.entries(patch)) {
        if (v == null) next.delete(k);
        else next.set(k, v);
      }
      const qs = next.toString();
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    },
    [params, pathname, router],
  );

  const dayCount = useVisibleDayCount();
  const finePointer = useMediaQuery("(pointer: fine)", true);
  const [touchPaint, setTouchPaint] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [brush, setBrush] = useState<Brush>("YES");
  const [filter, setFilter] = useState<Set<string> | null>(null);
  const [selected, setSelected] = useState<{ cell: CellRef; anchor: HTMLElement } | null>(null);
  const [rulesOpen, setRulesOpen] = useState(false);

  const range = useMemo(() => {
    if (view === "month") return { from: monthGridStart(date), days: 42 };
    return { from: dayCount === 7 ? startOfWeek(date) : date, days: dayCount };
  }, [view, date, dayCount]);
  const step = (dir: 1 | -1) =>
    setParams({ date: view === "month" ? addMonths(date, dir) : addDays(date, dir * dayCount) });

  const { onRangeChange } = ext;
  useEffect(() => onRangeChange?.(range), [range, onRangeChange]);

  const query = useQuery({
    ...trpc.availability.range.queryOptions({ groupId, ...range }),
    placeholderData: keepPreviousData,
  });

  // Prefetch neighbours for instant navigation.
  useEffect(() => {
    const neighbours =
      view === "month"
        ? [monthGridStart(addMonths(date, 1)), monthGridStart(addMonths(date, -1))].map((from) => ({ from, days: 42 }))
        : [addDays(range.from, range.days), addDays(range.from, -range.days)].map((from) => ({ from, days: range.days }));
    for (const r of neighbours) void queryClient.prefetchQuery(trpc.availability.range.queryOptions({ groupId, ...r }));
  }, [date, groupId, queryClient, range, trpc, view]);

  const editor = useAvailabilityEditor(userId, t("calendar.saveError"));

  const rows = useMemo(() => {
    const [a, b] = expanded ? [0, 1440] : [group.visibleStartMin, group.visibleEndMin];
    return Array.from({ length: (b - a) / 30 }, (_, i) => a + i * 30);
  }, [expanded, group.visibleStartMin, group.visibleEndMin]);

  const data = query.data;
  const me = data?.members.find((m) => m.userId === userId);
  const reference = useMemo(
    () => data?.members.filter((m) => m.active && (!filter || filter.has(m.userId))) ?? [],
    [data, filter],
  );
  const scores = useMemo(
    () => (data ? scoreInstants(data.instants.length, reference, group.heatmapConfig) : []),
    [data, reference, group.heatmapConfig],
  );

  // Keyboard shortcuts.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest("input, textarea, select, [contenteditable=true], [role=dialog]")) return;
      if (mode === "edit" && (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        editor.undo();
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (mode === "edit" && /^[1-5]$/.test(e.key)) setBrush(BRUSHES[Number(e.key) - 1]);
      else if (e.key === "ArrowLeft") step(-1);
      else if (e.key === "ArrowRight") step(1);
      else if (e.key === "t") setParams({ date: null });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  // Horizontal swipe navigation on touch devices (not while painting).
  const swipe = useRef<{ x: number; y: number } | null>(null);
  const swipeHandlers = {
    onTouchStart: (e: React.TouchEvent) => {
      swipe.current = mode === "edit" && touchPaint ? null : { x: e.touches[0].clientX, y: e.touches[0].clientY };
    },
    onTouchEnd: (e: React.TouchEvent) => {
      const s = swipe.current;
      swipe.current = null;
      if (!s) return;
      const dx = e.changedTouches[0].clientX - s.x;
      const dy = e.changedTouches[0].clientY - s.y;
      if (Math.abs(dx) > 70 && Math.abs(dx) > 2 * Math.abs(dy)) step(dx < 0 ? 1 : -1);
    },
  };

  const title =
    view === "month"
      ? fmt.date(date, { month: "long", year: "numeric" })
      : fmt.date(range.from, { month: "long", year: "numeric" });

  const editing = mode === "edit";
  const showBottomToolbar = editing && !finePointer;
  const tour = useCalendarTour({
    autoStart: autoStartTour,
    ready: !!data,
    touch: !finePointer,
    enterEditMode: () => {
      setSelected(null);
      setParams({ mode: "edit" });
    },
  });

  const memberFilter = !editing && data && (
    <MemberFilter members={data.members} selected={filter} onChange={setFilter} />
  );
  const hoursToggle = view === "week" && (
    <Button variant="ghost" className="h-11 sm:h-8" onClick={() => setExpanded((e) => !e)} data-testid="toggle-hours">
      {expanded ? <ChevronsDownUpIcon /> : <ChevronsUpDownIcon />}
      <span className="max-md:sr-only">
        {expanded
          ? t("calendar.collapseHours", {
              from: fmt.time(group.visibleStartMin),
              to: group.visibleEndMin === 1440 ? "24:00" : fmt.time(group.visibleEndMin),
            })
          : t("calendar.expandHours")}
      </span>
    </Button>
  );

  return (
    <div className="flex h-[calc(100dvh-3.5rem)] flex-col [--row-h:1.75rem] sm:[--row-h:1.5rem]">
      {/* Toolbar */}
      <div className="space-y-2 border-b px-2 py-2 sm:px-4">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-0.5">
            <Button variant="ghost" size="icon-lg" className="size-11 sm:size-8" onClick={() => step(-1)} aria-label={t("calendar.previous")} data-testid="nav-prev">
              <ChevronLeftIcon />
            </Button>
            <Button variant="outline" className="h-11 sm:h-8" onClick={() => setParams({ date: null })}>
              {t("calendar.today")}
            </Button>
            <Button variant="ghost" size="icon-lg" className="size-11 sm:size-8" onClick={() => step(1)} aria-label={t("calendar.next")} data-testid="nav-next">
              <ChevronRightIcon />
            </Button>
          </div>
          <h1 className="min-w-0 truncate text-base font-semibold capitalize sm:text-lg" data-testid="calendar-title">
            {title}
            {view === "week" && (
              <span className="ml-2 text-sm font-normal text-muted-foreground">
                {t("calendar.weekNumber", { week: isoWeek(range.from) })}
              </span>
            )}
          </h1>
          <div className="flex w-full flex-wrap items-center gap-2 sm:ml-auto sm:w-auto">
            {ext.toolbarExtra}
            <Tooltip>
              <TooltipTrigger
                render={
                  <Button
                    variant="ghost"
                    size="icon-lg"
                    className="size-11 sm:size-8"
                    aria-label={t("tour.show")}
                    onClick={tour.start}
                    data-testid="start-tour"
                  />
                }
              >
                <CircleHelpIcon />
              </TooltipTrigger>
              <TooltipContent>{t("tour.show")}</TooltipContent>
            </Tooltip>
            <Segmented
              label={t("calendar.week")}
              value={view}
              onChange={(v) => setParams({ view: v === "week" ? null : v })}
              options={[
                { value: "week", label: t("calendar.week"), icon: CalendarRangeIcon, testId: "view-week" },
                { value: "month", label: t("calendar.month"), icon: CalendarDaysIcon, testId: "view-month" },
              ]}
            />
            <Segmented
              label={t("calendar.myAvailability")}
              value={mode}
              onChange={(v) => {
                setSelected(null);
                setParams({ mode: v === "heatmap" ? null : v });
              }}
              options={[
                { value: "heatmap", label: t("calendar.heatmap"), icon: UsersIcon, testId: "mode-heatmap" },
                { value: "edit", label: t("calendar.myAvailability"), icon: PaintbrushIcon, testId: "mode-edit" },
              ]}
            />
            <div className="ml-auto flex items-center gap-1 sm:hidden">
              {memberFilter}
              {hoursToggle}
            </div>
          </div>
        </div>
        <div className="hidden flex-wrap items-center gap-2 sm:flex">
          {editing && !showBottomToolbar ? (
            <PaintToolbar
              variant="inline"
              brush={brush}
              onBrush={setBrush}
              canUndo={editor.canUndo}
              onUndo={editor.undo}
              status={editor.status}
              onOpenRules={() => setRulesOpen(true)}
            />
          ) : (
            <Legend mode={mode} />
          )}
          <div className="ml-auto flex items-center gap-2">
            {memberFilter}
            {hoursToggle}
          </div>
        </div>
      </div>

      {/* Grid */}
      <div className="flex min-h-0 flex-1 flex-col" {...swipeHandlers}>
        {query.isError ? (
          <p className="p-8 text-center text-sm text-muted-foreground">{t("calendar.loadError")}</p>
        ) : !data ? (
          <GridSkeleton />
        ) : view === "month" ? (
          <MonthGrid
            data={data}
            rows={rows}
            scores={scores}
            mode={mode}
            me={me}
            month={date}
            today={today}
            onDayClick={(d) => setParams({ view: null, date: d })}
            confirmedOn={ext.confirmedOn}
            dayHasNote={ext.dayHasNote}
          />
        ) : (
          <WeekGrid
            data={data}
            rows={rows}
            mode={mode}
            me={me}
            scores={scores}
            brush={brush}
            touchPaint={touchPaint}
            today={today}
            selected={selected?.cell ?? null}
            onStroke={editor.applyStroke}
            onCellClick={(cell, anchor) => setSelected({ cell, anchor })}
            onDayHeaderClick={ext.onDayHeaderClick}
            dayHasNote={ext.dayHasNote}
            renderDayOverlay={ext.renderDayOverlay}
          />
        )}
      </div>

      {showBottomToolbar && (
        <PaintToolbar
          variant="bottom"
          brush={brush}
          onBrush={setBrush}
          canUndo={editor.canUndo}
          onUndo={editor.undo}
          status={editor.status}
          onOpenRules={() => setRulesOpen(true)}
          touchPaint={touchPaint}
          onTouchPaint={setTouchPaint}
        />
      )}

      {data && view === "week" && (
        <SlotDetail
          data={data}
          cell={selected?.cell ?? null}
          anchor={selected?.anchor ?? null}
          members={reference}
          score={
            selected
              ? (scores[data.days[selected.cell.day]?.slots.find((s) => s.m === selected.cell.localMin)?.i[0] ?? -1] ??
                null)
              : null
          }
          onClose={() => setSelected(null)}
          onPlan={ext.onPlan}
        />
      )}
      <RulesDialog open={rulesOpen} onOpenChange={setRulesOpen} timezone={group.timezone} />
    </div>
  );
}

function GridSkeleton() {
  return (
    <div className="flex flex-1 gap-1 p-4">
      <div className="w-10 space-y-6">
        {Array.from({ length: 8 }, (_, i) => (
          <Skeleton key={i} className="h-3 w-8" />
        ))}
      </div>
      {Array.from({ length: 7 }, (_, i) => (
        <Skeleton key={i} className="flex-1 max-sm:[&:nth-child(n+3)]:hidden" />
      ))}
    </div>
  );
}

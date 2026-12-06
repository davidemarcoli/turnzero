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
  EllipsisIcon,
  PaintbrushIcon,
  PlusIcon,
  UsersIcon,
} from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Segmented } from "@/components/app/segmented";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useMediaQuery, useVisibleDayCount } from "@/hooks/use-media-query";
import {
  addDays,
  addMonths,
  diffDays,
  isoWeek,
  isValidISODate,
  monthGridStart,
  startOfWeek,
  todayIn,
} from "@/lib/calendar";
import { useTRPC } from "@/lib/trpc/client";
import { cn } from "@/lib/utils";
import { scoreInstants } from "./grid-model";
import { Legend } from "./legend";
import { MemberFilter } from "./member-filter";
import { MonthGrid } from "./month-grid";
import { PaintDock, PaintToolbar } from "./paint-toolbar";
import { RulesDialog } from "./rules-dialog";
import { SlotDetail, type PlanRequest } from "./slot-detail";
import { BRUSHES, type Brush, type CalendarMode, type CalendarViewKind, type CellRef } from "./types";
import { useAvailabilityEditor } from "./use-availability-editor";
import { useCalendarTour } from "./use-calendar-tour";
import { useCalendarFormat } from "./use-format";
import { WeekGrid, type WeekGridProps } from "./week-grid";
import { WeekStrip } from "./week-strip";

export type CalendarExtensions = {
  onPlan?: (req: PlanRequest) => void;
  onNewSession?: () => void;
  onDayHeaderClick?: (date: string) => void;
  noteFor?: (date: string) => string | undefined;
  confirmedOn?: (date: string) => number;
  renderDayOverlay?: WeekGridProps["renderDayOverlay"];
  /** Called with the fetched local date range [from, from + days). */
  onRangeChange?: (range: { from: string; days: number }) => void;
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
  const phone = dayCount === 1;
  const finePointer = useMediaQuery("(pointer: fine)", true);
  const [touchPaint, setTouchPaint] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [brush, setBrush] = useState<Brush>("YES");
  const [filter, setFilter] = useState<Set<string> | null>(null);
  const [selected, setSelected] = useState<{ cell: CellRef; anchor: HTMLElement } | null>(null);
  const [rulesOpen, setRulesOpen] = useState(false);

  // Phones fetch the whole week (for the week strip) but render a single day.
  const range = useMemo(() => {
    if (view === "month") return { from: monthGridStart(date), days: 42 };
    if (phone || dayCount === 7) return { from: startOfWeek(date), days: 7 };
    return { from: date, days: dayCount };
  }, [view, date, dayCount, phone]);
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
  const phoneDayIdx = data && phone ? diffDays(data.days[0].date, date) : null;

  const editing = mode === "edit";
  const useDock = editing && !finePointer;
  const setMode = (m: CalendarMode) => {
    setSelected(null);
    setParams({ mode: m === "heatmap" ? null : m });
  };

  // Phones: painting is a focused mode – the tab bar steps aside for the tool dock.
  useEffect(() => {
    if (!(editing && phone)) return;
    document.documentElement.dataset.focus = "";
    return () => {
      delete document.documentElement.dataset.focus;
    };
  }, [editing, phone]);

  // Keyboard shortcuts.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest("input, textarea, select, [contenteditable=true]")) return;
      // Ignore keys inside open dialogs – but not while one is animating closed (focus lingers there).
      const dialog = target?.closest("[role=dialog], [role=alertdialog]");
      if (dialog && !dialog.matches("[data-closed], [data-ending-style]")) return;
      if (editing && (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        editor.undo();
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (editing && /^[1-5]$/.test(e.key)) setBrush(BRUSHES[Number(e.key) - 1]);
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
      swipe.current = editing && touchPaint ? null : { x: e.touches[0].clientX, y: e.touches[0].clientY };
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

  const tour = useCalendarTour({
    autoStart: autoStartTour,
    ready: !!data,
    touch: !finePointer,
    enterEditMode: () => setMode("edit"),
  });

  const title =
    view === "month"
      ? fmt.date(date, { month: "long", year: "numeric" })
      : fmt.date(phone ? date : range.from, { month: phone ? "short" : "long", year: "numeric" });
  const hoursLabel = expanded
    ? t("calendar.collapseHours", {
        from: fmt.time(group.visibleStartMin),
        to: group.visibleEndMin === 1440 ? "24:00" : fmt.time(group.visibleEndMin),
      })
    : t("calendar.expandHours");

  const viewToggle = (
    <Segmented
      label={t("calendar.view")}
      value={view}
      onChange={(v) => setParams({ view: v === "week" ? null : v })}
      options={[
        { value: "week", label: t("calendar.week"), icon: CalendarRangeIcon, testId: "view-week" },
        { value: "month", label: t("calendar.month"), icon: CalendarDaysIcon, testId: "view-month" },
      ]}
    />
  );
  const modeToggle = (
    <Segmented
      label={t("calendar.myAvailability")}
      value={mode}
      onChange={setMode}
      className={cn(phone && "flex-1 [&>button]:flex-1 [&>button]:justify-center [&_span]:not-sr-only")}
      options={[
        { value: "heatmap", label: t("calendar.heatmap"), icon: UsersIcon, testId: "mode-heatmap" },
        {
          value: "edit",
          label: phone ? t("calendar.myAvailabilityShort") : t("calendar.myAvailability"),
          icon: PaintbrushIcon,
          testId: "mode-edit",
        },
      ]}
    />
  );
  const memberFilter = !editing && data && (
    <MemberFilter members={data.members} selected={filter} onChange={setFilter} />
  );
  const navButtons = (size: "phone" | "desktop", only?: "prev" | "next") => (
    <>
      {only !== "next" && (
      <Button
        variant="ghost"
        size="icon-lg"
        className={size === "phone" ? "size-11" : "size-8"}
        onClick={() => step(-1)}
        aria-label={t("calendar.previous")}
        data-testid="nav-prev"
      >
        <ChevronLeftIcon />
      </Button>
      )}
      {size === "desktop" && (
        <Button variant="outline" className="h-8" onClick={() => setParams({ date: null })}>
          {t("calendar.today")}
        </Button>
      )}
      {only !== "prev" && (
      <Button
        variant="ghost"
        size="icon-lg"
        className={size === "phone" ? "size-11" : "size-8"}
        onClick={() => step(1)}
        aria-label={t("calendar.next")}
        data-testid="nav-next"
      >
        <ChevronRightIcon />
      </Button>
      )}
    </>
  );
  const titleEl = (
    <h1 className="min-w-0 truncate text-base font-semibold capitalize sm:text-lg" data-testid="calendar-title">
      {title}
      {view === "week" && (
        <span className="ml-2 text-sm font-normal text-muted-foreground">
          {t("calendar.weekNumber", { week: isoWeek(phone ? date : range.from) })}
        </span>
      )}
    </h1>
  );

  return (
    <div className="flex h-[calc(100dvh-var(--header-h)-var(--tabbar-h))] flex-col [--row-h:2rem] sm:[--row-h:1.5rem]">
      {phone ? (
        /* ---------------------------- phone toolbar ---------------------------- */
        <div className="space-y-2 pt-1.5">
          <div className="flex items-center gap-1 px-1">
            {navButtons("phone", "prev")}
            <div className="min-w-0 flex-1 text-center">{titleEl}</div>
            {navButtons("phone", "next")}
            <Button variant="outline" className="h-10 px-3" onClick={() => setParams({ date: null })}>
              {t("calendar.today")}
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger
                render={<Button variant="ghost" size="icon-lg" className="size-11" aria-label={t("calendar.more")} data-testid="calendar-more" />}
              >
                <EllipsisIcon />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-60">
                <DropdownMenuGroup>
                  <DropdownMenuLabel>{t("calendar.view")}</DropdownMenuLabel>
                  <DropdownMenuRadioGroup value={view} onValueChange={(v) => setParams({ view: v === "week" ? null : String(v) })}>
                    <DropdownMenuRadioItem value="week" className="min-h-10" data-testid="view-week">
                      {t("calendar.week")}
                    </DropdownMenuRadioItem>
                    <DropdownMenuRadioItem value="month" className="min-h-10" data-testid="view-month">
                      {t("calendar.month")}
                    </DropdownMenuRadioItem>
                  </DropdownMenuRadioGroup>
                </DropdownMenuGroup>
                <DropdownMenuSeparator />
                {view === "week" && (
                  <DropdownMenuCheckboxItem
                    className="min-h-10"
                    checked={expanded}
                    onCheckedChange={(v) => setExpanded(Boolean(v))}
                    data-testid="toggle-hours"
                  >
                    {t("calendar.expandHours")}
                  </DropdownMenuCheckboxItem>
                )}
                <DropdownMenuItem className="min-h-10" onClick={tour.start} data-testid="start-tour">
                  <CircleHelpIcon />
                  {t("tour.show")}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
          <div className="flex items-center gap-2 px-2">
            {modeToggle}
            {memberFilter}
          </div>
          {view === "week" && data ? (
            <WeekStrip
              data={data}
              rows={rows}
              scores={scores}
              mode={mode}
              me={me}
              selected={date}
              today={today}
              onSelect={(d) => setParams({ date: d })}
              note={ext.noteFor?.(date)}
              onNote={ext.onDayHeaderClick && (() => ext.onDayHeaderClick!(date))}
            />
          ) : (
            <div className="border-b" />
          )}
        </div>
      ) : (
        /* --------------------------- desktop / tablet --------------------------- */
        <div className="space-y-2 border-b px-4 py-2">
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-0.5">{navButtons("desktop")}</div>
            {titleEl}
            <div className="ml-auto flex flex-wrap items-center gap-2">
              {ext.onNewSession && (
                <Button className="h-8" onClick={ext.onNewSession} data-testid="new-session">
                  <PlusIcon />
                  {t("sessions.new")}
                </Button>
              )}
              <Tooltip>
                <TooltipTrigger
                  render={
                    <Button
                      variant="ghost"
                      size="icon"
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
              {viewToggle}
              {modeToggle}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {editing && !useDock ? (
              <PaintToolbar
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
              {view === "week" && (
                <Button variant="ghost" className="h-8" onClick={() => setExpanded((e) => !e)} data-testid="toggle-hours">
                  {expanded ? <ChevronsDownUpIcon /> : <ChevronsUpDownIcon />}
                  <span className="max-md:sr-only">{hoursLabel}</span>
                </Button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Grid */}
      <div className="relative flex min-h-0 flex-1 flex-col" {...swipeHandlers}>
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
            dayHasNote={ext.noteFor && ((d) => !!ext.noteFor!(d))}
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
            dayHasNote={ext.noteFor && ((d) => !!ext.noteFor!(d))}
            renderDayOverlay={ext.renderDayOverlay}
            dayIndices={phoneDayIdx != null ? [phoneDayIdx] : undefined}
            hideHeader={phone}
          />
        )}

        {/* Phones: floating "plan session" action. */}
        {phone && !editing && ext.onNewSession && (
          <Button
            className="absolute right-4 bottom-4 z-30 size-14 rounded-full shadow-lg"
            onClick={ext.onNewSession}
            aria-label={t("sessions.newTitle")}
            data-testid="new-session"
          >
            <PlusIcon className="size-6" />
          </Button>
        )}
      </div>

      {useDock && (
        <PaintDock
          brush={brush}
          onBrush={setBrush}
          canUndo={editor.canUndo}
          onUndo={editor.undo}
          status={editor.status}
          onOpenRules={() => setRulesOpen(true)}
          painting={touchPaint}
          onPainting={setTouchPaint}
          onDone={() => setMode("heatmap")}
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

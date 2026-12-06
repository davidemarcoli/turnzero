"use client";

import { CalendarPlusIcon, CheckIcon, CircleDashedIcon, CircleHelpIcon, XIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { initials } from "@/components/app/user-menu";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Drawer, DrawerContent, DrawerTitle } from "@/components/ui/drawer";
import { Popover, PopoverContent } from "@/components/ui/popover";
import { useIsDesktop } from "@/hooks/use-media-query";
import { cn } from "@/lib/utils";
import { findBlock } from "./grid-model";
import type { CellRef, RangeData, RangeMember } from "./types";
import { useCalendarFormat } from "./use-format";
import { HEAT_BG } from "./colors";
import type { SlotScore } from "@/lib/heatmap";

export type PlanRequest = { start: number; end: number };

type Props = {
  data: RangeData;
  cell: CellRef | null;
  anchor: HTMLElement | null;
  members: RangeMember[];
  score: SlotScore | null;
  onClose: () => void;
  onPlan?: (req: PlanRequest) => void;
};

const GROUPS = [
  { code: "Y", key: "yes", icon: CheckIcon, className: "text-yes" },
  { code: "M", key: "maybe", icon: CircleHelpIcon, className: "text-maybe" },
  { code: "N", key: "no", icon: XIcon, className: "text-no" },
  { code: "-", key: "unset", icon: CircleDashedIcon, className: "text-muted-foreground" },
] as const;

export function SlotDetail(props: Props) {
  const isDesktop = useIsDesktop();
  const open = props.cell != null;
  const body = props.cell ? <DetailBody {...props} cell={props.cell} /> : null;

  if (isDesktop) {
    return (
      <Popover open={open} onOpenChange={(o) => !o && props.onClose()}>
        <PopoverContent
          anchor={props.anchor}
          side="right"
          align="start"
          className="w-80 p-0"
          data-testid="slot-detail"
        >
          {body}
        </PopoverContent>
      </Popover>
    );
  }
  return (
    <Drawer open={open} onOpenChange={(o) => !o && props.onClose()}>
      <DrawerContent data-testid="slot-detail">{body}</DrawerContent>
    </Drawer>
  );
}

function DetailBody({ data, cell, members, score, onPlan, onClose }: Props & { cell: CellRef }) {
  const t = useTranslations();
  const fmt = useCalendarFormat();
  const isDesktop = useIsDesktop();
  const day = data.days[cell.day];
  const slot = day.slots.find((s) => s.m === cell.localMin);
  if (!slot) return null;
  const idx = slot.i[0];
  const block = findBlock(data, cell.day, cell.localMin, members);
  const dateLabel = fmt.date(day.date, { weekday: "short", day: "numeric", month: "short" });
  const title = `${dateLabel}, ${fmt.time(cell.localMin)}–${(cell.localMin + 30 === 1440 ? "24:00" : fmt.time(cell.localMin + 30))}`;
  const blockRange = `${fmt.date(day.date, { weekday: "short" })}, ${fmt.time(block.startMin)}–${(block.endMin === 1440 ? "24:00" : fmt.time(block.endMin))}`;

  const Title = isDesktop ? "h3" : DrawerTitle;
  return (
    <div className="flex max-h-[70dvh] flex-col">
      <DrawerOrHeader isDesktop={isDesktop}>
        <div className="flex items-start gap-3">
          {score && (
            <span className={cn("mt-1 size-3 shrink-0 rounded-sm ring-1 ring-foreground/10", HEAT_BG[score.level])} />
          )}
          <div className="min-w-0">
            <Title className="font-medium">{title}</Title>
            {score && <p className="text-xs text-muted-foreground">{t(`heat.${score.level}`)}</p>}
            <p className="mt-1 text-xs text-muted-foreground" data-testid="slot-block">
              {t("detail.block", { range: blockRange })}
            </p>
          </div>
        </div>
      </DrawerOrHeader>
      <div className="space-y-3 overflow-y-auto px-4 pb-3">
        {GROUPS.map((g) => {
          const list = members.filter((m) => m.states[idx] === g.code);
          return (
            <div key={g.key} data-testid={`detail-${g.key}`}>
              <div className={cn("mb-1 flex items-center gap-1.5 text-xs font-medium", g.className)}>
                <g.icon className="size-3.5" />
                <span className="text-foreground">{t(`detail.${g.key}`, { count: list.length })}</span>
              </div>
              {list.length === 0 ? (
                <p className="pl-5 text-xs text-muted-foreground">{t("detail.nobody")}</p>
              ) : (
                <ul className="flex flex-wrap gap-1.5 pl-5">
                  {list.map((m) => (
                    <li key={m.userId} className="flex items-center gap-1.5 rounded-full bg-muted py-0.5 pr-2.5 pl-0.5 text-xs">
                      <Avatar className="size-5">
                        {m.image && <AvatarImage src={m.image} alt="" />}
                        <AvatarFallback className="text-[9px]">{initials(m.name)}</AvatarFallback>
                      </Avatar>
                      {m.name}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          );
        })}
      </div>
      {onPlan && (
        <div className="border-t p-3">
          <Button
            className="h-11 w-full sm:h-9"
            onClick={() => {
              onPlan({ start: block.startInstant, end: block.endInstant });
              onClose();
            }}
            data-testid="plan-session"
          >
            <CalendarPlusIcon />
            {t("detail.planSession")}
          </Button>
        </div>
      )}
    </div>
  );
}

function DrawerOrHeader({ isDesktop, children }: { isDesktop: boolean; children: React.ReactNode }) {
  if (isDesktop) return <div className="p-4 pb-3">{children}</div>;
  return <div className="p-4 pb-3 text-left">{children}</div>;
}

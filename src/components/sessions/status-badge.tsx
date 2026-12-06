import { CalendarCheckIcon, CalendarClockIcon, CalendarXIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import type { SessionStatus } from "@/server/db/schema";

const STYLE: Record<SessionStatus, { icon: typeof CalendarCheckIcon; className: string }> = {
  CONFIRMED: { icon: CalendarCheckIcon, className: "bg-session text-white" },
  PROPOSED: { icon: CalendarClockIcon, className: "border border-dashed border-session text-session" },
  CANCELLED: { icon: CalendarXIcon, className: "bg-muted text-muted-foreground line-through" },
};

export function StatusBadge({ status, className }: { status: SessionStatus; className?: string }) {
  const t = useTranslations("sessions.statusLabel");
  const s = STYLE[status];
  return (
    <span
      className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium", s.className, className)}
      data-testid="session-status"
      data-status={status}
    >
      <s.icon className="size-3.5" />
      {t(status)}
    </span>
  );
}

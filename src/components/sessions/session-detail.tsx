"use client";

import { useMutation, useQuery, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import {
  ArrowLeftIcon,
  CalendarCheckIcon,
  CalendarArrowDownIcon,
  CalendarXIcon,
  ClockIcon,
  MapPinIcon,
  PencilIcon,
  RotateCcwIcon,
  Trash2Icon,
  UserIcon,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/app/confirm-dialog";
import { initials } from "@/components/app/user-menu";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useTRPC } from "@/lib/trpc/client";
import { cn } from "@/lib/utils";
import { GameSuggestions } from "./game-suggestions";
import { SessionDialog, type SessionDraft } from "./session-dialog";
import { SessionNotes } from "./session-notes";
import { StatusBadge } from "./status-badge";

export function SessionDetail({ groupId, sessionId }: { groupId: string; sessionId: string }) {
  const t = useTranslations();
  const format = useFormatter();
  const trpc = useTRPC();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { data: group } = useSuspenseQuery(trpc.group.get.queryOptions({ groupId }));
  const { data: s } = useSuspenseQuery(trpc.session.get.queryOptions({ groupId, sessionId }));
  const [draft, setDraft] = useState<SessionDraft | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const tz = group.timezone;

  const invalidate = () => queryClient.invalidateQueries(trpc.session.pathFilter());
  const onError = (e: { message: string }) => toast.error(e.message);
  const setStatus = useMutation(trpc.session.setStatus.mutationOptions({ onSuccess: invalidate, onError }));
  const del = useMutation(
    trpc.session.delete.mutationOptions({
      onSuccess: async () => {
        toast.success(t("sessions.deleted"));
        await invalidate();
        router.push(`/g/${groupId}/sessions`);
      },
      onError,
    }),
  );

  const sameDay =
    format.dateTime(s.startsAt, { timeZone: tz, dateStyle: "short" }) ===
    format.dateTime(s.endsAt, { timeZone: tz, dateStyle: "short" });
  const when = `${format.dateTime(s.startsAt, { timeZone: tz, weekday: "long", day: "numeric", month: "long", year: "numeric" })}`;
  const time = `${format.dateTime(s.startsAt, { timeZone: tz, timeStyle: "short" })} – ${format.dateTime(
    s.endsAt,
    sameDay ? { timeZone: tz, timeStyle: "short" } : { timeZone: tz, dateStyle: "short", timeStyle: "short" },
  )}`;

  return (
    <div className="mx-auto w-full max-w-3xl space-y-8 px-4 py-6 sm:py-8">
      <Link
        href={`/g/${groupId}/sessions`}
        className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeftIcon className="size-4" />
        {t("sessions.back")}
      </Link>

      <header className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 space-y-2">
            <StatusBadge status={s.status} />
            <h1
              className={cn("text-2xl font-semibold tracking-tight", s.status === "CANCELLED" && "line-through opacity-60")}
              data-testid="session-title"
            >
              {s.title}
            </h1>
          </div>
          <div className="flex flex-wrap gap-2">
            {s.status === "CONFIRMED" && (
              <Button
                variant="outline"
                nativeButton={false}
                render={<a href={`/api/groups/${groupId}/sessions/${s.id}/ics`} download data-testid="download-ics" />}
              >
                <CalendarArrowDownIcon />
                {t("sessions.downloadIcs")}
              </Button>
            )}
            {s.canConfirm && s.status === "PROPOSED" && (
              <Button
                onClick={() => setStatus.mutate({ groupId, sessionId, status: "CONFIRMED" })}
                disabled={setStatus.isPending}
                data-testid="confirm-session"
              >
                <CalendarCheckIcon />
                {t("sessions.confirm")}
              </Button>
            )}
          </div>
        </div>
        <dl className="grid gap-2 text-sm sm:grid-cols-2">
          <div className="flex items-center gap-2">
            <ClockIcon className="size-4 text-muted-foreground" />
            <span>
              {when} · {time}
            </span>
          </div>
          {s.location && (
            <div className="flex items-center gap-2">
              <MapPinIcon className="size-4 text-muted-foreground" />
              <span>{s.location}</span>
            </div>
          )}
          {s.host && (
            <div className="flex items-center gap-2">
              <UserIcon className="size-4 text-muted-foreground" />
              <span>
                {t("sessions.host")}: {s.host.name}
              </span>
            </div>
          )}
        </dl>
        {s.canEdit && (
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() =>
                setDraft({
                  id: s.id,
                  title: s.title,
                  start: s.startsAt.getTime(),
                  end: s.endsAt.getTime(),
                  hostUserId: s.hostUserId,
                  location: s.location,
                })
              }
            >
              <PencilIcon />
              {t("sessions.edit")}
            </Button>
            {s.canConfirm && s.status === "CONFIRMED" && (
              <Button variant="ghost" size="sm" onClick={() => setStatus.mutate({ groupId, sessionId, status: "PROPOSED" })}>
                <RotateCcwIcon />
                {t("sessions.unconfirm")}
              </Button>
            )}
            {s.status !== "CANCELLED" ? (
              <Button variant="ghost" size="sm" onClick={() => setStatus.mutate({ groupId, sessionId, status: "CANCELLED" })}>
                <CalendarXIcon />
                {t("sessions.cancelSession")}
              </Button>
            ) : (
              s.canConfirm && (
                <Button variant="ghost" size="sm" onClick={() => setStatus.mutate({ groupId, sessionId, status: "PROPOSED" })}>
                  <RotateCcwIcon />
                  {t("sessions.reopen")}
                </Button>
              )
            )}
            <Button variant="ghost" size="sm" className="text-destructive" onClick={() => setConfirmDelete(true)}>
              <Trash2Icon />
              {t("common.delete")}
            </Button>
          </div>
        )}
      </header>

      <Attendance groupId={groupId} sessionId={sessionId} />
      <GameSuggestions groupId={groupId} session={s} />
      <SessionNotes groupId={groupId} session={s} members={group.members} />

      <SessionDialog
        groupId={groupId}
        timezone={tz}
        members={group.members}
        canConfirm={s.canConfirm}
        draft={draft}
        onOpenChange={(o) => !o && setDraft(null)}
      />
      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title={t("sessions.deleteConfirm")}
        confirmLabel={t("common.delete")}
        onConfirm={() => del.mutate({ groupId, sessionId })}
      />
    </div>
  );
}

const STATE_ORDER = ["YES", "MAYBE", "UNSET", "NO"] as const;
const STATE_DOT: Record<string, string> = {
  YES: "bg-yes",
  MAYBE: "bg-maybe",
  NO: "bg-no",
  UNSET: "bg-muted-foreground/30",
};

function Attendance({ groupId, sessionId }: { groupId: string; sessionId: string }) {
  const t = useTranslations();
  const trpc = useTRPC();
  const { data } = useQuery(trpc.session.attendance.queryOptions({ groupId, sessionId }));
  return (
    <section className="space-y-3">
      <h2 className="font-medium">{t("sessions.attendance")}</h2>
      {!data ? (
        <Skeleton className="h-10" />
      ) : (
        <ul className="flex flex-wrap gap-2" data-testid="attendance">
          {[...data]
            .sort((a, b) => STATE_ORDER.indexOf(a.state) - STATE_ORDER.indexOf(b.state))
            .map((m) => (
              <li
                key={m.userId}
                className="flex items-center gap-2 rounded-full border py-1 pr-3 pl-1 text-sm"
                title={t(`states.${m.state}`)}
              >
                <span className="relative">
                  <Avatar className="size-6">
                    {m.image && <AvatarImage src={m.image} alt="" />}
                    <AvatarFallback className="text-[10px]">{initials(m.name)}</AvatarFallback>
                  </Avatar>
                  <span
                    className={cn("absolute -right-0.5 -bottom-0.5 size-2.5 rounded-full ring-2 ring-background", STATE_DOT[m.state])}
                  />
                </span>
                {m.name}
                <span className="sr-only">{t(`states.${m.state}`)}</span>
              </li>
            ))}
        </ul>
      )}
    </section>
  );
}

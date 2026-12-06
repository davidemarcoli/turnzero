"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Loader2Icon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";
import { NativeSelect } from "@/components/app/native-select";
import { useCalendarFormat } from "@/components/calendar/use-format";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { createLocalPartsResolver, localToInstant, todayIn } from "@/lib/calendar";
import { useTRPC } from "@/lib/trpc/client";

export type SessionDraft = {
  id?: string;
  title?: string;
  start: number;
  end: number;
  hostUserId?: string | null;
  location?: string | null;
};

const localParts = createLocalPartsResolver();

export function defaultDraft(tz: string): SessionDraft {
  const date = todayIn(tz);
  return { start: localToInstant(date, 19 * 60, tz), end: localToInstant(date, 23 * 60, tz) };
}

export function SessionDialog({
  groupId,
  timezone,
  members,
  canConfirm,
  draft,
  onOpenChange,
}: {
  groupId: string;
  timezone: string;
  members: { userId: string; name: string }[];
  canConfirm: boolean;
  draft: SessionDraft | null;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog open={!!draft} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-md" data-testid="session-dialog">
        {draft && (
          <SessionForm
            key={`${draft.id}-${draft.start}-${draft.end}`}
            groupId={groupId}
            timezone={timezone}
            members={members}
            canConfirm={canConfirm}
            draft={draft}
            onDone={() => onOpenChange(false)}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function SessionForm({
  groupId,
  timezone,
  members,
  canConfirm,
  draft,
  onDone,
}: {
  groupId: string;
  timezone: string;
  members: { userId: string; name: string }[];
  canConfirm: boolean;
  draft: SessionDraft;
  onDone: () => void;
}) {
  const t = useTranslations();
  const fmt = useCalendarFormat();
  const trpc = useTRPC();
  const router = useRouter();
  const queryClient = useQueryClient();
  const start = localParts(draft.start, timezone);
  const endLocal = localParts(draft.end, timezone);
  const endOffset = endLocal.date === start.date ? endLocal.minute : endLocal.minute + 1440;

  const [title, setTitle] = useState(draft.title ?? t("sessions.defaultTitle"));
  const [date, setDate] = useState(start.date);
  const [startMin, setStartMin] = useState(start.minute);
  const [endMin, setEndMin] = useState(Math.max(endOffset, start.minute + 30));
  const [hostUserId, setHostUserId] = useState(draft.hostUserId ?? "");
  const [location, setLocation] = useState(draft.location ?? "");
  const [confirmNow, setConfirmNow] = useState(false);

  const invalidate = () => queryClient.invalidateQueries(trpc.session.pathFilter());
  const create = useMutation(
    trpc.session.create.mutationOptions({
      onSuccess: async ({ id }) => {
        toast.success(t("sessions.created"));
        await invalidate();
        onDone();
        router.push(`/g/${groupId}/sessions/${id}`);
      },
      onError: (e) => toast.error(e.message),
    }),
  );
  const update = useMutation(
    trpc.session.update.mutationOptions({
      onSuccess: async () => {
        toast.success(t("sessions.updated"));
        await invalidate();
        onDone();
      },
      onError: (e) => toast.error(e.message),
    }),
  );

  const startOptions = Array.from({ length: 48 }, (_, i) => i * 30);
  const endOptions = Array.from({ length: 48 }, (_, i) => startMin + 30 + i * 30);

  const submit = () => {
    const startsAt = new Date(localToInstant(date, startMin, timezone));
    const endsAt = new Date(localToInstant(date, endMin, timezone));
    const common = { groupId, title, startsAt, endsAt, hostUserId: hostUserId || null, location: location || null };
    if (draft.id) update.mutate({ ...common, sessionId: draft.id });
    else create.mutate({ ...common, status: confirmNow ? "CONFIRMED" : "PROPOSED" });
  };
  const pending = create.isPending || update.isPending;

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <DialogHeader>
        <DialogTitle>{draft.id ? t("sessions.editTitle") : t("sessions.newTitle")}</DialogTitle>
      </DialogHeader>
      <div className="space-y-2">
        <Label htmlFor="s-title">{t("sessions.fieldTitle")}</Label>
        <Input id="s-title" value={title} onChange={(e) => setTitle(e.target.value)} required maxLength={120} />
      </div>
      <div className="grid grid-cols-2 gap-x-2 gap-y-4 sm:grid-cols-[1fr_auto_auto]">
        <div className="col-span-2 space-y-2 sm:col-span-1">
          <Label htmlFor="s-date">{t("sessions.date")}</Label>
          <Input id="s-date" type="date" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} required />
        </div>
        <div className="space-y-2">
          <Label htmlFor="s-start">{t("sessions.start")}</Label>
          <NativeSelect
            id="s-start"
            className="sm:w-24"
            value={startMin}
            onChange={(e) => {
              const v = Number(e.target.value);
              setEndMin(v + Math.max(endMin - startMin, 30));
              setStartMin(v);
            }}
          >
            {startOptions.map((m) => (
              <option key={m} value={m}>
                {fmt.time(m)}
              </option>
            ))}
          </NativeSelect>
        </div>
        <div className="space-y-2">
          <Label htmlFor="s-end">{t("sessions.end")}</Label>
          <NativeSelect id="s-end" className="sm:w-32" value={endMin} onChange={(e) => setEndMin(Number(e.target.value))}>
            {endOptions.map((m) => (
              <option key={m} value={m}>
                {m === 1440 ? "24:00" : fmt.time(m % 1440)}
                {m > 1440 ? ` (${t("sessions.nextDay")})` : ""}
              </option>
            ))}
          </NativeSelect>
        </div>
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="s-host">{t("sessions.host")}</Label>
          <NativeSelect id="s-host" value={hostUserId} onChange={(e) => setHostUserId(e.target.value)}>
            <option value="">{t("sessions.noHost")}</option>
            {members.map((m) => (
              <option key={m.userId} value={m.userId}>
                {m.name}
              </option>
            ))}
          </NativeSelect>
        </div>
        <div className="space-y-2">
          <Label htmlFor="s-location">{t("sessions.location")}</Label>
          <Input
            id="s-location"
            value={location}
            maxLength={200}
            placeholder={t("sessions.locationPlaceholder")}
            onChange={(e) => setLocation(e.target.value)}
          />
        </div>
      </div>
      {!draft.id && canConfirm && (
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" className="size-4 accent-primary" checked={confirmNow} onChange={(e) => setConfirmNow(e.target.checked)} />
          {t("sessions.confirm")}
        </label>
      )}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          {t("common.cancel")}
        </Button>
        <Button type="submit" disabled={pending || !title.trim()} data-testid="save-session">
          {pending && <Loader2Icon className="animate-spin" />}
          {draft.id ? t("common.save") : t("sessions.create")}
        </Button>
      </DialogFooter>
    </form>
  );
}

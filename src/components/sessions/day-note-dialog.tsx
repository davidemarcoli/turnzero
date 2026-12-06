"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";
import { useCalendarFormat } from "@/components/calendar/use-format";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { useTRPC } from "@/lib/trpc/client";

export function DayNoteDialog({
  groupId,
  date,
  initial,
  onOpenChange,
}: {
  groupId: string;
  date: string | null;
  initial: string;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog open={!!date} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md" data-testid="day-note-dialog">
        {date && <NoteForm key={date} groupId={groupId} date={date} initial={initial} onDone={() => onOpenChange(false)} />}
      </DialogContent>
    </Dialog>
  );
}

function NoteForm({ groupId, date, initial, onDone }: { groupId: string; date: string; initial: string; onDone: () => void }) {
  const t = useTranslations();
  const fmt = useCalendarFormat();
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const [text, setText] = useState(initial);
  const save = useMutation(
    trpc.note.set.mutationOptions({
      onSuccess: async () => {
        toast.success(t("dayNote.saved"));
        await queryClient.invalidateQueries(trpc.note.pathFilter());
        onDone();
      },
      onError: () => toast.error(t("common.error")),
    }),
  );
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate({ groupId, date, text });
      }}
    >
      <DialogHeader>
        <DialogTitle>{t("dayNote.title", { date: fmt.date(date, { weekday: "long", day: "numeric", month: "long" }) })}</DialogTitle>
      </DialogHeader>
      <Textarea
        autoFocus
        maxLength={500}
        rows={3}
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder={t("dayNote.placeholder")}
        data-testid="day-note-input"
      />
      <DialogFooter>
        {initial && (
          <Button type="button" variant="ghost" className="mr-auto" onClick={() => save.mutate({ groupId, date, text: "" })}>
            {t("dayNote.remove")}
          </Button>
        )}
        <Button type="button" variant="outline" onClick={onDone}>
          {t("common.cancel")}
        </Button>
        <Button type="submit" disabled={save.isPending} data-testid="save-day-note">
          {t("common.save")}
        </Button>
      </DialogFooter>
    </form>
  );
}

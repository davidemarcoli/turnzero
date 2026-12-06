"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { MapPinIcon, PlusIcon, XIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import ReactMarkdown from "react-markdown";
import { toast } from "sonner";
import { Segmented } from "@/components/app/segmented";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useTRPC } from "@/lib/trpc/client";
import type { SnackEntry } from "@/server/db/schema";
import type { SessionData } from "./types";

export function SessionNotes({
  groupId,
  session,
  members,
}: {
  groupId: string;
  session: SessionData;
  members: { userId: string; name: string }[];
}) {
  const t = useTranslations();
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const [location, setLocation] = useState(session.location ?? "");
  const [notes, setNotes] = useState(session.notes ?? "");
  const [tab, setTab] = useState<"edit" | "preview">(session.notes ? "preview" : "edit");
  const [snack, setSnack] = useState("");

  const update = useMutation(
    trpc.session.update.mutationOptions({
      onSuccess: async () => {
        toast.success(t("common.saved"));
        await queryClient.invalidateQueries(trpc.session.pathFilter());
      },
      onError: (e) => toast.error(e.message),
    }),
  );
  const save = (patch: { location?: string | null; notes?: string | null; snacks?: SnackEntry[] }) =>
    update.mutate({ groupId, sessionId: session.id, ...patch });
  const nameOf = (id: string | null) => members.find((m) => m.userId === id)?.name;

  return (
    <section className="space-y-5">
      <h2 className="font-medium">{t("sessions.notes")}</h2>

      <form
        className="space-y-2"
        onSubmit={(e) => {
          e.preventDefault();
          save({ location: location.trim() || null });
        }}
      >
        <Label htmlFor="n-location">{t("sessions.location")}</Label>
        <div className="flex gap-2">
          <div className="relative flex-1">
            <MapPinIcon className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              id="n-location"
              className="pl-8"
              maxLength={200}
              placeholder={t("sessions.locationPlaceholder")}
              value={location}
              onChange={(e) => setLocation(e.target.value)}
            />
          </div>
          <Button type="submit" variant="outline" disabled={location === (session.location ?? "")} data-testid="save-location">
            {t("common.save")}
          </Button>
        </div>
      </form>

      <div className="space-y-2">
        <Label htmlFor="n-snack">{t("sessions.snacks")}</Label>
        {session.snacks.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("sessions.snackEmpty")}</p>
        ) : (
          <ul className="divide-y rounded-lg border" data-testid="snack-list">
            {session.snacks.map((s) => (
              <li key={s.id} className="flex items-center gap-2 px-3 py-2 text-sm">
                <span className="flex-1">{s.item}</span>
                {s.userId && <span className="text-xs text-muted-foreground">{nameOf(s.userId)}</span>}
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={t("common.delete")}
                  onClick={() => save({ snacks: session.snacks.filter((x) => x.id !== s.id) })}
                >
                  <XIcon />
                </Button>
              </li>
            ))}
          </ul>
        )}
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (!snack.trim()) return;
            save({
              snacks: [...session.snacks, { id: crypto.randomUUID(), userId: session.viewerId, item: snack.trim() }],
            });
            setSnack("");
          }}
        >
          <Input
            id="n-snack"
            maxLength={120}
            placeholder={t("sessions.snackPlaceholder")}
            value={snack}
            onChange={(e) => setSnack(e.target.value)}
            data-testid="snack-input"
          />
          <Button type="submit" variant="outline" disabled={!snack.trim()} data-testid="add-snack">
            <PlusIcon />
            {t("sessions.snackAdd")}
          </Button>
        </form>
      </div>

      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <Label htmlFor="n-notes">{t("sessions.freeNotes")}</Label>
          <Segmented
            value={tab}
            onChange={setTab}
            options={[
              { value: "edit", label: t("sessions.edit") },
              { value: "preview", label: t("sessions.preview") },
            ]}
          />
        </div>
        {tab === "edit" ? (
          <>
            <Textarea
              id="n-notes"
              rows={6}
              maxLength={10_000}
              placeholder={t("sessions.notesPlaceholder")}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              data-testid="notes-input"
            />
            <div className="flex justify-end">
              <Button
                onClick={() => {
                  save({ notes: notes.trim() || null });
                  setTab("preview");
                }}
                disabled={notes === (session.notes ?? "") || update.isPending}
                data-testid="save-notes"
              >
                {t("common.save")}
              </Button>
            </div>
          </>
        ) : (
          <div className="prose-notes min-h-16 rounded-lg border px-4 py-3 text-sm" data-testid="notes-preview">
            {notes.trim() ? <ReactMarkdown>{notes}</ReactMarkdown> : <p className="text-muted-foreground">{t("sessions.noNotes")}</p>}
          </div>
        )}
      </div>
    </section>
  );
}

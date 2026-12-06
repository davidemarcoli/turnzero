"use client";

import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";
import { NativeSelect } from "@/components/app/native-select";
import { TimezoneSelect } from "@/components/app/timezone-select";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useTRPC } from "@/lib/trpc/client";
import { minutesToHHMM, Section } from "./section";

const HALF_HOURS = Array.from({ length: 49 }, (_, i) => i * 30);

export function GeneralSettings({ groupId }: { groupId: string }) {
  const t = useTranslations();
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const { data: group } = useSuspenseQuery(trpc.group.get.queryOptions({ groupId }));
  const isAdmin = group.myRole !== "MEMBER";
  const [name, setName] = useState(group.name);
  const [timezone, setTimezone] = useState(group.timezone);
  const [start, setStart] = useState(group.visibleStartMin);
  const [end, setEnd] = useState(group.visibleEndMin);

  const update = useMutation(
    trpc.group.update.mutationOptions({
      onSuccess: async () => {
        toast.success(t("common.saved"));
        await queryClient.invalidateQueries(trpc.group.pathFilter());
      },
      onError: () => toast.error(t("common.error")),
    }),
  );

  return (
    <Section title={t("settings.general")}>
      <form
        className="grid gap-4 rounded-xl border p-4 sm:grid-cols-2"
        onSubmit={(e) => {
          e.preventDefault();
          update.mutate({ groupId, name, timezone, visibleStartMin: start, visibleEndMin: end });
        }}
      >
        <fieldset disabled={!isAdmin} className="contents">
          <div className="space-y-2">
            <Label htmlFor="name">{t("settings.groupName")}</Label>
            <Input id="name" value={name} onChange={(e) => setName(e.target.value)} required maxLength={80} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="tz">{t("settings.timezone")}</Label>
            <TimezoneSelect id="tz" value={timezone} onChange={(e) => setTimezone(e.target.value)} />
          </div>
          <div className="space-y-2 sm:col-span-2">
            <Label>{t("settings.visibleRange")}</Label>
            <div className="flex items-center gap-2">
              <NativeSelect
                aria-label={t("settings.visibleFrom")}
                className="w-28"
                value={start}
                onChange={(e) => setStart(Number(e.target.value))}
              >
                {HALF_HOURS.slice(0, -1).map((m) => (
                  <option key={m} value={m} disabled={m >= end}>
                    {minutesToHHMM(m)}
                  </option>
                ))}
              </NativeSelect>
              <span className="text-muted-foreground">–</span>
              <NativeSelect
                aria-label={t("settings.visibleTo")}
                className="w-28"
                value={end}
                onChange={(e) => setEnd(Number(e.target.value))}
              >
                {HALF_HOURS.slice(1).map((m) => (
                  <option key={m} value={m} disabled={m <= start}>
                    {minutesToHHMM(m)}
                  </option>
                ))}
              </NativeSelect>
            </div>
          </div>
          {isAdmin && (
            <div className="sm:col-span-2">
              <Button type="submit" disabled={update.isPending}>
                {update.isPending ? t("common.saving") : t("common.save")}
              </Button>
            </div>
          )}
        </fieldset>
      </form>
    </Section>
  );
}

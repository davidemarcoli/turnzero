"use client";

import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";
import { HEAT_BG } from "@/components/calendar/colors";
import { NativeSelect } from "@/components/app/native-select";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { scoreSlot, type HeatmapConfig } from "@/lib/heatmap";
import { useTRPC } from "@/lib/trpc/client";
import { cn } from "@/lib/utils";
import { Section } from "./section";

export function HeatmapSettings({ groupId }: { groupId: string }) {
  const t = useTranslations();
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const { data: group } = useSuspenseQuery(trpc.group.get.queryOptions({ groupId }));
  const isAdmin = group.myRole !== "MEMBER";
  const [cfg, setCfg] = useState<HeatmapConfig>(group.heatmapConfig);
  const size = Math.max(group.members.filter((m) => m.active).length, 2);

  const update = useMutation(
    trpc.group.update.mutationOptions({
      onSuccess: async () => {
        toast.success(t("common.saved"));
        await queryClient.invalidateQueries(trpc.group.pathFilter());
      },
      onError: () => toast.error(t("common.error")),
    }),
  );

  // Small live preview of how typical combinations are colored for the current group size.
  const examples = [
    { yes: size, maybe: 0, no: 0, unset: 0 },
    { yes: size - 1, maybe: 1, no: 0, unset: 0 },
    { yes: size - 1, maybe: 0, no: 0, unset: 1 },
    { yes: size - 1, maybe: 0, no: 1, unset: 0 },
    { yes: Math.max(size - 2, 0), maybe: 0, no: 2, unset: 0 },
  ];

  return (
    <Section title={t("settings.heatmap")} description={t("settings.heatmapDescription")}>
      <form
        className="space-y-4 rounded-xl border p-4"
        onSubmit={(e) => {
          e.preventDefault();
          update.mutate({ groupId, heatmapConfig: cfg });
        }}
      >
        <fieldset disabled={!isAdmin} className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="min-players">{t("settings.minPlayers")}</Label>
            <NativeSelect
              id="min-players"
              value={cfg.minPlayers ?? ""}
              onChange={(e) => setCfg({ ...cfg, minPlayers: e.target.value ? Number(e.target.value) : null })}
            >
              <option value="">{t("settings.minPlayersAll")}</option>
              {Array.from({ length: 11 }, (_, i) => i + 2).map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </NativeSelect>
          </div>
          <div className="space-y-2">
            <Label htmlFor="max-missing">{t("settings.maxMissing")}</Label>
            <NativeSelect
              id="max-missing"
              value={cfg.maxMissingForGood}
              onChange={(e) => setCfg({ ...cfg, maxMissingForGood: Number(e.target.value) })}
            >
              <option value={0}>{t("settings.maxMissingNone")}</option>
              {[1, 2, 3].map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </NativeSelect>
          </div>
        </fieldset>
        <ul className="grid gap-1.5 text-xs">
          {examples.map((c, i) => {
            const level = scoreSlot(c, cfg).level;
            return (
              <li key={i} className="flex items-center gap-2">
                <span className={cn("size-3.5 rounded-[3px] ring-1 ring-foreground/10", HEAT_BG[level])} />
                <span className="text-muted-foreground tabular-nums">
                  {t("detail.yes", { count: c.yes })} · {t("detail.maybe", { count: c.maybe })}
                  {c.no > 0 && ` · ${t("detail.no", { count: c.no })}`}
                  {c.unset > 0 && ` · ${t("detail.unset", { count: c.unset })}`}
                </span>
                <span className="ml-auto sm:ml-8">→ {t(`heat.${level}`)}</span>
              </li>
            );
          })}
        </ul>
        {isAdmin && (
          <Button type="submit" disabled={update.isPending}>
            {update.isPending ? t("common.saving") : t("common.save")}
          </Button>
        )}
      </form>
    </Section>
  );
}

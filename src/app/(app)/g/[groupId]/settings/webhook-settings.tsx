"use client";

import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { SendIcon, TriangleAlertIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { isDiscordWebhookUrl } from "@/lib/discord";
import { useTRPC } from "@/lib/trpc/client";
import { WEBHOOK_EVENTS, type WebhookEvent } from "@/lib/constants";
import { Section } from "./section";

export function WebhookSettings({ groupId }: { groupId: string }) {
  const t = useTranslations();
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const { data: group } = useSuspenseQuery(trpc.group.get.queryOptions({ groupId }));
  const [url, setUrl] = useState(group.webhookUrl ?? "");
  const [events, setEvents] = useState<WebhookEvent[]>(group.webhookEvents);
  const valid = url === "" || isDiscordWebhookUrl(url.trim());

  const save = useMutation(
    trpc.group.updateWebhook.mutationOptions({
      onSuccess: async () => {
        toast.success(t("common.saved"));
        await queryClient.invalidateQueries(trpc.group.get.queryFilter({ groupId }));
      },
      onError: (e) => toast.error(e.message),
    }),
  );
  const test = useMutation(
    trpc.group.testWebhook.mutationOptions({
      onSuccess: async (r) => {
        if (r.ok) toast.success(t("webhook.testOk"));
        else toast.error(t("webhook.testFailed", { error: r.error }));
        await queryClient.invalidateQueries(trpc.group.get.queryFilter({ groupId }));
      },
      onError: (e) => toast.error(e.message),
    }),
  );

  return (
    <Section title={t("webhook.title")} description={t("webhook.description")}>
      <form
        className="space-y-4 rounded-xl border p-4"
        onSubmit={(e) => {
          e.preventDefault();
          save.mutate({ groupId, url: url.trim(), events });
        }}
      >
        <div className="space-y-2">
          <Label htmlFor="wh-url">{t("webhook.url")}</Label>
          <Input
            id="wh-url"
            type="url"
            autoComplete="off"
            spellCheck={false}
            placeholder="https://discord.com/api/webhooks/…"
            value={url}
            aria-invalid={!valid}
            onChange={(e) => setUrl(e.target.value)}
            data-testid="webhook-url"
          />
          {!valid && <p className="text-xs text-destructive">{t("webhook.invalid")}</p>}
        </div>
        <fieldset className="space-y-2">
          <legend className="mb-2 text-sm font-medium">{t("webhook.events")}</legend>
          {WEBHOOK_EVENTS.map((ev) => (
            <label key={ev} className="flex items-center gap-2 text-sm">
              <Switch
                checked={events.includes(ev)}
                onCheckedChange={(on) => setEvents(on ? [...events, ev] : events.filter((e) => e !== ev))}
              />
              {t(`webhook.event.${ev}`)}
            </label>
          ))}
        </fieldset>
        {group.webhookLastError && (
          <p className="flex items-start gap-2 rounded-md bg-destructive/10 p-2 text-xs text-destructive">
            <TriangleAlertIcon className="mt-0.5 size-3.5 shrink-0" />
            {t("webhook.lastError", { error: group.webhookLastError })}
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={!valid || save.isPending}>
            {t("common.save")}
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={!url.trim() || !valid || test.isPending}
            onClick={() => test.mutate({ groupId, url: url.trim() })}
          >
            <SendIcon />
            {t("webhook.test")}
          </Button>
        </div>
      </form>
    </Section>
  );
}

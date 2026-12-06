"use client";

import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { CopyIcon, LinkIcon, PlusIcon } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";
import { NativeSelect } from "@/components/app/native-select";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { useTRPC } from "@/lib/trpc/client";
import { Section } from "./section";

const EXPIRY_OPTIONS = [1, 7, 30, null] as const;
const USES_OPTIONS = [1, 5, 10, null] as const;

export function InviteSettings({ groupId }: { groupId: string }) {
  const t = useTranslations();
  const format = useFormatter();
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const { data: invites } = useSuspenseQuery(trpc.group.listInvites.queryOptions({ groupId }));
  const [expiresInDays, setExpiresInDays] = useState<number | null>(7);
  const [maxUses, setMaxUses] = useState<number | null>(null);

  const invalidate = () => queryClient.invalidateQueries(trpc.group.listInvites.queryFilter({ groupId }));
  const create = useMutation(
    trpc.group.createInvite.mutationOptions({
      onSuccess: async (inv) => {
        await invalidate();
        await copy(inv.token);
      },
      onError: () => toast.error(t("common.error")),
    }),
  );
  const revoke = useMutation(trpc.group.revokeInvite.mutationOptions({ onSuccess: invalidate }));

  const linkFor = (token: string) => `${window.location.origin}/invite/${token}`;
  async function copy(token: string) {
    try {
      await navigator.clipboard.writeText(linkFor(token));
      toast.success(t("common.copied"));
    } catch {
      toast.message(linkFor(token));
    }
  }

  return (
    <Section title={t("invites.title")} description={t("invites.description")}>
      <div className="flex flex-wrap items-end gap-3 rounded-xl border p-4">
        <div className="space-y-2">
          <Label htmlFor="inv-exp">{t("invites.expiresIn")}</Label>
          <NativeSelect
            id="inv-exp"
            className="w-36"
            value={expiresInDays ?? ""}
            onChange={(e) => setExpiresInDays(e.target.value ? Number(e.target.value) : null)}
          >
            {EXPIRY_OPTIONS.map((d) => (
              <option key={d ?? "never"} value={d ?? ""}>
                {d ? t("invites.days", { count: d }) : t("common.never")}
              </option>
            ))}
          </NativeSelect>
        </div>
        <div className="space-y-2">
          <Label htmlFor="inv-uses">{t("invites.maxUses")}</Label>
          <NativeSelect
            id="inv-uses"
            className="w-36"
            value={maxUses ?? ""}
            onChange={(e) => setMaxUses(e.target.value ? Number(e.target.value) : null)}
          >
            {USES_OPTIONS.map((u) => (
              <option key={u ?? "unlimited"} value={u ?? ""}>
                {u ?? t("common.unlimited")}
              </option>
            ))}
          </NativeSelect>
        </div>
        <Button
          onClick={() => create.mutate({ groupId, expiresInDays, maxUses })}
          disabled={create.isPending}
          data-testid="create-invite"
        >
          <PlusIcon />
          {t("invites.create")}
        </Button>
      </div>

      {invites.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("invites.empty")}</p>
      ) : (
        <ul className="divide-y rounded-xl border" data-testid="invite-list">
          {invites.map((inv) => (
            <li key={inv.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
              <LinkIcon className="size-4 text-muted-foreground" />
              <code className="min-w-0 flex-1 truncate text-xs text-muted-foreground" data-testid="invite-token">
                /invite/{inv.token}
              </code>
              <span className="text-xs text-muted-foreground">
                {inv.maxUses
                  ? t("invites.uses", { uses: inv.uses, max: inv.maxUses })
                  : t("invites.usesUnlimited", { uses: inv.uses })}
                {" · "}
                {inv.expiresAt
                  ? t("invites.expires", { date: format.dateTime(inv.expiresAt, { dateStyle: "medium" }) })
                  : t("invites.noExpiry")}
              </span>
              <Badge variant={inv.state === "valid" ? "secondary" : "outline"}>
                {t(`invites.state.${inv.state}`)}
              </Badge>
              {inv.state === "valid" && (
                <div className="flex gap-1">
                  <Button variant="ghost" size="icon" aria-label={t("common.copy")} onClick={() => copy(inv.token)}>
                    <CopyIcon />
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => revoke.mutate({ groupId, inviteId: inv.id })}
                  >
                    {t("invites.revoke")}
                  </Button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

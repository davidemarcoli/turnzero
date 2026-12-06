"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Loader2Icon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";
import { TimezoneSelect } from "@/components/app/timezone-select";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useTRPC } from "@/lib/trpc/client";

export function NewGroupForm({ defaultTimezone }: { defaultTimezone: string }) {
  const t = useTranslations();
  const trpc = useTRPC();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [name, setName] = useState("");
  const [timezone, setTimezone] = useState(defaultTimezone);
  const create = useMutation(
    trpc.group.create.mutationOptions({
      onSuccess: async ({ id }) => {
        await queryClient.invalidateQueries(trpc.group.list.queryFilter());
        router.push(`/g/${id}`);
      },
      onError: () => toast.error(t("common.error")),
    }),
  );

  return (
    <form
      className="mt-6 space-y-5"
      onSubmit={(e) => {
        e.preventDefault();
        create.mutate({ name, timezone });
      }}
    >
      <div className="space-y-2">
        <Label htmlFor="group-name">{t("groupNew.name")}</Label>
        <Input
          id="group-name"
          name="name"
          required
          maxLength={80}
          autoFocus
          placeholder={t("groupNew.namePlaceholder")}
          value={name}
          onChange={(e) => setName(e.target.value)}
          className="h-10"
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor="group-tz">{t("groupNew.timezone")}</Label>
        <TimezoneSelect id="group-tz" value={timezone} onChange={(e) => setTimezone(e.target.value)} />
      </div>
      <Button type="submit" size="lg" className="h-10 w-full" disabled={!name.trim() || create.isPending}>
        {create.isPending && <Loader2Icon className="animate-spin" />}
        {t("groupNew.submit")}
      </Button>
    </form>
  );
}

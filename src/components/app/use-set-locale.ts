"use client";

import { useMutation } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import type { Locale } from "@/i18n/config";
import { useTRPC } from "@/lib/trpc/client";

export function useSetLocale() {
  const trpc = useTRPC();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const mutation = useMutation(
    trpc.user.setLocale.mutationOptions({
      onSuccess: () => startTransition(() => router.refresh()),
    }),
  );
  return {
    setLocale: (locale: Locale) => mutation.mutate({ locale }),
    pending: pending || mutation.isPending,
  };
}

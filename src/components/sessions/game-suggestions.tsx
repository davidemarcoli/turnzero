"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ClockIcon, ExternalLinkIcon, PlusIcon, ThumbsUpIcon, Trash2Icon, UsersIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";
import { initials } from "@/components/app/user-menu";
import { Avatar, AvatarFallback, AvatarGroup, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useTRPC } from "@/lib/trpc/client";
import { cn } from "@/lib/utils";
import type { SessionData } from "./types";

const num = (v: string) => (v.trim() ? Number(v) : null);

export function GameSuggestions({ groupId, session }: { groupId: string; session: SessionData }) {
  const t = useTranslations();
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const [form, setForm] = useState({ name: "", minPlayers: "", maxPlayers: "", playtime: "", url: "" });
  const [open, setOpen] = useState(false);
  const key = trpc.session.get.queryKey({ groupId, sessionId: session.id });

  const invalidate = () => queryClient.invalidateQueries({ queryKey: key });
  const suggest = useMutation(
    trpc.session.suggestGame.mutationOptions({
      onSuccess: async () => {
        setForm({ name: "", minPlayers: "", maxPlayers: "", playtime: "", url: "" });
        setOpen(false);
        await invalidate();
      },
      onError: (e) => toast.error(e.message),
    }),
  );
  const vote = useMutation(
    trpc.session.toggleVote.mutationOptions({
      // Optimistic toggle.
      onMutate: async ({ suggestionId }) => {
        await queryClient.cancelQueries({ queryKey: key });
        const prev = queryClient.getQueryData(key);
        queryClient.setQueryData(key, (old) =>
          old && {
            ...old,
            suggestions: old.suggestions.map((g) =>
              g.id === suggestionId ? { ...g, myVote: !g.myVote, votes: g.votes + (g.myVote ? -1 : 1) } : g,
            ),
          },
        );
        return { prev };
      },
      onError: (_e, _v, ctx) => {
        if (ctx?.prev) queryClient.setQueryData(key, ctx.prev);
        toast.error(t("common.error"));
      },
      onSettled: invalidate,
    }),
  );
  const remove = useMutation(trpc.session.deleteSuggestion.mutationOptions({ onSuccess: invalidate }));
  const suggestions = [...session.suggestions].sort((a, b) => b.votes - a.votes || +a.createdAt - +b.createdAt);

  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-medium">{t("games.title")}</h2>
        {!open && (
          <Button variant="outline" size="sm" onClick={() => setOpen(true)} data-testid="suggest-game">
            <PlusIcon />
            {t("games.suggest")}
          </Button>
        )}
      </div>

      {open && (
        <form
          className="grid gap-3 rounded-xl border p-4 sm:grid-cols-6"
          data-testid="game-form"
          onSubmit={(e) => {
            e.preventDefault();
            suggest.mutate({
              groupId,
              sessionId: session.id,
              name: form.name,
              minPlayers: num(form.minPlayers),
              maxPlayers: num(form.maxPlayers),
              playtimeMin: num(form.playtime),
              url: form.url.trim() || null,
            });
          }}
        >
          <div className="space-y-1.5 sm:col-span-6">
            <Label htmlFor="g-name">{t("games.name")}</Label>
            <Input
              id="g-name"
              autoFocus
              required
              maxLength={120}
              placeholder={t("games.namePlaceholder")}
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
            />
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label>{t("games.players")}</Label>
            <div className="flex items-center gap-1">
              <Input
                type="number"
                min={1}
                max={99}
                inputMode="numeric"
                aria-label="min"
                value={form.minPlayers}
                onChange={(e) => setForm({ ...form, minPlayers: e.target.value })}
              />
              <span className="text-muted-foreground">–</span>
              <Input
                type="number"
                min={1}
                max={99}
                inputMode="numeric"
                aria-label="max"
                value={form.maxPlayers}
                onChange={(e) => setForm({ ...form, maxPlayers: e.target.value })}
              />
            </div>
          </div>
          <div className="space-y-1.5 sm:col-span-1">
            <Label htmlFor="g-time" className="truncate">{t("games.playtime")}</Label>
            <Input
              id="g-time"
              type="number"
              min={1}
              inputMode="numeric"
              value={form.playtime}
              onChange={(e) => setForm({ ...form, playtime: e.target.value })}
            />
          </div>
          <div className="space-y-1.5 sm:col-span-3">
            <Label htmlFor="g-url">{t("games.link")}</Label>
            <Input
              id="g-url"
              type="url"
              placeholder="https://boardgamegeek.com/…"
              value={form.url}
              onChange={(e) => setForm({ ...form, url: e.target.value })}
            />
          </div>
          <div className="flex justify-end gap-2 sm:col-span-6">
            <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
              {t("common.cancel")}
            </Button>
            <Button type="submit" disabled={!form.name.trim() || suggest.isPending} data-testid="add-game">
              {t("games.add")}
            </Button>
          </div>
        </form>
      )}

      {suggestions.length === 0 ? (
        !open && <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">{t("games.empty")}</p>
      ) : (
        <ol className="divide-y rounded-xl border" data-testid="game-list">
          {suggestions.map((g, i) => (
            <li key={g.id} className="flex items-center gap-3 px-3 py-3 sm:px-4" data-testid="game-item">
              <span className="w-5 text-center text-sm text-muted-foreground tabular-nums">{i + 1}</span>
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex items-center gap-1.5">
                  <span className="line-clamp-2 font-medium break-words" data-testid="game-name">
                    {g.name}
                  </span>
                  {g.url && (
                    <a href={g.url} target="_blank" rel="noopener noreferrer nofollow" className="text-muted-foreground hover:text-foreground">
                      <ExternalLinkIcon className="size-3.5" />
                    </a>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                  {(g.minPlayers || g.maxPlayers) && (
                    <span className="flex items-center gap-1">
                      <UsersIcon className="size-3" />
                      {g.minPlayers && g.maxPlayers && g.minPlayers !== g.maxPlayers
                        ? `${g.minPlayers}–${g.maxPlayers}`
                        : (g.minPlayers ?? g.maxPlayers)}
                    </span>
                  )}
                  {g.playtimeMin && (
                    <span className="flex items-center gap-1">
                      <ClockIcon className="size-3" />
                      {t("games.minutes", { count: g.playtimeMin })}
                    </span>
                  )}
                  {g.suggestedByName && <span>{t("games.suggestedBy", { name: g.suggestedByName })}</span>}
                </div>
                {g.voters.length > 0 && (
                  <AvatarGroup className="pt-0.5" title={g.voters.map((v) => v.name).join(", ")} data-testid="game-voters">
                    {g.voters.slice(0, 8).map((v) => (
                      <Avatar key={v.userId} className="size-5">
                        {v.image && <AvatarImage src={v.image} alt={v.name} />}
                        <AvatarFallback className="text-[9px]">{initials(v.name)}</AvatarFallback>
                      </Avatar>
                    ))}
                  </AvatarGroup>
                )}
              </div>
              <Button
                variant={g.myVote ? "default" : "outline"}
                className="h-11 min-w-16 sm:h-9"
                aria-pressed={g.myVote}
                aria-label={g.myVote ? t("games.unvote") : t("games.vote")}
                onClick={() => vote.mutate({ groupId, suggestionId: g.id })}
                data-testid="vote-game"
              >
                <ThumbsUpIcon className={cn(g.myVote && "fill-current")} />
                <span className="tabular-nums" data-testid="vote-count">
                  {g.votes}
                </span>
              </Button>
              {g.canDelete && (
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={t("common.delete")}
                  onClick={() => remove.mutate({ groupId, suggestionId: g.id })}
                >
                  <Trash2Icon />
                </Button>
              )}
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

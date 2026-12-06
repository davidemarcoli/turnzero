import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { LanguageSwitcher } from "@/components/app/language-switcher";
import { Logo } from "@/components/app/logo";
import { env } from "@/env";
import { safeNext } from "@/lib/safe-redirect";
import { getSession } from "@/server/auth";
import { DiscordButton } from "./discord-button";

export async function generateMetadata() {
  const t = await getTranslations("login");
  return { title: t("discord") };
}

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const next = safeNext((await searchParams).next);
  if (await getSession()) redirect(next);
  const t = await getTranslations("login");
  const configured = Boolean(env.DISCORD_CLIENT_ID && env.DISCORD_CLIENT_SECRET);

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="flex items-center justify-between px-4 py-3 sm:px-6">
        <Logo />
        <LanguageSwitcher />
      </header>
      <main className="flex flex-1 items-center justify-center px-4 pb-24">
        <div className="w-full max-w-sm space-y-8 text-center">
          <div className="space-y-3">
            <h1 className="text-3xl font-semibold tracking-tight text-balance">{t("title")}</h1>
            <p className="text-muted-foreground text-balance">{t("subtitle")}</p>
          </div>
          <DiscordButton callbackURL={next} disabled={!configured} />
          {!configured && <p className="text-sm text-destructive">{t("notConfigured")}</p>}
        </div>
      </main>
    </div>
  );
}

import { cookies } from "next/headers";
import { getRequestConfig } from "next-intl/server";
import { env } from "@/env";
import { getSession } from "@/server/auth";
import { DEFAULT_LOCALE, isLocale, LOCALE_COOKIE } from "./config";

export default getRequestConfig(async () => {
  const session = await getSession().catch(() => null);
  const cookieLocale = (await cookies()).get(LOCALE_COOKIE)?.value;
  const locale = [session?.user.locale, cookieLocale].find(isLocale) ?? DEFAULT_LOCALE;

  return {
    locale,
    timeZone: session?.user.timezone ?? env.DEFAULT_TIMEZONE,
    messages: (await import(`../../messages/${locale}.json`)).default,
  };
});

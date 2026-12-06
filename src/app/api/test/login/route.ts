import { notFound } from "next/navigation";
import { testAuthEnabled } from "@/env";
import { auth } from "@/server/auth";

/**
 * TEST-ONLY convenience wrapper used by Playwright: POST { name, email?, locale? }.
 * Responds 404 unless ENABLE_TEST_AUTH=1 in a non-production build.
 */
export async function POST(request: Request) {
  if (!testAuthEnabled) notFound();
  const url = new URL("/api/auth/test/login", request.url);
  return auth.handler(
    new Request(url, { method: "POST", headers: request.headers, body: await request.text() }),
  );
}

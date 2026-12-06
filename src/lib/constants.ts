/** Shared enums (safe to import from client components – no DB code). */
export const WEBHOOK_EVENTS = ["proposed", "confirmed", "cancelled", "rescheduled"] as const;
export type WebhookEvent = (typeof WEBHOOK_EVENTS)[number];

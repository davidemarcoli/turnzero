export function isValidTimeZone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat("en", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/** All IANA zones known to the runtime (falls back to a short list). */
export function listTimeZones(): string[] {
  try {
    return Intl.supportedValuesOf("timeZone");
  } catch {
    return ["Europe/Zurich", "Europe/Berlin", "Europe/Vienna", "Europe/London", "UTC"];
  }
}

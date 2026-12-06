import { describe, expect, it } from "vitest";
import { buildIcs, escapeIcsText, foldLine, formatIcsDate } from "./ics";

describe("ics", () => {
  it("escapes special characters", () => {
    expect(escapeIcsText("a;b,c\\d\ne")).toBe("a\;b\\,c\\\\d\\ne");
  });
  it("formats UTC dates", () => {
    expect(formatIcsDate(new Date(Date.UTC(2026, 11, 11, 17, 30)))).toBe("20261211T173000Z");
  });
  it("folds long lines at 75 octets", () => {
    const folded = foldLine(`SUMMARY:${"ä".repeat(60)}`);
    for (const part of folded.split("\r\n")) expect(new TextEncoder().encode(part).length).toBeLessThanOrEqual(75);
    expect(folded.split("\r\n").slice(1).every((p) => p.startsWith(" "))).toBe(true);
  });
  it("builds a complete calendar with CRLF", () => {
    const ics = buildIcs({
      uid: "abc@turnzero",
      start: new Date(Date.UTC(2026, 11, 11, 17)),
      end: new Date(Date.UTC(2026, 11, 11, 22)),
      summary: "Spieleabend: Catan, Azul",
      location: "Bei Alex",
      stamp: new Date(Date.UTC(2026, 11, 1)),
    });
    expect(ics).toContain("BEGIN:VEVENT\r\n");
    expect(ics).toContain("DTSTART:20261211T170000Z");
    expect(ics).toContain("DTEND:20261211T220000Z");
    expect(ics).toContain("SUMMARY:Spieleabend: Catan\\, Azul");
    expect(ics).toContain("LOCATION:Bei Alex");
    expect(ics.endsWith("END:VCALENDAR\r\n")).toBe(true);
    expect(ics).not.toContain("DESCRIPTION");
  });
});

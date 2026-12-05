/**
 * Offset von Europe/Zurich (inkl. Sommerzeit) für einen lokalen Zeitpunkt als "+01:00" / "+02:00".
 * Rechnet über Intl statt fest «+02:00» zu setzen (Winterzeit: +01:00; Wechsel: letzter Sonntag im März/Oktober).
 */
const TZ = "Europe/Zurich";

const fmt = new Intl.DateTimeFormat("en-GB", {
  timeZone: TZ,
  hourCycle: "h23",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
});

/** Lokale Zeit in Zürich, die zum UTC-Zeitpunkt `utcMs` gehört, als „UTC-Millisekunden“ ausgedrückt. */
const zurichWallMs = (utcMs: number): number => {
  const p: Record<string, number> = {};
  for (const part of fmt.formatToParts(new Date(utcMs))) {
    if (part.type !== "literal") p[part.type] = Number(part.value);
  }
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
};

const pad = (n: number) => String(n).padStart(2, "0");

/**
 * @param isoDate "YYYY-MM-DD"
 * @param time "HH:MM" (lokale Zürcher Zeit)
 * @returns z. B. "+01:00" oder "+02:00"
 */
export function zurichOffset(isoDate: string, time: string): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  const [hh, mm] = time.split(":").map(Number);
  const wall = Date.UTC(y, m - 1, d, hh, mm, 0);
  // Offset iterativ bestimmen (Zürich liegt immer 1 oder 2 Stunden vor UTC)
  let offsetMs = 3600_000;
  for (let i = 0; i < 3; i++) {
    const guessUtc = wall - offsetMs;
    offsetMs = zurichWallMs(guessUtc) - guessUtc;
  }
  const mins = Math.round(offsetMs / 60000);
  const sign = mins >= 0 ? "+" : "-";
  const abs = Math.abs(mins);
  return `${sign}${pad(Math.floor(abs / 60))}:${pad(abs % 60)}`;
}

/** "2027-03-27", "08:00" → "2027-03-27T08:00:00+01:00" */
export function zurichDateTime(isoDate: string, time: string): string {
  const [hh, mm] = time.split(":");
  const t = `${pad(Number(hh))}:${pad(Number(mm))}`;
  return `${isoDate}T${t}:00${zurichOffset(isoDate, t)}`;
}

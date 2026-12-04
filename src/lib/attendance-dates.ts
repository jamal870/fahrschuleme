/** "TT.MM.JJJJ" -> "JJJJ-MM-TT" (null, wenn ungültig) */
export const chToIsoDate = (d: string): string | null => {
  const m = (d ?? "").match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/);
  return m ? `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}` : null;
};

/** Lokales Datum als "JJJJ-MM-TT" */
export const localIsoDate = (d: Date = new Date()): string =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

export type CourseDateState = "expired" | "notExpired" | "invalid";

/** Abgelaufen = Kursdatum liegt vor dem heutigen (lokalen) Tag; heute zählt noch nicht. */
export const courseDateState = (dateCh: string, now: Date = new Date()): CourseDateState => {
  const iso = chToIsoDate(dateCh);
  if (!iso) return "invalid";
  return iso < localIsoDate(now) ? "expired" : "notExpired";
};

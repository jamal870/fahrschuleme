import { describe, expect, it } from "vitest";
import { zurichDateTime, zurichOffset } from "./zurich-time";

describe("zurichOffset (Europe/Zurich)", () => {
  it("Winterzeit am Samstag vor dem Wechsel: 27.03.2027 → +01:00", () => {
    expect(zurichOffset("2027-03-27", "08:00")).toBe("+01:00");
    expect(zurichOffset("2027-03-27", "12:00")).toBe("+01:00");
  });
  it("Sommerzeit am Wechseltag: 28.03.2027 → +02:00", () => {
    expect(zurichOffset("2027-03-28", "08:00")).toBe("+02:00");
    expect(zurichOffset("2027-03-28", "12:00")).toBe("+02:00");
  });
  it("Sommer 2027 und Herbstwechsel 31.10.2027", () => {
    expect(zurichOffset("2027-07-15", "08:00")).toBe("+02:00");
    expect(zurichOffset("2027-10-30", "08:00")).toBe("+02:00");
    expect(zurichOffset("2027-10-31", "08:00")).toBe("+01:00");
  });
  it("Winter 2026/2027", () => {
    expect(zurichOffset("2026-12-05", "08:00")).toBe("+01:00");
    expect(zurichOffset("2027-01-16", "08:00")).toBe("+01:00");
  });
  it("2026: Wechsel 29.03. und 25.10.", () => {
    expect(zurichOffset("2026-03-28", "08:00")).toBe("+01:00");
    expect(zurichOffset("2026-03-29", "08:00")).toBe("+02:00");
    expect(zurichOffset("2026-10-24", "08:00")).toBe("+02:00");
    expect(zurichOffset("2026-10-25", "08:00")).toBe("+01:00");
  });
  it("zurichDateTime formatiert ISO mit Offset", () => {
    expect(zurichDateTime("2027-03-27", "08:00")).toBe("2027-03-27T08:00:00+01:00");
    expect(zurichDateTime("2027-03-28", "12:00")).toBe("2027-03-28T12:00:00+02:00");
  });
});

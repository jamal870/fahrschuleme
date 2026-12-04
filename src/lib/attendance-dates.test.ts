// @vitest-environment node
import { describe, it, expect } from "vitest";
import { courseDateState, chToIsoDate, localIsoDate } from "./attendance-dates";

const fmt = (d: Date) =>
  `${String(d.getDate()).padStart(2, "0")}.${String(d.getMonth() + 1).padStart(2, "0")}.${d.getFullYear()}`;
const now = new Date(2026, 11, 4, 15, 30); // 04.12.2026, nachmittags

describe("courseDateState", () => {
  it("gestern ist abgelaufen", () => expect(courseDateState(fmt(new Date(2026, 11, 3)), now)).toBe("expired"));
  it("heute ist noch nicht abgelaufen", () => expect(courseDateState(fmt(new Date(2026, 11, 4)), now)).toBe("notExpired"));
  it("morgen ist noch nicht abgelaufen", () => expect(courseDateState(fmt(new Date(2026, 11, 5)), now)).toBe("notExpired"));
  it("Jahreswechsel", () => expect(courseDateState("31.12.2025", now)).toBe("expired"));
  it("ungültige Werte", () => {
    for (const v of ["", "abc", "2026-12-03", "3.12.26", "03/12/2026"]) expect(courseDateState(v, now)).toBe("invalid");
  });
});

describe("Datumshelfer", () => {
  it("chToIsoDate", () => { expect(chToIsoDate("3.2.2026")).toBe("2026-02-03"); expect(chToIsoDate("x")).toBeNull(); });
  it("localIsoDate", () => expect(localIsoDate(now)).toBe("2026-12-04"));
});

// @vitest-environment node
import { describe, it, expect, vi } from "vitest";

// Der Supabase-Client wird für das reine Mapping nicht gebraucht
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
vi.mock("@/lib/pdf-generator", () => ({ generateParticipantList: () => null }));

import { rowsToArchiveEntries } from "./attendance-archive";
import type { AttendanceRow } from "./attendance-loader";

const base: AttendanceRow = {
  booking_id: "b1", first_name: "Anna", last_name: "Muster", phone: "079", email: "a@b.ch",
  birth_date: "2000-01-01", fa_number: "123", payment_method: "bar", payment_status: "pending",
  total_price: 250, paid_amount: 100, present: false,
};

describe("rowsToArchiveEntries", () => {
  it("mappt Felder und Name", () => {
    const [e] = rowsToArchiveEntries([{ ...base, first_name: " Anna", last_name: "Muster " }]);
    expect(e).toMatchObject({ booking_id: "b1", name: "Anna Muster", paid: false, paid_amount: 100, total_price: 250, present: false, signature: null });
  });
  it("Unterschrift setzt present, paid nur bei 'paid'", () => {
    const [e] = rowsToArchiveEntries([{ ...base, signature_data: "data:x", payment_status: "paid" }]);
    expect(e.present).toBe(true);
    expect(e.paid).toBe(true);
    expect(e.signature).toBe("data:x");
  });
  it("present bleibt true ohne Unterschrift", () => {
    expect(rowsToArchiveEntries([{ ...base, present: true }])[0].present).toBe(true);
  });
  it("leere Liste", () => expect(rowsToArchiveEntries([])).toEqual([]));
});

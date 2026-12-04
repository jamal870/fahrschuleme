import { supabase } from "@/integrations/supabase/client";
import type { BookingPayment } from "@/lib/payments";

export interface AttendanceRow {
  booking_id: string;
  first_name: string;
  last_name: string;
  phone: string;
  email: string;
  birth_date: string;
  fa_number: string;
  payment_method: string;
  payment_status: string;
  /** Gesamtbetrag der Buchung (alle Teile) */
  total_price: number;
  /** Summe aller erfassten Zahlungen der Buchung */
  paid_amount: number;
  signature_id?: string;
  signature_data?: string | null;
  present: boolean;
}

export interface CourseAttendance {
  rows: AttendanceRow[];
  instrSig: string | null;
  defaultSig: string | null;
  /** Fehler der ersten Abfrage (booking_items); dann sind die übrigen Felder leer */
  error: { code?: string; message?: string } | null;
}

/**
 * Lädt die bestätigten Teilnehmer eines Kurstermins inkl. Unterschriften und Zahlungen
 * (gemeinsame Quelle für AttendanceDialog und Nach-Archivierung).
 */
export const loadCourseAttendance = async (courseId: string): Promise<CourseAttendance> => {
  const { data: items, error } = await supabase
    .from("booking_items")
    .select("booking_id, bookings!inner(id, first_name, last_name, phone, email, birth_date, fa_number, payment_method, payment_status, status, total_price)")
    .eq("course_date_id", courseId);
  if (error) return { rows: [], instrSig: null, defaultSig: null, error };

  // Fahrlehrer-Unterschrift (Tabelle fehlt evtl. noch -> still ignorieren)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data: instr } = await (supabase as any)
    .from("course_instructor_signatures")
    .select("signature_data")
    .eq("course_date_id", courseId)
    .maybeSingle();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data: def } = await (supabase as any)
    .from("instructor_default_signature")
    .select("signature_data")
    .eq("id", "default")
    .maybeSingle();

  const bookings = (items || [])
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    .map((it: any) => it.bookings)
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    .filter((b: any) => b && b.status === "confirmed");

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const bookingIds: string[] = bookings.map((b: any) => b.id);
  let sigs: { id: string; booking_id: string; signature_data: string | null; present: boolean }[] = [];
  if (bookingIds.length > 0) {
    const { data } = await supabase
      .from("course_signatures")
      .select("*")
      .eq("course_date_id", courseId)
      .in("booking_id", bookingIds);
    sigs = data || [];
  }
  const sigMap = new Map(sigs.map((s) => [s.booking_id, s]));

  // Erfasste Zahlungen (Teilzahlungen) je Buchung summieren
  const paidMap = new Map<string, number>();
  if (bookingIds.length > 0) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data: pays } = await (supabase as any)
      .from("booking_payments")
      .select("booking_id, amount")
      .in("booking_id", bookingIds);
    ((pays as BookingPayment[]) || []).forEach((p) => {
      paidMap.set(p.booking_id, (paidMap.get(p.booking_id) ?? 0) + Number(p.amount || 0));
    });
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const rows: AttendanceRow[] = bookings.map((b: any) => {
    const s = sigMap.get(b.id);
    return {
      booking_id: b.id,
      first_name: b.first_name, last_name: b.last_name,
      phone: b.phone, email: b.email,
      birth_date: b.birth_date,
      fa_number: b.fa_number, payment_method: b.payment_method,
      payment_status: b.payment_status || "pending",
      total_price: Number(b.total_price || 0),
      paid_amount: paidMap.get(b.id) ?? 0,
      signature_id: s?.id, signature_data: s?.signature_data,
      present: s?.present ?? false,
    };
  });
  return { rows, instrSig: instr?.signature_data ?? null, defaultSig: def?.signature_data ?? null, error: null };
};

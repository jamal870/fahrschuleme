import { supabase } from "@/integrations/supabase/client";
import { generateParticipantList, type Participant } from "@/lib/pdf-generator";
import { dayNameFromDateStr } from "@/lib/utils";
import type { AttendanceRow } from "@/lib/attendance-loader";

/** Ein Teilnehmer im archivierten Stand einer Gruppenliste */
export interface ArchiveEntry {
  booking_id: string;
  name: string;
  first_name: string;
  last_name: string;
  phone: string;
  birth_date: string;
  fa_number: string;
  payment_method: string;
  paid: boolean;
  paid_amount?: number;
  total_price?: number;
  present: boolean;
  signature: string | null;
}

/** Archivierte Gruppenliste (Tabelle attendance_archive) */
export interface ArchiveRow {
  id: string;
  course_date_id: string | null;
  course_date: string | null; // JJJJ-MM-TT
  part: number;
  day: string;
  date_label: string; // TT.MM.JJJJ
  time: string;
  location: string;
  instructor: string;
  instructor_number: string;
  instructor_signature: string | null;
  entries: ArchiveEntry[];
  archived_at: string;
}

export const MIGRATION_ARCHIVE_HINT =
  "Die Tabelle «attendance_archive» fehlt noch. Bitte supabase/migrations/20261127120000_attendance_archive.sql im SQL-Editor der Datenbank ausführen.";

export const isMissingTable = (error: { code?: string; message?: string } | null) =>
  !!error && (error.code === "42P01" || /does not exist|schema cache/i.test(error.message ?? ""));

/** "TT.MM.JJJJ" -> "JJJJ-MM-TT" (leer, wenn ungültig) */
export const chToIso = (d: string): string | null => {
  const m = (d ?? "").match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/);
  return m ? `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}` : null;
};

export interface ArchiveCourseInfo {
  course_date_id: string;
  part: number;
  date_label: string; // TT.MM.JJJJ
  day: string;
  time: string;
  location: string;
  instructor: string;
  instructor_number: string;
  instructor_signature: string | null;
}

/** Teilnehmerzeilen -> Archiv-Einträge (gemeinsames Mapping für Dialog und Nach-Archivierung) */
export const rowsToArchiveEntries = (rows: AttendanceRow[]): ArchiveEntry[] =>
  rows.map((r) => ({
    booking_id: r.booking_id,
    name: `${r.first_name} ${r.last_name}`.trim(),
    first_name: r.first_name, last_name: r.last_name, phone: r.phone, birth_date: r.birth_date,
    fa_number: r.fa_number, payment_method: r.payment_method,
    paid: r.payment_status === "paid", paid_amount: r.paid_amount, total_price: r.total_price,
    present: r.present || !!r.signature_data,
    signature: r.signature_data ?? null,
  }));

/** Speichert (oder aktualisiert) den Stand einer Gruppenliste im Archiv.
 * Mit ignoreDuplicates bleibt ein vorhandener Eintrag unverändert. */
export const archiveGroupList = async (
  info: ArchiveCourseInfo,
  entries: ArchiveEntry[],
  opts?: { ignoreDuplicates?: boolean },
) => {
  const row = {
    course_date_id: info.course_date_id,
    course_date: chToIso(info.date_label),
    part: info.part,
    day: info.day,
    date_label: info.date_label,
    time: info.time,
    location: info.location,
    instructor: info.instructor,
    instructor_number: info.instructor_number,
    instructor_signature: info.instructor_signature,
    entries,
    archived_at: new Date().toISOString(),
  };
  // Tabelle ist nicht in den generierten Typen -> bewusst untypisiert
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return (supabase as any).from("attendance_archive").upsert(row, {
    onConflict: "course_date_id",
    ...(opts?.ignoreDuplicates ? { ignoreDuplicates: true } : {}),
  });
};

/** PDF einer archivierten Gruppenliste (gleiche Vorlage wie die normale Teilnehmerliste). */
export const buildArchivePdf = (r: ArchiveRow) => {
  const participants: Participant[] = (r.entries ?? []).map((e) => ({
    first_name: e.first_name, last_name: e.last_name, phone: e.phone, birth_date: e.birth_date,
    fa_number: e.fa_number, payment_method: e.payment_method, paid: e.paid,
    paid_amount: e.paid_amount, total_price: e.total_price, signature: e.signature, present: e.present,
  }));
  return generateParticipantList(
    {
      part: r.part, date: r.date_label, day: dayNameFromDateStr(r.date_label, r.day), time: r.time,
      location: r.location, instructor: r.instructor || null, instructor_number: r.instructor_number || null,
      instructor_signature: r.instructor_signature,
    },
    participants,
    "all"
  );
};

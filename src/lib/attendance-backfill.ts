import { supabase } from "@/integrations/supabase/client";
import { loadCourseAttendance } from "@/lib/attendance-loader";
import { archiveGroupList, rowsToArchiveEntries, isMissingTable, MIGRATION_ARCHIVE_HINT } from "@/lib/attendance-archive";
import { courseDateState } from "@/lib/attendance-dates";

export interface BackfillResult {
  archiviert: number;
  schonVorhanden: number;
  ohneTeilnehmer: number;
  ungueltigesDatum: number;
  fehler: { datum: string; teil: number; meldung: string }[];
}

interface CourseDateRow {
  id: string;
  part: number;
  day: string;
  date: string;
  time: string;
  location: string;
  instructor: string | null;
  instructor_number: string | null;
}

/**
 * Archiviert alle abgelaufenen Kurstermine nachträglich. Bereits archivierte Termine
 * werden übersprungen und nie überschrieben (auch nicht bei parallelem Archivieren).
 */
export const backfillExpiredCourses = async (
  onProgress?: (done: number, total: number) => void,
): Promise<BackfillResult> => {
  const result: BackfillResult = { archiviert: 0, schonVorhanden: 0, ohneTeilnehmer: 0, ungueltigesDatum: 0, fehler: [] };
  // Tabelle ist nicht in den generierten Typen -> bewusst untypisiert
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = supabase as any;

  const arch = await db.from("attendance_archive").select("course_date_id");
  if (arch.error) {
    throw new Error(isMissingTable(arch.error) ? MIGRATION_ARCHIVE_HINT : `Archiv konnte nicht geladen werden: ${arch.error.message}`);
  }
  const archived = new Set<string>(((arch.data as { course_date_id: string | null }[]) ?? []).map((r) => r.course_date_id).filter((x): x is string => !!x));

  const cd = await db.from("course_dates").select("id, part, day, date, time, location, instructor, instructor_number");
  if (cd.error) throw new Error(`Kurstermine konnten nicht geladen werden: ${cd.error.message}`);

  const expired: CourseDateRow[] = [];
  const now = new Date();
  for (const c of (cd.data as CourseDateRow[]) ?? []) {
    const st = courseDateState(c.date, now);
    if (st === "invalid") result.ungueltigesDatum++;
    else if (st === "expired") expired.push(c);
  }

  let done = 0;
  onProgress?.(0, expired.length);
  for (const c of expired) {
    try {
      if (archived.has(c.id)) {
        result.schonVorhanden++;
      } else {
        const { rows, instrSig, defaultSig, error } = await loadCourseAttendance(c.id);
        if (error) throw new Error(error.message ?? "Teilnehmer konnten nicht geladen werden");
        if (rows.length === 0) {
          result.ohneTeilnehmer++;
        } else {
          const { error: aerr } = await archiveGroupList(
            {
              course_date_id: c.id, part: Number(c.part), date_label: c.date, day: c.day,
              time: c.time, location: c.location, instructor: c.instructor || "",
              instructor_number: c.instructor_number || "",
              instructor_signature: instrSig ?? defaultSig,
            },
            rowsToArchiveEntries(rows),
            { ignoreDuplicates: true },
          );
          if (aerr) throw new Error(isMissingTable(aerr) ? MIGRATION_ARCHIVE_HINT : aerr.message);
          result.archiviert++;
        }
      }
    } catch (e) {
      result.fehler.push({ datum: c.date, teil: Number(c.part), meldung: e instanceof Error ? e.message : String(e) });
    }
    done++;
    onProgress?.(done, expired.length);
  }
  return result;
};

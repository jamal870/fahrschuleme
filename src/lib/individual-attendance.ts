import { supabase } from "@/integrations/supabase/client";
import { generateParticipantList, type Participant } from "@/lib/pdf-generator";
import { dayNameFromDateStr } from "@/lib/utils";

export interface PartState {
  date: string; // JJJJ-MM-TT
  time: string;
  location: string;
  present: boolean;
  signature: string | null;
}

/** Gespeicherte Einzelliste (Tabelle individual_attendance_lists) */
export interface IndividualList {
  id: string;
  name: string;
  address: string;
  birth_date: string;
  phone: string;
  fa_number: string;
  payment_method: string;
  paid: boolean;
  instructor: string;
  instructor_number: string;
  parts: PartState[];
  first_date: string | null;
  created_at: string;
}

export const toCh = (iso: string): string => {
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? `${m[3]}.${m[2]}.${m[1]}` : "";
};

const uniq = (vals: string[]) => Array.from(new Set(vals.map((v) => v.trim()).filter(Boolean)));

/** Baut das PDF einer Einzelliste (identisch zur Teilnehmerliste, 1 Schüler × 3 Kursteile). */
export const buildIndividualListPdf = (l: Omit<IndividualList, "id" | "first_date" | "created_at">, defaultSig: string | null) => {
  const parts = l.parts;
  const dates = parts.map((p) => toCh(p.date));
  const [first, ...rest] = l.name.trim().split(/\s+/);
  const participants: Participant[] = parts.map((p, i) => ({
    first_name: first || "",
    last_name: rest.join(" "),
    phone: l.phone.trim(),
    birth_date: l.birth_date.trim(),
    fa_number: l.fa_number.trim(),
    payment_method: l.payment_method.trim(),
    paid: l.paid,
    signature: p.signature,
    present: p.present || !!p.signature,
    note: [
      `Teil ${i + 1}${dates[i] ? ` · ${dayNameFromDateStr(p.date) ? `${dayNameFromDateStr(p.date)}, ` : ""}${dates[i]}` : ""}${p.time.trim() ? ` · ${p.time.trim()}` : ""}`,
      p.location.trim() ? `Ort: ${p.location.trim()}` : "",
    ].filter(Boolean).join("\n"),
  }));
  return generateParticipantList(
    {
      title: "EINZELLISTE / ANWESENHEIT (EINZELKURS)",
      part: "1, 2 und 3 (Einzelkurs)",
      day: "",
      date: dates.filter(Boolean).join(" · "),
      time: uniq(parts.map((p) => p.time)).join(" · "),
      location: uniq(parts.map((p) => p.location)).join(" · "),
      extra_info: l.address.trim() ? [{ label: "Schüler-Adr.:", value: l.address.trim() }] : [],
      instructor: l.instructor.trim() || null,
      instructor_number: l.instructor_number.trim() || null,
      count_label: "1 Teilnehmer (3 Kursteile)",
      instructor_signature: defaultSig,
    },
    participants,
    "all"
  );
};

export const individualListFileName = (name: string) =>
  `Anwesenheit_MGK_${name.trim().replace(/[^\wäöüÄÖÜ-]+/g, "_") || "Schueler"}.pdf`;

export const fetchDefaultSignature = async (): Promise<string | null> => {
  // Tabelle ist nicht in den generierten Typen -> bewusst untypisiert (wie AttendanceDialog)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data } = await (supabase as any).from("instructor_default_signature").select("signature_data").eq("id", "default").maybeSingle();
  return data?.signature_data ?? null;
};


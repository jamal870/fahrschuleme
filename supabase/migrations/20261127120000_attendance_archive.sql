-- Archiv der Gruppen-Anwesenheitslisten (ein Eintrag pro Kurstermin, Stand beim Abschliessen/PDF-Export).
-- Die Einzellisten liegen in individual_attendance_lists. Nur für Admins lesbar/schreibbar.
CREATE TABLE IF NOT EXISTS public.attendance_archive (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  course_date_id text UNIQUE,            -- Kurstermin, aus dem die Liste stammt (ein Archiv-Eintrag pro Termin)
  course_date date,                      -- Kursdatum (zum Sortieren)
  part integer NOT NULL DEFAULT 0,       -- MGK Teil 1..3
  day text NOT NULL DEFAULT '',
  date_label text NOT NULL DEFAULT '',   -- Datum wie auf dem PDF (TT.MM.JJJJ)
  time text NOT NULL DEFAULT '',
  location text NOT NULL DEFAULT '',
  instructor text NOT NULL DEFAULT '',
  instructor_number text NOT NULL DEFAULT '',
  instructor_signature text,
  -- [{ booking_id, name, first_name, last_name, phone, birth_date, fa_number, payment_method, paid, present, signature }]
  entries jsonb NOT NULL DEFAULT '[]'::jsonb,
  archived_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS attendance_archive_course_date_idx ON public.attendance_archive (course_date DESC NULLS LAST);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.attendance_archive TO authenticated;
GRANT ALL ON public.attendance_archive TO service_role;

ALTER TABLE public.attendance_archive ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins manage attendance archive" ON public.attendance_archive;
CREATE POLICY "Admins manage attendance archive" ON public.attendance_archive
  FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

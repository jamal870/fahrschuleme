-- Einzel-Anwesenheitslisten (1 Schüler, 3 Kursteile) – getrennt von den Gruppenlisten.
-- Nur für Admins lesbar/schreibbar. Unterschriften liegen als PNG-Data-URL in "parts".
CREATE TABLE IF NOT EXISTS public.individual_attendance_lists (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL DEFAULT '',
  address text NOT NULL DEFAULT '',
  birth_date text NOT NULL DEFAULT '',
  phone text NOT NULL DEFAULT '',
  fa_number text NOT NULL DEFAULT '',
  payment_method text NOT NULL DEFAULT '',
  paid boolean NOT NULL DEFAULT false,
  instructor text NOT NULL DEFAULT '',
  instructor_number text NOT NULL DEFAULT '',
  -- [{ "date": "JJJJ-MM-TT", "time": "", "location": "", "present": false, "signature": null }, ...] (3 Einträge)
  parts jsonb NOT NULL DEFAULT '[]'::jsonb,
  first_date date,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS individual_attendance_lists_first_date_idx
  ON public.individual_attendance_lists (first_date DESC NULLS LAST);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.individual_attendance_lists TO authenticated;
GRANT ALL ON public.individual_attendance_lists TO service_role;

ALTER TABLE public.individual_attendance_lists ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins manage individual attendance lists" ON public.individual_attendance_lists;
CREATE POLICY "Admins manage individual attendance lists" ON public.individual_attendance_lists
  FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

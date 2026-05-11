
ALTER TABLE public.staff
  ADD COLUMN IF NOT EXISTS shift_start time NOT NULL DEFAULT '09:00',
  ADD COLUMN IF NOT EXISTS shift_end time NOT NULL DEFAULT '18:00';

ALTER TABLE public.settings
  ADD COLUMN IF NOT EXISTS admin_password_hash text;

CREATE TABLE IF NOT EXISTS public.leaves (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  staff_id uuid NOT NULL REFERENCES public.staff(id) ON DELETE CASCADE,
  start_date date NOT NULL,
  end_date date NOT NULL,
  reason text,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.leaves ENABLE ROW LEVEL SECURITY;

CREATE POLICY "auth all leaves" ON public.leaves
  FOR ALL TO authenticated USING (true) WITH CHECK (true);

CREATE INDEX IF NOT EXISTS leaves_staff_dates_idx ON public.leaves(staff_id, start_date, end_date);


-- Staff table
CREATE TABLE public.staff (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  number TEXT,
  address TEXT,
  department TEXT,
  designation TEXT,
  rest_eligible BOOLEAN NOT NULL DEFAULT false,
  face_descriptor JSONB NOT NULL,
  photo_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Attendance: one row per staff per date, punches array
CREATE TABLE public.attendance (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  staff_id UUID NOT NULL REFERENCES public.staff(id) ON DELETE CASCADE,
  date DATE NOT NULL,
  punches JSONB NOT NULL DEFAULT '[]'::jsonb, -- [{type:'in'|'out', time: iso}]
  status TEXT NOT NULL DEFAULT 'present', -- present | absent | late | leave
  late_minutes INTEGER NOT NULL DEFAULT 0,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (staff_id, date)
);

CREATE INDEX idx_attendance_date ON public.attendance(date);
CREATE INDEX idx_attendance_staff ON public.attendance(staff_id);

-- Settings (singleton)
CREATE TABLE public.settings (
  id INTEGER PRIMARY KEY DEFAULT 1,
  work_start_time TIME NOT NULL DEFAULT '09:00',
  late_threshold_minutes INTEGER NOT NULL DEFAULT 10,
  match_threshold REAL NOT NULL DEFAULT 0.5,
  CHECK (id = 1)
);
INSERT INTO public.settings (id) VALUES (1);

-- RLS: any authenticated user (admin tool, single-tenant)
ALTER TABLE public.staff ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.attendance ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.settings ENABLE ROW LEVEL SECURITY;

CREATE POLICY "auth all staff" ON public.staff FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "auth all attendance" ON public.attendance FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "auth read settings" ON public.settings FOR SELECT TO authenticated USING (true);
CREATE POLICY "auth update settings" ON public.settings FOR UPDATE TO authenticated USING (true) WITH CHECK (true);

-- updated_at trigger for attendance
CREATE OR REPLACE FUNCTION public.touch_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END;
$$;

CREATE TRIGGER attendance_touch BEFORE UPDATE ON public.attendance
FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

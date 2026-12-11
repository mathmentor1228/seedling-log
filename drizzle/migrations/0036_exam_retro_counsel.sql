ALTER TABLE public.exam_student_analyses
  ADD COLUMN IF NOT EXISTS student_retro jsonb,
  ADD COLUMN IF NOT EXISTS retro_redo_requested_at timestamptz;

-- 수업 방식 피드백: 이름 붙은 답은 원장만 (exam_student_analyses 는 전 직원이 읽으므로 따로 둔다)
CREATE TABLE public.exam_class_feedback (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  result_id uuid NOT NULL UNIQUE REFERENCES public.student_exam_results(id) ON DELETE CASCADE,
  student_id uuid NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  base_subject text NOT NULL,
  exam_year integer,
  exam_period text,
  answers jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX exam_class_feedback_student_idx ON public.exam_class_feedback (student_id);
CREATE INDEX exam_class_feedback_cycle_idx ON public.exam_class_feedback (exam_year, exam_period);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.exam_class_feedback TO authenticated;
GRANT ALL ON public.exam_class_feedback TO service_role;
ALTER TABLE public.exam_class_feedback ENABLE ROW LEVEL SECURITY;
CREATE POLICY "admin manages exam_class_feedback" ON public.exam_class_feedback FOR ALL TO authenticated USING (public.is_admin_staff()) WITH CHECK (public.is_admin_staff());

CREATE TABLE public.exam_counsel_slots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  exam_year integer NOT NULL,
  exam_period text NOT NULL,
  teacher_id uuid NOT NULL,
  slot_date date NOT NULL,
  start_time time NOT NULL,
  end_time time NOT NULL,
  is_open boolean NOT NULL DEFAULT true,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (teacher_id, slot_date, start_time)
);
CREATE INDEX exam_counsel_slots_cycle_idx ON public.exam_counsel_slots (exam_year, exam_period, slot_date);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.exam_counsel_slots TO authenticated;
GRANT ALL ON public.exam_counsel_slots TO service_role;
ALTER TABLE public.exam_counsel_slots ENABLE ROW LEVEL SECURITY;
CREATE POLICY "admin manages exam_counsel_slots" ON public.exam_counsel_slots FOR ALL TO authenticated USING (public.is_admin_staff()) WITH CHECK (public.is_admin_staff());

CREATE TABLE public.exam_counsel_bookings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slot_id uuid NOT NULL REFERENCES public.exam_counsel_slots(id) ON DELETE RESTRICT,
  student_id uuid NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  subject text,
  topics text[] NOT NULL DEFAULT '{}',
  topic_note text,
  booked_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  cancelled_at timestamptz
);
CREATE UNIQUE INDEX exam_counsel_bookings_one_per_slot ON public.exam_counsel_bookings (slot_id) WHERE cancelled_at IS NULL;
CREATE INDEX exam_counsel_bookings_student_idx ON public.exam_counsel_bookings (student_id);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.exam_counsel_bookings TO authenticated;
GRANT ALL ON public.exam_counsel_bookings TO service_role;
ALTER TABLE public.exam_counsel_bookings ENABLE ROW LEVEL SECURITY;
CREATE POLICY "admin manages exam_counsel_bookings" ON public.exam_counsel_bookings FOR ALL TO authenticated USING (public.is_admin_staff()) WITH CHECK (public.is_admin_staff());

CREATE TABLE public.exam_counsel_no_time (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id uuid NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  exam_year integer NOT NULL,
  exam_period text NOT NULL,
  note text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (student_id, exam_year, exam_period)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.exam_counsel_no_time TO authenticated;
GRANT ALL ON public.exam_counsel_no_time TO service_role;
ALTER TABLE public.exam_counsel_no_time ENABLE ROW LEVEL SECURITY;
CREATE POLICY "admin manages exam_counsel_no_time" ON public.exam_counsel_no_time FOR ALL TO authenticated USING (public.is_admin_staff()) WITH CHECK (public.is_admin_staff());

CREATE TABLE public.student_school_grades (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id uuid NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  school_year integer NOT NULL,
  semester integer NOT NULL CHECK (semester IN (1, 2)),
  subject text NOT NULL,
  credits numeric,
  grade text NOT NULL,
  grade_system text NOT NULL CHECK (grade_system IN ('9', '5', 'achv')),
  source text NOT NULL DEFAULT 'manual' CHECK (source IN ('photo', 'manual')),
  confirmed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX student_school_grades_student_idx ON public.student_school_grades (student_id);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.student_school_grades TO authenticated;
GRANT ALL ON public.student_school_grades TO service_role;
ALTER TABLE public.student_school_grades ENABLE ROW LEVEL SECURITY;
CREATE POLICY "admin manages student_school_grades" ON public.student_school_grades FOR ALL TO authenticated USING (public.is_admin_staff()) WITH CHECK (public.is_admin_staff());

CREATE TABLE public.student_grade_uploads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id uuid NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  file_path text NOT NULL,
  content_type text,
  parsed jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX student_grade_uploads_student_idx ON public.student_grade_uploads (student_id);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.student_grade_uploads TO authenticated;
GRANT ALL ON public.student_grade_uploads TO service_role;
ALTER TABLE public.student_grade_uploads ENABLE ROW LEVEL SECURITY;
CREATE POLICY "admin manages student_grade_uploads" ON public.student_grade_uploads FOR ALL TO authenticated USING (public.is_admin_staff()) WITH CHECK (public.is_admin_staff());

CREATE TABLE public.student_admission_profiles (
  student_id uuid PRIMARY KEY REFERENCES public.students(id) ON DELETE CASCADE,
  desired_track text,
  admission_note text,
  admission_note_generated_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.student_admission_profiles TO authenticated;
GRANT ALL ON public.student_admission_profiles TO service_role;
ALTER TABLE public.student_admission_profiles ENABLE ROW LEVEL SECURITY;
CREATE POLICY "admin manages student_admission_profiles" ON public.student_admission_profiles FOR ALL TO authenticated USING (public.is_admin_staff()) WITH CHECK (public.is_admin_staff());

CREATE TABLE public.admission_reference (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  year integer NOT NULL,
  university text NOT NULL,
  major_track text,
  admission_type text,
  grade_system text NOT NULL DEFAULT '9' CHECK (grade_system IN ('9', '5')),
  cut_low numeric,
  cut_high numeric,
  source_note text,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.admission_reference TO authenticated;
GRANT ALL ON public.admission_reference TO service_role;
ALTER TABLE public.admission_reference ENABLE ROW LEVEL SECURITY;
CREATE POLICY "admin manages admission_reference" ON public.admission_reference FOR ALL TO authenticated USING (public.is_admin_staff()) WITH CHECK (public.is_admin_staff());

-- 성적표 파일: 원장만 열람 (올리기는 서버가 대신 한다)
CREATE POLICY "admin reads student-grades files" ON storage.objects FOR SELECT TO authenticated USING (bucket_id = 'student-grades' AND public.is_admin_staff());

-- 수업 피드백 집계: 원장은 전체, 선생님은 자기 담당 학생의 답만 이름 없이 받는다
CREATE OR REPLACE FUNCTION public.exam_class_feedback_summary(p_year integer, p_period text)
RETURNS TABLE(teacher_id uuid, teacher_name text, base_subject text, answers jsonb)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
  SELECT sc.teacher_id, COALESCE(p.full_name, '담당 미지정'), f.base_subject, f.answers
  FROM public.exam_class_feedback f
  LEFT JOIN LATERAL (
    SELECT DISTINCT c.teacher_id
    FROM public.student_courses c
    JOIN public.course_policies cp ON cp.id = c.course_policy_id
    WHERE c.student_id = f.student_id AND cp.subject = f.base_subject AND COALESCE(c.is_active, true)
  ) sc ON true
  LEFT JOIN public.profiles p ON p.id = sc.teacher_id
  WHERE f.exam_year = p_year AND f.exam_period = p_period
    AND (public.has_role(auth.uid(), 'admin') OR (public.has_role(auth.uid(), 'teacher') AND sc.teacher_id = auth.uid()))
$$;
REVOKE ALL ON FUNCTION public.exam_class_feedback_summary(integer, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.exam_class_feedback_summary(integer, text) TO authenticated;

-- 2026년 2학기 기말 상담 칸 56개 (15분 간격)
INSERT INTO public.exam_counsel_slots (exam_year, exam_period, teacher_id, slot_date, start_time, end_time)
SELECT 2026, '2-b', 'fca54d9c-6c05-4c5b-bf23-3671e8c333b4'::uuid, d.day, t::time, (t + interval '15 minutes')::time
FROM (VALUES (date '2026-12-14', time '18:00'), (date '2026-12-15', time '17:00'), (date '2026-12-16', time '17:00')) AS d(day, first_start)
CROSS JOIN LATERAL generate_series(d.day + d.first_start, d.day + time '21:45', interval '15 minutes') AS t;
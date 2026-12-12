CREATE TABLE public.course_applications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  season text NOT NULL DEFAULT '2027-winter',
  student_name text NOT NULL CHECK (char_length(student_name) BETWEEN 1 AND 20),
  phone text NOT NULL CHECK (phone ~ '^[0-9-]{9,13}$'),
  applicant text CHECK (applicant IS NULL OR applicant IN ('학생', '학부모')),
  grade text NOT NULL CHECK (grade IN ('예비고1', '예비고2', '예비고3')),
  regular jsonb NOT NULL DEFAULT '[]'::jsonb,
  special jsonb NOT NULL DEFAULT '[]'::jsonb,
  running_mate boolean NOT NULL DEFAULT false,
  sibling boolean NOT NULL DEFAULT false,
  monthly_total integer,
  special_total integer,
  summary_text text NOT NULL CHECK (char_length(summary_text) BETWEEN 1 AND 4000),
  status text NOT NULL DEFAULT '접수' CHECK (status IN ('접수', '확인', '취소')),
  admin_note text,
  student_id uuid REFERENCES public.students(id) ON DELETE SET NULL
);

CREATE INDEX course_applications_created_at_idx ON public.course_applications (created_at DESC);
CREATE INDEX course_applications_name_phone_idx ON public.course_applications (student_name, phone, created_at DESC);
CREATE INDEX course_applications_student_id_idx ON public.course_applications (student_id);
CREATE INDEX course_applications_status_idx ON public.course_applications (status);

GRANT SELECT, UPDATE, DELETE ON public.course_applications TO authenticated;
GRANT ALL ON public.course_applications TO service_role;

ALTER TABLE public.course_applications ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins read course applications" ON public.course_applications
  FOR SELECT TO authenticated
  USING ((select public.has_role((select auth.uid()), 'admin'::public.app_role)));
CREATE POLICY "Admins update course applications" ON public.course_applications
  FOR UPDATE TO authenticated
  USING ((select public.has_role((select auth.uid()), 'admin'::public.app_role)))
  WITH CHECK ((select public.has_role((select auth.uid()), 'admin'::public.app_role)));
CREATE POLICY "Admins delete course applications" ON public.course_applications
  FOR DELETE TO authenticated
  USING ((select public.has_role((select auth.uid()), 'admin'::public.app_role)));
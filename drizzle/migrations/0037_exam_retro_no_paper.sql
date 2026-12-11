ALTER TABLE public.exam_student_analyses
  ADD COLUMN IF NOT EXISTS student_review_method text CHECK (student_review_method IN ('paper','wrong_photos','summary')),
  ADD COLUMN IF NOT EXISTS student_summary text,
  ADD COLUMN IF NOT EXISTS student_summary_reasons text[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS student_reported_wrong_count integer CHECK (student_reported_wrong_count IS NULL OR (student_reported_wrong_count >= 0 AND student_reported_wrong_count <= 60)),
  ADD COLUMN IF NOT EXISTS student_self_score numeric CHECK (student_self_score IS NULL OR (student_self_score >= 0 AND student_self_score <= 100));

COMMENT ON COLUMN public.exam_student_analyses.student_self_score IS '학생이 직접 넣은 점수. student_exam_results.actual_score 가 들어오면 그 값이 우선하고, 통계·학부모 포털에는 내보내지 않는다.';

CREATE TABLE public.exam_wrong_item_photos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  result_id uuid NOT NULL REFERENCES public.student_exam_results(id) ON DELETE CASCADE,
  student_id uuid NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  file_path text NOT NULL,
  item_number integer CHECK (item_number IS NULL OR (item_number >= 1 AND item_number <= 60)),
  reason text,
  memo text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX exam_wrong_item_photos_result_idx ON public.exam_wrong_item_photos (result_id, created_at);

GRANT SELECT, DELETE ON public.exam_wrong_item_photos TO authenticated;
GRANT ALL ON public.exam_wrong_item_photos TO service_role;
ALTER TABLE public.exam_wrong_item_photos ENABLE ROW LEVEL SECURITY;

CREATE POLICY "staff read exam_wrong_item_photos" ON public.exam_wrong_item_photos
  FOR SELECT TO authenticated USING (public.is_staff());
CREATE POLICY "admin teacher delete exam_wrong_item_photos" ON public.exam_wrong_item_photos
  FOR DELETE TO authenticated USING (public.has_role(auth.uid(), 'admin'::app_role) OR public.has_role(auth.uid(), 'teacher'::app_role));
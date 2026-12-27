-- TESTBANK-RECORDS-V1 (2026-12-28)
-- 목적: 더멘토 취약유형 문제은행(원장 맥의 로컬 도구)이 승인한 숙제 채점, 오답, 맞춤 테스트 출제 이력을 웹에 쌓아 선생님이 학생별로 본다.
-- 원칙: 문항 원문과 정답은 올리지 않는다(문항 id와 유형 이름만). 쓰기는 엣지 함수 ingest-testbank(서비스 키)만 하고,
--       앱 사용자는 관리자와 강사만 읽는다. 로컬이 원본이므로 로컬 키(local_key)로 멱등 upsert한다.

CREATE TABLE IF NOT EXISTS public.mb_wrong_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id uuid NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  local_key text NOT NULL,
  src text NOT NULL CHECK (src IN ('workbook','book','test_wrong','test_right','nowork')),
  unit text NOT NULL,                 -- 대수 단원 코드. 예: 1-1-01
  q_type text NOT NULL,               -- 유형 이름. 예: 밑의 변환
  item_id text,                       -- 문항 id (원문 아님). 예: 1-1-01-s1-04
  ref text,                           -- 출처 메모(교재 쪽수, 출제 번호 등)
  n integer NOT NULL DEFAULT 1,
  event_date date NOT NULL,
  resolved_issue integer,             -- src='nowork'(풀이 없이 맞힘, 이해 확인 대기)가 출제로 해소된 출제 번호
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (student_id, local_key)
);
CREATE INDEX IF NOT EXISTS mb_wrong_events_student_idx ON public.mb_wrong_events(student_id, event_date DESC);

CREATE TABLE IF NOT EXISTS public.mb_homework_submissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id uuid NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  local_key text NOT NULL,
  unit text NOT NULL,
  step smallint NOT NULL,             -- 1 = 스텝 1, 2 = 스텝 2와 3
  total integer NOT NULL,
  wrong_nos integer[] NOT NULL DEFAULT '{}',    -- 오답(미제출 포함) 번호
  nowork_nos integer[] NOT NULL DEFAULT '{}',   -- 풀이 없이 답만 쓴 번호
  unread_nos integer[] NOT NULL DEFAULT '{}',   -- 사진에서 읽지 못한 번호
  submitted_label text,               -- 제출 시각(카톡에 찍힌 시각) 문자열
  submitted_date date NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (student_id, local_key)
);
CREATE INDEX IF NOT EXISTS mb_homework_submissions_student_idx ON public.mb_homework_submissions(student_id, submitted_date DESC);

CREATE TABLE IF NOT EXISTS public.mb_issues (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id uuid NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  local_key text NOT NULL,
  issue_no integer NOT NULL,
  issue_date date NOT NULL,
  mode text NOT NULL CHECK (mode IN ('daily','weekly')),
  item_ids text[] NOT NULL DEFAULT '{}',
  reasons text[] NOT NULL DEFAULT '{}',          -- 문항별 출제 근거(유형 이름, '풀이 확인 ...')
  graded boolean NOT NULL DEFAULT false,
  wrong_nos integer[] NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (student_id, local_key)
);
CREATE INDEX IF NOT EXISTS mb_issues_student_idx ON public.mb_issues(student_id, issue_date DESC);

-- 읽기: 관리자와 강사. 쓰기 정책은 두지 않는다(서비스 키를 쓰는 ingest-testbank만 기록).
ALTER TABLE public.mb_wrong_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mb_homework_submissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mb_issues ENABLE ROW LEVEL SECURITY;
DO $$ BEGIN
  CREATE POLICY "staff read mb_wrong_events" ON public.mb_wrong_events FOR SELECT TO authenticated
    USING (public.has_role(auth.uid(), 'admin'::app_role) OR public.has_role(auth.uid(), 'teacher'::app_role));
  CREATE POLICY "staff read mb_homework_submissions" ON public.mb_homework_submissions FOR SELECT TO authenticated
    USING (public.has_role(auth.uid(), 'admin'::app_role) OR public.has_role(auth.uid(), 'teacher'::app_role));
  CREATE POLICY "staff read mb_issues" ON public.mb_issues FOR SELECT TO authenticated
    USING (public.has_role(auth.uid(), 'admin'::app_role) OR public.has_role(auth.uid(), 'teacher'::app_role));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

COMMENT ON TABLE public.mb_wrong_events IS 'TESTBANK-RECORDS-V1: 문제은행 오답과 재시험 결과 이벤트(문항 원문 없음). 로컬 도구가 ingest-testbank로 기록.';
COMMENT ON TABLE public.mb_homework_submissions IS 'TESTBANK-RECORDS-V1: 카톡으로 받은 숙제의 채점 승인 결과.';
COMMENT ON TABLE public.mb_issues IS 'TESTBANK-RECORDS-V1: 맞춤 테스트(일일, 주간) 출제 이력.';

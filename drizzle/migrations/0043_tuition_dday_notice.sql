-- TUITION-DDAY-NOTICE-V1 (#41)
ALTER TABLE public.tuition_reminders
  ADD COLUMN kind text NOT NULL DEFAULT 'overdue' CHECK (kind IN ('overdue','dday')),
  ADD COLUMN status text NOT NULL DEFAULT 'sent' CHECK (status IN ('sending','sent','failed','skipped')),
  ADD COLUMN request_token uuid UNIQUE,
  ADD COLUMN error text,
  ADD COLUMN due_date date;

-- dday rows use stage 0 so the existing (student, month, stage) uniqueness keeps one row per student-month.
ALTER TABLE public.tuition_reminders DROP CONSTRAINT tuition_reminders_stage_check;
ALTER TABLE public.tuition_reminders ADD CONSTRAINT tuition_reminders_stage_check
  CHECK ((kind = 'overdue' AND stage IN (1, 2)) OR (kind = 'dday' AND stage = 0));
CREATE INDEX tuition_reminders_kind_sent_idx ON public.tuition_reminders (kind, sent_at DESC);
GRANT SELECT ON public.tuition_reminders TO authenticated;
GRANT ALL ON public.tuition_reminders TO service_role;

CREATE TABLE public.tuition_link_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reminder_id uuid NOT NULL UNIQUE REFERENCES public.tuition_reminders(id) ON DELETE CASCADE,
  student_id uuid NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  billing_month text NOT NULL,
  amount integer NOT NULL,
  requested_at timestamptz NOT NULL DEFAULT now(),
  handled_at timestamptz,
  handled_by uuid
);
CREATE INDEX tuition_link_requests_student_idx ON public.tuition_link_requests (student_id);
CREATE INDEX tuition_link_requests_open_idx ON public.tuition_link_requests (requested_at) WHERE handled_at IS NULL;
GRANT SELECT, UPDATE ON public.tuition_link_requests TO authenticated;
GRANT ALL ON public.tuition_link_requests TO service_role;
ALTER TABLE public.tuition_link_requests ENABLE ROW LEVEL SECURITY;
CREATE POLICY "admin and assistant can view link requests" ON public.tuition_link_requests
  FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'assistant'::public.app_role));
CREATE POLICY "admin and assistant can close link requests" ON public.tuition_link_requests
  FOR UPDATE TO authenticated
  USING (public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'assistant'::public.app_role))
  WITH CHECK (public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'assistant'::public.app_role));

ALTER TABLE public.academy_profile
  ADD COLUMN tuition_dday_notice_enabled boolean NOT NULL DEFAULT false;

-- Same rule as the "자동 청구 생성" button (buildStudentBillings).
CREATE OR REPLACE FUNCTION public.generate_monthly_billing(p_month text)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $fn$
DECLARE
  v_start date;
  v_last integer;
  v_count integer;
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.is_staff() THEN
    RAISE EXCEPTION '직원만 청구를 생성할 수 있습니다' USING ERRCODE = '42501';
  END IF;
  IF p_month IS NULL OR p_month !~ '^\d{4}-(0[1-9]|1[0-2])$' THEN
    RAISE EXCEPTION 'month must be YYYY-MM';
  END IF;
  IF p_month < '2026-10' THEN
    RAISE EXCEPTION '2026년 10월부터 청구를 생성할 수 있습니다';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtext('generate_monthly_billing:' || p_month));
  v_start := to_date(p_month || '-01', 'YYYY-MM-DD');
  v_last := extract(day FROM (v_start + interval '1 month' - interval '1 day'))::integer;

  INSERT INTO public.billing_schedules
    (student_id, student_course_id, billing_month, base_amount, discount_amount, extra_amount, extra_memo, final_amount, due_date, status)
  SELECT s.id, NULL, p_month, f.fee, 0, COALESCE(i.fee, 0),
         CASE WHEN i.student_id IS NOT NULL THEN '특강료 ' || to_char(i.fee, 'FM999,999,999,990') || '원' END,
         f.fee + COALESCE(i.fee, 0),
         v_start + (LEAST(GREATEST(1, COALESCE(NULLIF(s.payment_due_day, 0), 1)), v_last) - 1),
         'pending'
  FROM public.students s
  CROSS JOIN LATERAL (SELECT public.student_monthly_fee(s.id, p_month) AS fee) f
  LEFT JOIN (
    SELECT student_id, SUM(COALESCE(fee, 0))::integer AS fee
    FROM public.intensive_applications
    WHERE billed_month = p_month AND student_id IS NOT NULL
    GROUP BY student_id
  ) i ON i.student_id = s.id
  WHERE s.enrollment_status IN ('재학', '재등원')
    AND f.fee > 0
    AND NOT EXISTS (SELECT 1 FROM public.billing_schedules b WHERE b.student_id = s.id AND b.billing_month = p_month);
  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$fn$;
REVOKE ALL ON FUNCTION public.generate_monthly_billing(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.generate_monthly_billing(text) TO authenticated, service_role;

-- Daily job: only when tomorrow (Asia/Seoul) is day 1, create next month's bills.
CREATE OR REPLACE FUNCTION public.generate_next_month_billing_at_month_end()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $fn$
DECLARE
  v_tomorrow date := (now() AT TIME ZONE 'Asia/Seoul')::date + 1;
BEGIN
  IF extract(day FROM v_tomorrow) <> 1 THEN
    RETURN 0;
  END IF;
  RETURN public.generate_monthly_billing(to_char(v_tomorrow, 'YYYY-MM'));
END;
$fn$;
REVOKE ALL ON FUNCTION public.generate_next_month_billing_at_month_end() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.generate_next_month_billing_at_month_end() TO service_role;

-- Self-check with a far-future month; its rows are removed before the migration finishes.
DO $chk$
DECLARE
  v_before bigint;
  v_made integer;
  v_expected integer;
  v_bad integer;
  v_again integer;
BEGIN
  SELECT count(*) INTO v_before FROM public.billing_schedules;
  IF EXISTS (SELECT 1 FROM public.billing_schedules WHERE billing_month = '2099-02') THEN
    RAISE EXCEPTION 'self-check month already has rows';
  END IF;
  SELECT count(*) INTO v_expected FROM public.students s
   WHERE s.enrollment_status IN ('재학','재등원') AND public.student_monthly_fee(s.id, '2099-02') > 0;
  v_made := public.generate_monthly_billing('2099-02');
  IF v_made <> v_expected THEN RAISE EXCEPTION 'self-check: made % expected %', v_made, v_expected; END IF;
  SELECT count(*) INTO v_bad FROM public.billing_schedules b JOIN public.students s ON s.id = b.student_id
   WHERE b.billing_month = '2099-02'
     AND (b.base_amount <> public.student_monthly_fee(s.id, '2099-02')
       OR b.final_amount <> b.base_amount + b.extra_amount
       OR b.discount_amount <> 0 OR b.status <> 'pending'
       OR b.due_date <> make_date(2099, 2, LEAST(GREATEST(1, COALESCE(NULLIF(s.payment_due_day, 0), 1)), 28)));
  IF v_bad <> 0 THEN RAISE EXCEPTION 'self-check: % rows differ from the button rule', v_bad; END IF;
  v_again := public.generate_monthly_billing('2099-02');
  IF v_again <> 0 THEN RAISE EXCEPTION 'self-check: second run made %', v_again; END IF;
  DELETE FROM public.billing_schedules WHERE billing_month = '2099-02';
  IF (SELECT count(*) FROM public.billing_schedules) <> v_before THEN RAISE EXCEPTION 'self-check: row count changed'; END IF;
END;
$chk$;
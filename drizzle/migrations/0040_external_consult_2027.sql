-- lovable-cron-fallback-reviewed: time-based 30-day retention delete; the owner asked for a 5-minute cadence and no row event can trigger an expiry
-- EXTERNAL-CONSULT-2027: 외부 학부모 상담 신청 (신규 행 전용 30일 수명). 기존 행은 건드리지 않는다.

ALTER TABLE public.consultation_leads
  ADD COLUMN IF NOT EXISTS external_consult_expires_at timestamptz;

COMMENT ON COLUMN public.consultation_leads.external_consult_expires_at IS
  '2027 외부 수강 상담 신청 전용 삭제 예정 시각. referral_source = ''2027 외부 수강 상담''인 행에만 쓴다. 기존 상담은 NULL.';

-- 수명 표시는 외부 상담 표시와 함께일 때만 쓸 수 있다 (기존 형식의 행은 절대 삭제 대상이 되지 않는다).
ALTER TABLE public.consultation_leads
  ADD CONSTRAINT consultation_leads_external_consult_marker_check
  CHECK (external_consult_expires_at IS NULL OR referral_source = '2027 외부 수강 상담');

CREATE INDEX IF NOT EXISTS idx_consultation_leads_external_expiry
  ON public.consultation_leads (external_consult_expires_at)
  WHERE external_consult_expires_at IS NOT NULL;

-- 삭제: 두 표시가 모두 맞고 기한이 지난 상담 행만.
CREATE OR REPLACE FUNCTION public.purge_external_consult_2027()
RETURNS integer
LANGUAGE sql
SET search_path = ''
AS $fn$
  WITH gone AS (
    DELETE FROM public.consultation_leads
    WHERE external_consult_expires_at IS NOT NULL
      AND referral_source = '2027 외부 수강 상담'
      AND external_consult_expires_at <= pg_catalog.now()
    RETURNING 1
  )
  SELECT pg_catalog.count(*)::integer FROM gone;
$fn$;

REVOKE ALL ON FUNCTION public.purge_external_consult_2027() FROM PUBLIC, anon, authenticated, service_role;

-- 저장 전용: service_role만 호출. 삭제 예약이 등록·활성 상태가 아니면 거절한다 (SQLSTATE XCG01).
CREATE OR REPLACE FUNCTION public.submit_external_consult_2027(entry jsonb)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $fn$
DECLARE
  v_request uuid;
  v_name text := pg_catalog.btrim(entry->>'name');
  v_school text := pg_catalog.btrim(entry->>'school');
  v_phone text := entry->>'phone';
  v_level text := entry->>'school_level';
  v_year integer;
  v_time text := entry->>'time';
  v_subjects text[];
  v_job_ok boolean := false;
BEGIN
  IF pg_catalog.to_regclass('cron.job') IS NOT NULL THEN
    SELECT EXISTS (
      SELECT 1 FROM cron.job j
      WHERE j.jobname = 'purge-external-consult-2027'
        AND j.active
        AND j.schedule = '3-59/5 * * * *'
        AND j.command = 'SELECT public.purge_external_consult_2027();'
    ) INTO v_job_ok;
  END IF;
  IF NOT v_job_ok THEN
    RAISE EXCEPTION 'external consult purge job is not registered and active' USING ERRCODE = 'XCG01';
  END IF;

  IF pg_catalog.jsonb_typeof(entry) IS DISTINCT FROM 'object'
     OR pg_catalog.jsonb_typeof(entry->'subjects') IS DISTINCT FROM 'array'
     OR (entry->>'request_id') IS NULL
     OR (entry->>'request_id') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
     OR (entry->>'grade_year') IS NULL
     OR (entry->>'grade_year') !~ '^[1-3]$' THEN
    RAISE EXCEPTION 'invalid external consult entry' USING ERRCODE = '22023';
  END IF;
  v_request := (entry->>'request_id')::uuid;
  v_year := (entry->>'grade_year')::integer;
  SELECT pg_catalog.array_agg(s) INTO v_subjects FROM pg_catalog.jsonb_array_elements_text(entry->'subjects') AS t(s);

  IF v_name IS NULL OR pg_catalog.char_length(v_name) NOT BETWEEN 2 AND 30
     OR v_school IS NULL OR pg_catalog.char_length(v_school) NOT BETWEEN 2 AND 40
     OR v_phone IS NULL OR v_phone !~ '^01[016789][0-9]{7,8}$'
     OR (v_level, v_year) NOT IN (('중', 3), ('고', 1), ('고', 2))
     OR v_time IS NULL OR v_time NOT IN ('평일 오전', '평일 오후', '평일 저녁', '주말', '시간 조율 가능')
     OR v_subjects IS NULL OR pg_catalog.cardinality(v_subjects) NOT BETWEEN 1 AND 7
     OR NOT (v_subjects <@ ARRAY['수학', '영어', '국어', '과학', '물리', '화학', '아직 미정'])
     OR (SELECT pg_catalog.count(DISTINCT s) FROM pg_catalog.unnest(v_subjects) AS u(s)) <> pg_catalog.cardinality(v_subjects)
     OR ('아직 미정' = ANY (v_subjects) AND pg_catalog.cardinality(v_subjects) <> 1) THEN
    RAISE EXCEPTION 'invalid external consult entry' USING ERRCODE = '22023';
  END IF;

  -- 같은 요청 번호의 재전송은 같은 행 번호가 되어 추가되지 않는다.
  INSERT INTO public.consultation_leads (
    id, status, student_name, guardian_phone, school, school_level, grade_year, subjects,
    referral_source, preferred_date, preferred_time, appointment_at, external_consult_expires_at
  ) VALUES (
    pg_catalog.md5('mentor-external-consult-2027-v1:' || v_request::text)::uuid,
    'requested', v_name, v_phone, v_school, v_level, v_year, v_subjects,
    '2027 외부 수강 상담', NULL, v_time, NULL, pg_catalog.now() + interval '30 days'
  )
  ON CONFLICT (id) DO NOTHING;
END;
$fn$;

REVOKE ALL ON FUNCTION public.submit_external_consult_2027(jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.submit_external_consult_2027(jsonb) TO service_role;

-- 삭제 예약 등록 + 가상 행 자체 검증. 하나라도 어긋나면 예외로 이 마이그레이션 전체가 되돌려진다.
DO $test$
DECLARE
  v_fake jsonb := pg_catalog.jsonb_build_object(
    'request_id', '0f0f0f0f-0f0f-4f0f-8f0f-0f0f0f0f0f0f', 'name', '가상검증', 'school', '가상학교',
    'phone', '01000000000', 'school_level', '고', 'grade_year', 1,
    'subjects', pg_catalog.jsonb_build_array('수학', '영어'), 'time', '주말');
  v_fake_id uuid := pg_catalog.md5('mentor-external-consult-2027-v1:0f0f0f0f-0f0f-4f0f-8f0f-0f0f0f0f0f0f')::uuid;
  a uuid := gen_random_uuid(); b uuid := gen_random_uuid(); c uuid := gen_random_uuid(); d uuid := gen_random_uuid();
  n0 bigint; n1 bigint; n2 bigint; n_end bigint;
  gate_refused boolean := false; e_blocked boolean := false; bad_rejected boolean := false; mixed_rejected boolean := false;
  n_deleted integer; a_gone boolean; rest_kept boolean; rpc_count integer; rpc_ok boolean;
BEGIN
  IF has_function_privilege('anon', 'public.submit_external_consult_2027(jsonb)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.submit_external_consult_2027(jsonb)', 'EXECUTE')
     OR NOT has_function_privilege('service_role', 'public.submit_external_consult_2027(jsonb)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.purge_external_consult_2027()', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.purge_external_consult_2027()', 'EXECUTE') THEN
    RAISE EXCEPTION 'EXTERNAL-CONSULT SELFTEST: function privileges are wrong';
  END IF;

  IF pg_catalog.to_regclass('cron.job') IS NULL THEN
    RAISE NOTICE 'pg_cron is not installed: no purge job, so submit_external_consult_2027 refuses every insert';
    RETURN;
  END IF;

  SELECT pg_catalog.count(*) INTO n0 FROM public.consultation_leads;

  -- 1) 예약이 없을 때는 저장을 거절해야 한다.
  PERFORM cron.unschedule(j.jobid) FROM cron.job j WHERE j.jobname = 'purge-external-consult-2027';
  BEGIN
    PERFORM public.submit_external_consult_2027(v_fake);
  EXCEPTION WHEN SQLSTATE 'XCG01' THEN gate_refused := true;
  END;

  -- 2) 삭제 예약 등록 (5분 간격).
  PERFORM cron.schedule('purge-external-consult-2027', '3-59/5 * * * *', 'SELECT public.purge_external_consult_2027();');
  IF NOT EXISTS (
    SELECT 1 FROM cron.job j
    WHERE j.jobname = 'purge-external-consult-2027' AND j.active AND j.schedule = '3-59/5 * * * *'
      AND j.command = 'SELECT public.purge_external_consult_2027();' AND j.username = current_user::text
  ) THEN
    RAISE EXCEPTION 'EXTERNAL-CONSULT SELFTEST: purge job was not registered as active';
  END IF;

  -- 3) 가상 행으로 삭제 범위와 저장 통로를 시험하고 되돌린다.
  BEGIN
    INSERT INTO public.consultation_leads (id, student_name, guardian_phone, referral_source, external_consult_expires_at) VALUES
      (a, '가상검증A', '00000000000', '2027 외부 수강 상담', pg_catalog.now() - interval '1 minute'),
      (b, '가상검증B', '00000000000', '2027 외부 수강 상담', pg_catalog.now() + interval '30 days'),
      (c, '가상검증C', '00000000000', '2027 외부 수강 상담', NULL),
      (d, '가상검증D', '00000000000', NULL, NULL);
    BEGIN
      INSERT INTO public.consultation_leads (student_name, guardian_phone, referral_source, external_consult_expires_at)
      VALUES ('가상검증E', '00000000000', '지인 소개', pg_catalog.now() - interval '1 minute');
    EXCEPTION WHEN check_violation THEN e_blocked := true;
    END;

    n_deleted := public.purge_external_consult_2027();
    a_gone := NOT EXISTS (SELECT 1 FROM public.consultation_leads WHERE id = a);
    SELECT pg_catalog.count(*) = 3 INTO rest_kept FROM public.consultation_leads WHERE id IN (b, c, d);
    SELECT pg_catalog.count(*) INTO n1 FROM public.consultation_leads;

    PERFORM public.submit_external_consult_2027(v_fake);
    PERFORM public.submit_external_consult_2027(v_fake);
    SELECT pg_catalog.count(*)::integer,
           pg_catalog.bool_and(l.status = 'requested' AND l.preferred_date IS NULL AND l.appointment_at IS NULL
             AND l.preferred_time = '주말' AND l.referral_source = '2027 외부 수강 상담'
             AND l.external_consult_expires_at = l.created_at + interval '30 days'
             AND l.school_level = '고' AND l.grade_year = 1 AND l.subjects = ARRAY['수학', '영어']
             AND l.guardian_phone = '01000000000' AND l.converted_student_id IS NULL)
      INTO rpc_count, rpc_ok
      FROM public.consultation_leads l WHERE l.id = v_fake_id;
    SELECT pg_catalog.count(*) INTO n2 FROM public.consultation_leads;

    BEGIN
      PERFORM public.submit_external_consult_2027(v_fake || pg_catalog.jsonb_build_object('phone', '021234567'));
    EXCEPTION WHEN SQLSTATE '22023' THEN bad_rejected := true;
    END;
    BEGIN
      PERFORM public.submit_external_consult_2027(v_fake || pg_catalog.jsonb_build_object('subjects', pg_catalog.jsonb_build_array('아직 미정', '수학')));
    EXCEPTION WHEN SQLSTATE '22023' THEN mixed_rejected := true;
    END;

    RAISE EXCEPTION 'rollback virtual rows' USING ERRCODE = 'XCRBK';
  EXCEPTION WHEN SQLSTATE 'XCRBK' THEN NULL;
  END;

  SELECT pg_catalog.count(*) INTO n_end FROM public.consultation_leads;

  IF NOT (gate_refused AND e_blocked AND n_deleted = 1 AND a_gone AND rest_kept AND n1 = n0 + 3
          AND rpc_count = 1 AND rpc_ok AND n2 = n1 + 1 AND bad_rejected AND mixed_rejected AND n_end = n0) THEN
    RAISE EXCEPTION 'EXTERNAL-CONSULT SELFTEST FAILED: gate=% check=% deleted=% a_gone=% rest_kept=% delta1=% rpc_count=% rpc_ok=% delta2=% bad=% mixed=% restored=%',
      gate_refused, e_blocked, n_deleted, a_gone, rest_kept, n1 - n0, rpc_count, rpc_ok, n2 - n1, bad_rejected, mixed_rejected, n_end = n0;
  END IF;
END
$test$;
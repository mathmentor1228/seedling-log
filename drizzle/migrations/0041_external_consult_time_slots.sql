-- EXTERNAL-CONSULT-2027: 희망 시간 허용값에 월~금 15:00~18:00(30분 간격) 35개 추가. 예전 5개는 한시 호환.
-- 시간 조건 한 곳만 바뀌고 나머지 본문은 0040과 같다.
CREATE OR REPLACE FUNCTION public.submit_external_consult_2027(entry jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
     OR v_time IS NULL
     OR (v_time NOT IN ('평일 오전', '평일 오후', '평일 저녁', '주말', '시간 조율 가능')
         AND v_time !~ '^(월요일|화요일|수요일|목요일|금요일) (15:00|15:30|16:00|16:30|17:00|17:30|18:00)$')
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
$function$;

-- 가상 검증: 실패하면 마이그레이션 전체가 적용되지 않는다. 가상 행만 넣고 바로 지운다.
DO $do$
DECLARE
  v_req constant text := 'a1b2c3d4-0000-4000-8000-00000000c0de';
  v_id constant uuid := pg_catalog.md5('mentor-external-consult-2027-v1:' || v_req)::uuid;
  v_base jsonb := pg_catalog.jsonb_build_object(
    'request_id', v_req, 'name', '시간검증가상', 'school', '가상중학교', 'phone', '01000000000',
    'school_level', '중', 'grade_year', 3, 'subjects', pg_catalog.jsonb_build_array('수학'));
  v_before bigint;
  v_after bigint;
  v_n integer;
  v_bad text;
BEGIN
  SELECT pg_catalog.count(*) INTO v_before FROM public.consultation_leads;
  IF EXISTS (SELECT 1 FROM public.consultation_leads WHERE id = v_id) THEN
    RAISE EXCEPTION 'virtual check id already exists';
  END IF;

  FOREACH v_bad IN ARRAY ARRAY['토요일 15:00', '일요일 16:00', '월요일 14:30', '금요일 18:30', '월요일 15:15', '월요일 15:00 ', '새벽'] LOOP
    BEGIN
      PERFORM public.submit_external_consult_2027(v_base || pg_catalog.jsonb_build_object('time', v_bad));
      RAISE EXCEPTION 'time % should have been rejected', v_bad USING ERRCODE = 'XCT01';
    EXCEPTION WHEN SQLSTATE '22023' THEN NULL;
    END;
  END LOOP;

  PERFORM public.submit_external_consult_2027(v_base || pg_catalog.jsonb_build_object('time', '월요일 15:00'));
  SELECT pg_catalog.count(*) INTO v_n FROM public.consultation_leads
   WHERE id = v_id AND preferred_time = '월요일 15:00' AND status = 'requested'
     AND referral_source = '2027 외부 수강 상담' AND external_consult_expires_at IS NOT NULL;
  IF v_n <> 1 THEN RAISE EXCEPTION 'new slot time was not stored'; END IF;
  DELETE FROM public.consultation_leads WHERE id = v_id AND student_name = '시간검증가상';

  PERFORM public.submit_external_consult_2027(v_base || pg_catalog.jsonb_build_object('time', '금요일 18:00'));
  PERFORM public.submit_external_consult_2027(v_base || pg_catalog.jsonb_build_object('time', '금요일 18:00'));
  SELECT pg_catalog.count(*) INTO v_n FROM public.consultation_leads WHERE id = v_id AND preferred_time = '금요일 18:00';
  IF v_n <> 1 THEN RAISE EXCEPTION 'friday slot was not stored once'; END IF;
  DELETE FROM public.consultation_leads WHERE id = v_id AND student_name = '시간검증가상';

  PERFORM public.submit_external_consult_2027(v_base || pg_catalog.jsonb_build_object('time', '평일 저녁'));
  SELECT pg_catalog.count(*) INTO v_n FROM public.consultation_leads WHERE id = v_id AND preferred_time = '평일 저녁';
  IF v_n <> 1 THEN RAISE EXCEPTION 'legacy time was not stored'; END IF;
  DELETE FROM public.consultation_leads WHERE id = v_id AND student_name = '시간검증가상';

  SELECT pg_catalog.count(*) INTO v_after FROM public.consultation_leads;
  IF v_after <> v_before OR EXISTS (SELECT 1 FROM public.consultation_leads WHERE id = v_id) THEN
    RAISE EXCEPTION 'virtual check rows were not cleaned up';
  END IF;
END;
$do$;
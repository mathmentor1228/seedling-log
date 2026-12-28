CREATE TABLE public.runningmate_members (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), student_id uuid NOT NULL REFERENCES public.students(id) ON DELETE CASCADE UNIQUE, start_date date NOT NULL, end_date date NOT NULL, active boolean NOT NULL DEFAULT true, CONSTRAINT runningmate_member_dates CHECK(end_date >= start_date));
GRANT SELECT,INSERT,UPDATE,DELETE ON public.runningmate_members TO authenticated;
GRANT ALL ON public.runningmate_members TO service_role;
ALTER TABLE public.runningmate_members ENABLE ROW LEVEL SECURITY;
CREATE POLICY runningmate_members_read ON public.runningmate_members FOR SELECT TO authenticated USING ((select public.is_staff()));
CREATE POLICY runningmate_members_insert ON public.runningmate_members FOR INSERT TO authenticated WITH CHECK ((select public.has_role((select auth.uid()),'admin')));
CREATE POLICY runningmate_members_update ON public.runningmate_members FOR UPDATE TO authenticated USING ((select public.has_role((select auth.uid()),'admin'))) WITH CHECK ((select public.has_role((select auth.uid()),'admin')));
CREATE POLICY runningmate_members_delete ON public.runningmate_members FOR DELETE TO authenticated USING ((select public.has_role((select auth.uid()),'admin')));
ALTER TABLE public.study_sessions ADD COLUMN net_study_minutes integer, ADD COLUMN teacher_confirmed_at timestamptz, ADD COLUMN teacher_confirmed_by uuid, ADD COLUMN duty_teacher_name text;
ALTER TABLE public.study_sessions ADD CONSTRAINT runningmate_minutes CHECK(net_study_minutes IS NULL OR net_study_minutes BETWEEN 0 AND 1440);
CREATE UNIQUE INDEX study_runningmate_day ON public.study_sessions(student_id,session_date) WHERE session_type='runningmate';
ALTER TABLE public.study_session_tasks ADD COLUMN subject text, ADD COLUMN amount text, ADD COLUMN proof_required boolean NOT NULL DEFAULT true, ADD COLUMN created_by uuid, ADD COLUMN carry_over boolean NOT NULL DEFAULT true, ADD COLUMN carried_from uuid REFERENCES public.study_session_tasks(id) ON DELETE SET NULL, ADD COLUMN status text NOT NULL DEFAULT 'todo', ADD COLUMN reviewed_by uuid, ADD COLUMN reviewed_at timestamptz;
ALTER TABLE public.study_session_tasks ADD CONSTRAINT runningmate_task_status CHECK(status IN ('todo','submitted','passed','redo'));
CREATE UNIQUE INDEX study_tasks_carried_once ON public.study_session_tasks(carried_from) WHERE carried_from IS NOT NULL;
CREATE INDEX study_tasks_created_by ON public.study_session_tasks(created_by);
CREATE TABLE public.study_task_photos (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), task_id uuid NOT NULL REFERENCES public.study_session_tasks(id) ON DELETE CASCADE, storage_path text NOT NULL UNIQUE, created_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX study_task_photos_task ON public.study_task_photos(task_id,created_at);
GRANT SELECT ON public.study_task_photos TO authenticated;
GRANT ALL ON public.study_task_photos TO service_role;
ALTER TABLE public.study_task_photos ENABLE ROW LEVEL SECURITY;
CREATE POLICY study_task_photos_read ON public.study_task_photos FOR SELECT TO authenticated USING ((select public.is_staff()));
CREATE POLICY runningmate_proofs_staff_read ON storage.objects FOR SELECT TO authenticated USING(bucket_id='runningmate-proofs' AND (select public.is_staff()));
ALTER PUBLICATION supabase_realtime ADD TABLE public.runningmate_members, public.study_task_photos;
CREATE FUNCTION public.prepare_runningmate_day(p_student_id uuid,p_date date) RETURNS uuid LANGUAGE plpgsql SECURITY INVOKER SET search_path=public AS $$
DECLARE sid uuid;
BEGIN
IF NOT EXISTS(SELECT 1 FROM runningmate_members WHERE student_id=p_student_id AND active AND p_date BETWEEN start_date AND end_date) THEN RETURN NULL; END IF;
PERFORM pg_advisory_xact_lock(hashtextextended(p_student_id::text,0));
INSERT INTO study_sessions(student_id,session_date,session_type,start_time,end_time,subject) VALUES(p_student_id,p_date,'runningmate','11:00','16:00','기타') ON CONFLICT(student_id,session_date) WHERE session_type='runningmate' DO NOTHING;
SELECT id INTO sid FROM study_sessions WHERE student_id=p_student_id AND session_date=p_date AND session_type='runningmate';
INSERT INTO study_session_tasks(session_id,content,sort_order,subject,amount,proof_required,carry_over,carried_from,created_by)
SELECT sid,t.content,t.sort_order,t.subject,t.amount,t.proof_required,t.carry_over,t.id,t.created_by FROM study_session_tasks t JOIN study_sessions s ON s.id=t.session_id WHERE s.student_id=p_student_id AND s.session_type='runningmate' AND s.session_date<p_date AND t.status<>'passed' AND t.carry_over AND NOT EXISTS(SELECT 1 FROM study_session_tasks child WHERE child.carried_from=t.id) ON CONFLICT DO NOTHING;
RETURN sid;
END $$;
REVOKE ALL ON FUNCTION public.prepare_runningmate_day(uuid,date) FROM public,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.prepare_runningmate_day(uuid,date) TO service_role;
CREATE FUNCTION public.add_runningmate_tasks(p_student_ids uuid[],p_from date,p_to date,p_tasks jsonb) RETURNS integer LANGUAGE plpgsql SECURITY INVOKER SET search_path=public AS $$
DECLARE st uuid; d date; sid uuid; t jsonb; n integer:=0;
BEGIN
IF NOT public.is_staff() THEN RAISE EXCEPTION '직원만 과제를 넣을 수 있습니다'; END IF;
IF p_to<p_from OR p_to-p_from>13 OR coalesce(cardinality(p_student_ids),0) NOT BETWEEN 1 AND 100 OR jsonb_typeof(p_tasks)<>'array' OR jsonb_array_length(p_tasks) NOT BETWEEN 1 AND 30 THEN RAISE EXCEPTION '학생과 최대 14일 날짜 범위, 과제를 확인하세요'; END IF;
FOREACH st IN ARRAY p_student_ids LOOP
FOR d IN SELECT generate_series(p_from,p_to,'1 day'::interval)::date LOOP
IF NOT EXISTS(SELECT 1 FROM runningmate_members WHERE student_id=st AND active AND d BETWEEN start_date AND end_date) THEN RAISE EXCEPTION '참여 기간 밖의 학생 또는 날짜입니다'; END IF;
INSERT INTO study_sessions(student_id,session_date,session_type,start_time,end_time,subject,created_by) VALUES(st,d,'runningmate','11:00','16:00','기타',auth.uid()) ON CONFLICT(student_id,session_date) WHERE session_type='runningmate' DO NOTHING;
SELECT id INTO sid FROM study_sessions WHERE student_id=st AND session_date=d AND session_type='runningmate' FOR UPDATE;
IF EXISTS(SELECT 1 FROM study_sessions WHERE id=sid AND status='completed') THEN RAISE EXCEPTION '하원한 날의 과제는 추가할 수 없습니다'; END IF;
FOR t IN SELECT value FROM jsonb_array_elements(p_tasks) LOOP
IF length(trim(coalesce(t->>'content',''))) NOT BETWEEN 1 AND 2000 OR length(coalesce(t->>'amount',''))>200 OR coalesce(t->>'subject','') NOT IN ('수학','영어','국어','과학','사회','기타') THEN RAISE EXCEPTION '과목, 내용, 분량을 확인하세요'; END IF;
INSERT INTO study_session_tasks(session_id,content,subject,amount,proof_required,carry_over,created_by,sort_order) VALUES(sid,trim(t->>'content'),t->>'subject',t->>'amount',coalesce((t->>'proof_required')::boolean,true),coalesce((t->>'carry_over')::boolean,true),auth.uid(),(SELECT coalesce(max(sort_order),-1)+1 FROM study_session_tasks WHERE session_id=sid)); n:=n+1;
END LOOP;
END LOOP;
END LOOP; RETURN n;
END $$;
REVOKE ALL ON FUNCTION public.add_runningmate_tasks(uuid[],date,date,jsonb) FROM public,anon;
GRANT EXECUTE ON FUNCTION public.add_runningmate_tasks(uuid[],date,date,jsonb) TO authenticated;
CREATE FUNCTION public.submit_runningmate_task(p_student_id uuid,p_task_id uuid,p_paths text[]) RETURNS text[] LANGUAGE plpgsql SECURITY INVOKER SET search_path=public AS $$
DECLARE t public.study_session_tasks; s public.study_sessions; old_paths text[];
BEGIN
SELECT * INTO t FROM study_session_tasks WHERE id=p_task_id FOR UPDATE;
SELECT * INTO s FROM study_sessions WHERE id=t.session_id;
IF s.id IS NULL OR s.student_id<>p_student_id OR s.session_type<>'runningmate' OR s.session_date<>(now() AT TIME ZONE 'Asia/Seoul')::date OR s.status<>'in_progress' OR t.status NOT IN ('todo','redo') OR NOT EXISTS(SELECT 1 FROM runningmate_members WHERE student_id=p_student_id AND active AND s.session_date BETWEEN start_date AND end_date) THEN RAISE EXCEPTION '지금 제출할 수 없는 과제입니다'; END IF;
IF coalesce(cardinality(p_paths),0)>3 OR (t.proof_required AND coalesce(cardinality(p_paths),0)<1) OR EXISTS(SELECT 1 FROM unnest(p_paths) p WHERE p NOT LIKE p_student_id::text||'/'||p_task_id::text||'/%') THEN RAISE EXCEPTION '사진은 과제별 1~3장입니다'; END IF;
SELECT array_agg(storage_path) INTO old_paths FROM study_task_photos WHERE task_id=t.id;
DELETE FROM study_task_photos WHERE task_id=t.id;
INSERT INTO study_task_photos(task_id,storage_path) SELECT t.id,unnest(p_paths);
UPDATE study_session_tasks SET status='submitted',is_completed=false,completed_at=now(),reviewed_by=NULL,reviewed_at=NULL WHERE id=t.id;
RETURN coalesce(old_paths,'{}'::text[]);
END $$;
REVOKE ALL ON FUNCTION public.submit_runningmate_task(uuid,uuid,text[]) FROM public,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.submit_runningmate_task(uuid,uuid,text[]) TO service_role;
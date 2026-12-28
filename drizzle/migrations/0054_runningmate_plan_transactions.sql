CREATE FUNCTION public.rebuild_runningmate_plan(p_plan_id uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path=public AS $$
DECLARE p runningmate_week_plans; i runningmate_plan_items; ds date[]; d date; sid uuid; n int; used int; next_unit int; share int; idx int; cnt int:=0; skipped jsonb:='[]';
BEGIN
SELECT * INTO p FROM runningmate_week_plans WHERE id=p_plan_id FOR UPDATE;
IF p.id IS NULL OR p.status<>'approved' THEN RETURN jsonb_build_object('created',0,'skipped',skipped); END IF;
PERFORM pg_advisory_xact_lock(hashtextextended(p.student_id::text,0));
-- Only unsubmitted future tasks are replaceable. Carried work is never re-split.
DELETE FROM study_session_tasks t USING study_sessions s WHERE t.session_id=s.id AND s.student_id=p.student_id AND s.session_type='runningmate' AND s.actual_start_at IS NULL AND s.session_date>=(now() AT TIME ZONE 'Asia/Seoul')::date AND t.plan_item_id IN (SELECT id FROM runningmate_plan_items WHERE plan_id=p.id) AND t.carried_from IS NULL AND t.status IN ('todo','redo');
FOR i IN SELECT * FROM runningmate_plan_items WHERE plan_id=p.id ORDER BY sort_order,id LOOP
IF i.source='teacher' THEN
 d:=p.week_start+i.weekday-1;
 IF NOT EXISTS(SELECT 1 FROM runningmate_active_days(p.week_start) a WHERE a=d) THEN skipped:=skipped||jsonb_build_array(i.subject||' · '||i.title||' ('||d::text||')'); CONTINUE; END IF;
 IF d<(now() AT TIME ZONE 'Asia/Seoul')::date OR EXISTS(SELECT 1 FROM study_sessions WHERE student_id=p.student_id AND session_type='runningmate' AND session_date=d AND actual_start_at IS NOT NULL) THEN CONTINUE; END IF;
 INSERT INTO study_sessions(student_id,session_date,session_type,start_time,end_time,subject) VALUES(p.student_id,d,'runningmate','11:00','16:00','기타') ON CONFLICT(student_id,session_date) WHERE session_type='runningmate' DO NOTHING;
 SELECT id INTO sid FROM study_sessions WHERE student_id=p.student_id AND session_type='runningmate' AND session_date=d;
 INSERT INTO study_session_tasks(session_id,plan_item_id,source,content,subject,amount,proof_kinds,created_by,sort_order) VALUES(sid,i.id,'teacher',concat_ws(' · ',i.title,nullif(i.content,'')),i.subject,i.amount,CASE WHEN i.proof_kind='lecture' THEN ARRAY['note','capture'] ELSE ARRAY['photo'] END,i.created_by,i.sort_order) ON CONFLICT DO NOTHING;
 cnt:=cnt+1;
ELSE
 SELECT coalesce(sum(t.unit_to-t.unit_from+1),0),coalesce(max(t.unit_to)+1,i.start_unit) INTO used,next_unit FROM study_session_tasks t JOIN study_sessions s ON s.id=t.session_id WHERE t.plan_item_id=i.id AND t.carried_from IS NULL AND (s.actual_start_at IS NOT NULL OR s.session_date<(now() AT TIME ZONE 'Asia/Seoul')::date OR t.status IN ('submitted','passed'));
 n:=greatest(0,i.total_units-used); next_unit:=greatest(next_unit,i.start_unit);
 SELECT array_agg(a ORDER BY a) INTO ds FROM runningmate_active_days(p.week_start) a WHERE a>=(now() AT TIME ZONE 'Asia/Seoul')::date AND NOT EXISTS(SELECT 1 FROM study_sessions s WHERE s.student_id=p.student_id AND s.session_type='runningmate' AND s.session_date=a AND (s.actual_start_at IS NOT NULL OR EXISTS(SELECT 1 FROM study_session_tasks t WHERE t.session_id=s.id AND t.plan_item_id=i.id AND t.carried_from IS NULL)));
 IF coalesce(cardinality(ds),0)=0 THEN CONTINUE; END IF;
 FOR idx IN 1..cardinality(ds) LOOP
 share:=n/cardinality(ds)+CASE WHEN idx<=n%cardinality(ds) THEN 1 ELSE 0 END; IF share=0 THEN CONTINUE; END IF; d:=ds[idx];
 INSERT INTO study_sessions(student_id,session_date,session_type,start_time,end_time,subject) VALUES(p.student_id,d,'runningmate','11:00','16:00','기타') ON CONFLICT(student_id,session_date) WHERE session_type='runningmate' DO NOTHING;
 SELECT id INTO sid FROM study_sessions WHERE student_id=p.student_id AND session_type='runningmate' AND session_date=d;
 INSERT INTO study_session_tasks(session_id,plan_item_id,source,content,subject,amount,unit_from,unit_to,proof_kinds,created_by,sort_order) VALUES(sid,i.id,'student',i.title||' '||next_unit||CASE WHEN share>1 THEN '~'||(next_unit+share-1) ELSE '' END||i.unit_label,i.subject,share||i.unit_label,next_unit,next_unit+share-1,CASE WHEN i.proof_kind='lecture' THEN ARRAY['note','capture'] ELSE ARRAY['photo'] END,i.created_by,i.sort_order) ON CONFLICT DO NOTHING;
 next_unit:=next_unit+share; cnt:=cnt+1;
 END LOOP;
END IF;
END LOOP;
RETURN jsonb_build_object('created',cnt,'skipped',skipped);
END $$;
REVOKE ALL ON FUNCTION public.rebuild_runningmate_plan(uuid) FROM public,anon; GRANT EXECUTE ON FUNCTION public.rebuild_runningmate_plan(uuid) TO authenticated,service_role;
CREATE FUNCTION public.save_runningmate_plan_items(p_plan_id uuid,p_items jsonb,p_source text) RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path=public AS $$ DECLARE v jsonb; item_id uuid; ordinal int:=0; kept uuid[]:='{}'; BEGIN
IF jsonb_typeof(p_items)<>'array' OR jsonb_array_length(p_items)>30 OR p_source NOT IN ('student','teacher','all') THEN RAISE EXCEPTION '계획 항목을 확인하세요'; END IF;
FOR v IN SELECT value FROM jsonb_array_elements(p_items) LOOP
IF coalesce(v->>'source','') NOT IN ('student','teacher') OR (p_source<>'all' AND v->>'source'<>p_source) OR length(trim(coalesce(v->>'subject','')))=0 OR length(trim(coalesce(v->>'title',''))) NOT BETWEEN 1 AND 200 OR length(coalesce(v->>'content',''))>2000 OR length(coalesce(v->>'amount',''))>200 OR coalesce(v->>'proof_kind','') NOT IN ('photo','lecture') THEN RAISE EXCEPTION '과목·강의·분량·인증 방식을 확인하세요'; END IF;
IF v->>'source'='student' AND (coalesce((v->>'start_unit')::int,0)<1 OR coalesce((v->>'total_units')::int,0) NOT BETWEEN 1 AND 500) THEN RAISE EXCEPTION '시작 강과 총 강수를 확인하세요'; END IF;
IF v->>'source'='teacher' AND coalesce((v->>'weekday')::int,0) NOT BETWEEN 1 AND 5 THEN RAISE EXCEPTION '월~금 요일을 선택하세요'; END IF;
item_id:=nullif(v->>'id','')::uuid;
IF item_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM runningmate_plan_items WHERE id=item_id AND plan_id=p_plan_id AND source=v->>'source') THEN RAISE EXCEPTION '다른 계획의 항목은 수정할 수 없습니다'; END IF;
item_id:=coalesce(item_id,gen_random_uuid()); kept:=array_append(kept,item_id);
INSERT INTO runningmate_plan_items(id,plan_id,source,subject,title,content,amount,proof_kind,start_unit,total_units,weekday,created_by,sort_order) VALUES(item_id,p_plan_id,v->>'source',trim(v->>'subject'),trim(v->>'title'),coalesce(v->>'content',''),coalesce(v->>'amount',''),v->>'proof_kind',CASE WHEN v->>'source'='student' THEN (v->>'start_unit')::int END,CASE WHEN v->>'source'='student' THEN (v->>'total_units')::int END,CASE WHEN v->>'source'='teacher' THEN (v->>'weekday')::int END,auth.uid(),ordinal) ON CONFLICT(id) DO UPDATE SET subject=excluded.subject,title=excluded.title,content=excluded.content,amount=excluded.amount,proof_kind=excluded.proof_kind,start_unit=excluded.start_unit,total_units=excluded.total_units,weekday=excluded.weekday,sort_order=excluded.sort_order;
ordinal:=ordinal+1;
END LOOP;
-- Preserve any started/submitted work and refuse removing its parent item.
IF EXISTS(SELECT 1 FROM runningmate_plan_items i JOIN study_session_tasks t ON t.plan_item_id=i.id JOIN study_sessions s ON s.id=t.session_id WHERE i.plan_id=p_plan_id AND (p_source='all' OR i.source=p_source) AND NOT(i.id=ANY(kept)) AND (s.actual_start_at IS NOT NULL OR t.status IN ('submitted','passed') OR t.carried_from IS NOT NULL)) THEN RAISE EXCEPTION '이미 시작·제출한 항목은 삭제하지 말고 남은 분량만 수정하세요'; END IF;
DELETE FROM study_session_tasks t USING runningmate_plan_items i WHERE t.plan_item_id=i.id AND i.plan_id=p_plan_id AND (p_source='all' OR i.source=p_source) AND NOT(i.id=ANY(kept));
DELETE FROM runningmate_plan_items WHERE plan_id=p_plan_id AND (p_source='all' OR source=p_source) AND NOT(id=ANY(kept));
END $$;
REVOKE ALL ON FUNCTION public.save_runningmate_plan_items(uuid,jsonb,text) FROM public,anon; GRANT EXECUTE ON FUNCTION public.save_runningmate_plan_items(uuid,jsonb,text) TO authenticated,service_role;
CREATE FUNCTION public.manage_runningmate_plan(p_student_id uuid,p_week date,p_action text,p_items jsonb DEFAULT NULL,p_reason text DEFAULT NULL,p_expected timestamptz DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path=public AS $$ DECLARE p runningmate_week_plans; result jsonb:='{}'; BEGIN
IF NOT public.is_staff() THEN RAISE EXCEPTION '직원만 계획을 관리할 수 있습니다'; END IF;
IF extract(isodow FROM p_week)<>1 OR p_week NOT BETWEEN '2027-01-04'::date AND '2027-02-22'::date OR NOT EXISTS(SELECT 1 FROM runningmate_members WHERE student_id=p_student_id AND active AND start_date<=p_week+4 AND end_date>=p_week) THEN RAISE EXCEPTION '참여 학생과 운영 주를 확인하세요'; END IF;
PERFORM pg_advisory_xact_lock(hashtextextended(p_student_id::text,0));
INSERT INTO runningmate_week_plans(student_id,week_start) VALUES(p_student_id,p_week) ON CONFLICT DO NOTHING;
SELECT * INTO p FROM runningmate_week_plans WHERE student_id=p_student_id AND week_start=p_week FOR UPDATE;
IF p_expected IS NOT NULL AND p.updated_at<>p_expected THEN RAISE EXCEPTION '다른 사람이 계획을 바꿨습니다. 다시 불러오세요'; END IF;
IF p_action='save' THEN
 PERFORM save_runningmate_plan_items(p.id,p_items,'all'); IF p.status='approved' THEN result:=rebuild_runningmate_plan(p.id); END IF;
ELSIF p_action='approve' THEN
 IF p.status NOT IN ('submitted','draft','rejected') THEN RAISE EXCEPTION '이미 승인된 계획입니다'; END IF;
 IF NOT EXISTS(SELECT 1 FROM runningmate_plan_items WHERE plan_id=p.id) THEN RAISE EXCEPTION '계획 항목을 먼저 넣으세요'; END IF;
 UPDATE runningmate_week_plans SET status='approved',approved_at=now(),approved_by=auth.uid(),reject_reason=NULL WHERE id=p.id;
 result:=rebuild_runningmate_plan(p.id);
ELSIF p_action IN ('reject','revoke') THEN
 IF p_action='reject' AND length(trim(coalesce(p_reason,''))) NOT BETWEEN 1 AND 200 THEN RAISE EXCEPTION '반려 사유 한 줄을 입력하세요'; END IF;
 DELETE FROM study_session_tasks t USING study_sessions s WHERE t.session_id=s.id AND s.actual_start_at IS NULL AND s.session_date>=(now() AT TIME ZONE 'Asia/Seoul')::date AND t.plan_item_id IN(SELECT id FROM runningmate_plan_items WHERE plan_id=p.id) AND t.status IN ('todo','redo') AND t.carried_from IS NULL;
 UPDATE runningmate_week_plans SET status=CASE WHEN p_action='reject' THEN 'rejected' ELSE 'draft' END,reject_reason=CASE WHEN p_action='reject' THEN trim(p_reason) END,approved_at=NULL,approved_by=NULL WHERE id=p.id;
ELSE RAISE EXCEPTION '계획 작업을 확인하세요'; END IF;
UPDATE runningmate_week_plans SET updated_at=clock_timestamp() WHERE id=p.id;
RETURN result||jsonb_build_object('plan_id',p.id);
END $$;
REVOKE ALL ON FUNCTION public.manage_runningmate_plan(uuid,date,text,jsonb,text,timestamptz) FROM public,anon; GRANT EXECUTE ON FUNCTION public.manage_runningmate_plan(uuid,date,text,jsonb,text,timestamptz) TO authenticated;
CREATE FUNCTION public.save_runningmate_student_plan(p_student_id uuid,p_week date,p_items jsonb,p_submit boolean,p_expected timestamptz DEFAULT NULL) RETURNS uuid LANGUAGE plpgsql SECURITY INVOKER SET search_path=public AS $$ DECLARE p runningmate_week_plans; BEGIN
IF extract(isodow FROM p_week)<>1 OR p_week NOT BETWEEN '2027-01-04'::date AND '2027-02-22'::date OR NOT EXISTS(SELECT 1 FROM runningmate_members WHERE student_id=p_student_id AND active AND start_date<=p_week+4 AND end_date>=p_week) THEN RAISE EXCEPTION '참여 기간과 계획 주를 확인하세요'; END IF;
IF p_week<>'2027-01-04'::date AND now()>((p_week-3)::text||' 18:00:00 Asia/Seoul')::timestamptz THEN RAISE EXCEPTION '마감 후에는 선생님께 말씀드리세요'; END IF;
IF p_week='2027-01-04'::date AND (now() AT TIME ZONE 'Asia/Seoul')::date>p_week THEN RAISE EXCEPTION '첫 주 계획은 1월 4일까지 제출해 주세요'; END IF;
PERFORM pg_advisory_xact_lock(hashtextextended(p_student_id::text,0));
INSERT INTO runningmate_week_plans(student_id,week_start) VALUES(p_student_id,p_week) ON CONFLICT DO NOTHING;
SELECT * INTO p FROM runningmate_week_plans WHERE student_id=p_student_id AND week_start=p_week FOR UPDATE;
IF p.status IN ('submitted','approved') THEN RAISE EXCEPTION '제출·승인된 계획은 수정할 수 없습니다'; END IF;
IF p_expected IS NOT NULL AND p_expected<>p.updated_at THEN RAISE EXCEPTION '계획이 변경되었습니다. 다시 불러오세요'; END IF;
PERFORM save_runningmate_plan_items(p.id,p_items,'student');
UPDATE runningmate_week_plans SET status=CASE WHEN p_submit THEN 'submitted' ELSE 'draft' END,submitted_at=CASE WHEN p_submit THEN now() END,reject_reason=NULL,updated_at=clock_timestamp() WHERE id=p.id;
RETURN p.id;
END $$;
REVOKE ALL ON FUNCTION public.save_runningmate_student_plan(uuid,date,jsonb,boolean,timestamptz) FROM public,anon,authenticated; GRANT EXECUTE ON FUNCTION public.save_runningmate_student_plan(uuid,date,jsonb,boolean,timestamptz) TO service_role;
CREATE FUNCTION public.manage_runningmate_off_day(p_date date,p_reason text DEFAULT NULL,p_remove boolean DEFAULT false) RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path=public AS $$ DECLARE p record; BEGIN
IF NOT public.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION '원장만 휴무일을 관리할 수 있습니다'; END IF;
IF p_date NOT BETWEEN '2027-01-04'::date AND '2027-02-28'::date OR extract(isodow FROM p_date)>5 THEN RAISE EXCEPTION '운영 기간의 평일을 선택하세요'; END IF;
IF EXISTS(SELECT 1 FROM study_sessions s WHERE s.session_type='runningmate' AND s.session_date=p_date AND (s.actual_start_at IS NOT NULL OR EXISTS(SELECT 1 FROM study_session_tasks t WHERE t.session_id=s.id AND (t.status IN ('submitted','passed') OR t.carried_from IS NOT NULL)))) THEN RAISE EXCEPTION '이미 시작·제출된 날은 휴무일로 바꿀 수 없습니다'; END IF;
IF p_remove THEN DELETE FROM runningmate_off_days WHERE date=p_date; ELSE
IF length(trim(coalesce(p_reason,''))) NOT BETWEEN 1 AND 100 THEN RAISE EXCEPTION '휴무 사유를 입력하세요'; END IF;
INSERT INTO runningmate_off_days VALUES(p_date,trim(p_reason)) ON CONFLICT(date) DO UPDATE SET reason=excluded.reason;
END IF;
FOR p IN SELECT id FROM runningmate_week_plans WHERE status='approved' AND week_start=p_date-extract(isodow FROM p_date)::int+1 ORDER BY student_id LOOP PERFORM rebuild_runningmate_plan(p.id); END LOOP;
IF NOT p_remove THEN DELETE FROM study_sessions WHERE session_type='runningmate' AND session_date=p_date AND actual_start_at IS NULL; END IF;
END $$;
REVOKE ALL ON FUNCTION public.manage_runningmate_off_day(date,text,boolean) FROM public,anon; GRANT EXECUTE ON FUNCTION public.manage_runningmate_off_day(date,text,boolean) TO authenticated;
CREATE FUNCTION public.bulk_runningmate_teacher_plan(p_student_ids uuid[],p_week date,p_items jsonb) RETURNS int LANGUAGE plpgsql SECURITY INVOKER SET search_path=public AS $$ DECLARE st uuid; p runningmate_week_plans; merged jsonb; BEGIN
IF NOT public.is_staff() OR coalesce(cardinality(p_student_ids),0) NOT BETWEEN 1 AND 100 THEN RAISE EXCEPTION '직원과 대상 학생을 확인하세요'; END IF;
FOREACH st IN ARRAY p_student_ids LOOP
SELECT * INTO p FROM runningmate_week_plans WHERE student_id=st AND week_start=p_week;
SELECT coalesce(jsonb_agg(to_jsonb(i)),'[]') INTO merged FROM runningmate_plan_items i WHERE plan_id=p.id;
PERFORM manage_runningmate_plan(st,p_week,'save',merged||p_items,NULL,p.updated_at);
END LOOP; RETURN cardinality(p_student_ids);
END $$;
REVOKE ALL ON FUNCTION public.bulk_runningmate_teacher_plan(uuid[],date,jsonb) FROM public,anon; GRANT EXECUTE ON FUNCTION public.bulk_runningmate_teacher_plan(uuid[],date,jsonb) TO authenticated;
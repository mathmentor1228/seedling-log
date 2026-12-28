-- Run through the managed SQL tool; intentionally rolls back all generated rows.
DO $$
DECLARE st uuid; sid uuid; tid uuid; ns uuid; n integer; rejected boolean;
BEGIN
  BEGIN
    INSERT INTO public.students(name,enrollment_status) VALUES('러닝메이트 되돌림 시험','재학') RETURNING id INTO st;
    INSERT INTO public.runningmate_members(student_id,start_date,end_date) VALUES(st,(now() AT TIME ZONE 'Asia/Seoul')::date-1,(now() AT TIME ZONE 'Asia/Seoul')::date+3);
    sid:=public.prepare_runningmate_day(st,(now() AT TIME ZONE 'Asia/Seoul')::date);
    INSERT INTO public.study_session_tasks(session_id,content,subject,proof_required) VALUES(sid,'풀이 10문제','수학',true) RETURNING id INTO tid;
    UPDATE public.study_sessions SET status='in_progress',actual_start_at=now() WHERE id=sid;
    rejected:=false;
    BEGIN PERFORM public.submit_runningmate_task(st,tid,'{}'); EXCEPTION WHEN OTHERS THEN rejected:=true; END;
    IF NOT rejected THEN RAISE EXCEPTION 'no-photo accepted'; END IF;
    rejected:=false;
    BEGIN UPDATE public.study_sessions SET status='completed',actual_end_at=now() WHERE id=sid; EXCEPTION WHEN OTHERS THEN rejected:=true; END;
    IF NOT rejected THEN RAISE EXCEPTION 'missing stopwatch accepted'; END IF;
    rejected:=false;
    BEGIN UPDATE public.study_session_tasks SET status='passed' WHERE id=tid; EXCEPTION WHEN OTHERS THEN rejected:=true; END;
    IF NOT rejected THEN RAISE EXCEPTION 'no-photo pass'; END IF;
    PERFORM public.submit_runningmate_task(st,tid,ARRAY[st::text||'/'||tid::text||'/test.jpg']);
    IF NOT EXISTS(SELECT 1 FROM public.study_session_tasks WHERE id=tid AND status='submitted' AND NOT is_completed) THEN RAISE EXCEPTION 'submitted mistaken for pass'; END IF;
    UPDATE public.study_session_tasks SET status='passed' WHERE id=tid;
    INSERT INTO public.study_session_tasks(session_id,content,subject,proof_required) VALUES(sid,'이어할 과제','국어',false);
    INSERT INTO public.study_session_tasks(session_id,content,carry_over) VALUES(sid,'이어하지 않음',false);
    UPDATE public.study_sessions SET status='completed',actual_end_at=now(),net_study_minutes=299 WHERE id=sid;
    ns:=public.prepare_runningmate_day(st,(now() AT TIME ZONE 'Asia/Seoul')::date+1);
    PERFORM public.prepare_runningmate_day(st,(now() AT TIME ZONE 'Asia/Seoul')::date+1);
    SELECT count(*) INTO n FROM public.study_session_tasks WHERE session_id=ns;
    IF n<>1 THEN RAISE EXCEPTION 'carry count %',n; END IF;
    RAISE EXCEPTION 'ROLLBACK_RUNNINGMATE_PASS';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM<>'ROLLBACK_RUNNINGMATE_PASS' THEN RAISE; END IF;
    RAISE NOTICE 'PASS; all test records rolled back';
  END;
END $$;

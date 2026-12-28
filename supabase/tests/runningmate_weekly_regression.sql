-- Rollback-only regression: never leave the temporary student or any planner rows.
DO $$
DECLARE st uuid; pid uuid; tid uuid; sid uuid; original uuid; got int[]; rejected boolean; idx int; reserv boolean; ids uuid[]:='{}';
BEGIN
BEGIN
INSERT INTO students(name,enrollment_status) VALUES('주간플래너 되돌림 시험','재학') RETURNING id INTO st;
INSERT INTO runningmate_members(student_id,start_date,end_date) VALUES(st,'2027-01-04','2027-02-28');
INSERT INTO runningmate_week_plans(student_id,week_start,status) VALUES(st,'2027-01-04','approved') RETURNING id INTO pid;
INSERT INTO runningmate_plan_items(plan_id,source,subject,title,start_unit,total_units,proof_kind) VALUES(pid,'student','수학','강의',1,7,'lecture');
PERFORM rebuild_runningmate_plan(pid);
SELECT array_agg(t.unit_to-t.unit_from+1 ORDER BY s.session_date) INTO got FROM study_session_tasks t JOIN study_sessions s ON s.id=t.session_id WHERE s.student_id=st;
IF got<>ARRAY[2,2,1,1,1] THEN RAISE EXCEPTION 'normal week split failed %',got; END IF;
INSERT INTO runningmate_week_plans(student_id,week_start,status) VALUES(st,'2027-02-01','approved') RETURNING id INTO pid;
INSERT INTO runningmate_plan_items(plan_id,source,subject,title,start_unit,total_units,proof_kind) VALUES(pid,'student','영어','설 강의',1,7,'lecture');
PERFORM rebuild_runningmate_plan(pid);
SELECT array_agg(t.unit_to-t.unit_from+1 ORDER BY s.session_date) INTO got FROM study_session_tasks t JOIN study_sessions s ON s.id=t.session_id WHERE s.student_id=st AND s.session_date BETWEEN '2027-02-01' AND '2027-02-05';
IF got<>ARRAY[2,2,2,1] THEN RAISE EXCEPTION 'holiday split failed %',got; END IF;
SELECT id INTO sid FROM study_sessions WHERE student_id=st AND session_date='2027-01-04';
SELECT id INTO original FROM study_session_tasks WHERE session_id=sid;
UPDATE study_sessions SET actual_start_at='2027-01-04 11:00+09',status='in_progress' WHERE id=sid;
SELECT plan_item_id INTO tid FROM study_session_tasks WHERE id=original;
UPDATE runningmate_plan_items SET total_units=10 WHERE id=tid;
SELECT plan_id INTO pid FROM runningmate_plan_items WHERE id=tid; PERFORM rebuild_runningmate_plan(pid);
IF NOT EXISTS(SELECT 1 FROM study_session_tasks WHERE id=original AND unit_from=1 AND unit_to=2) THEN RAISE EXCEPTION 'started task changed'; END IF;
rejected:=false; BEGIN UPDATE study_session_tasks SET status='submitted' WHERE id=original; EXCEPTION WHEN OTHERS THEN rejected:=true; END; IF NOT rejected THEN RAISE EXCEPTION 'missing dual proofs accepted'; END IF;
INSERT INTO study_task_photos(task_id,storage_path,kind) VALUES(original,st::text||'/note','note');
rejected:=false; BEGIN UPDATE study_session_tasks SET status='passed' WHERE id=original; EXCEPTION WHEN OTHERS THEN rejected:=true; END; IF NOT rejected THEN RAISE EXCEPTION 'note-only pass accepted'; END IF;
INSERT INTO study_task_photos(task_id,storage_path,kind) VALUES(original,st::text||'/capture','capture');
UPDATE study_session_tasks SET status='submitted' WHERE id=original;
rejected:=false; BEGIN UPDATE study_sessions SET status='completed',actual_end_at='2027-01-04 16:00+09',net_study_minutes=299 WHERE id=sid; EXCEPTION WHEN OTHERS THEN rejected:=true; END; IF NOT rejected THEN RAISE EXCEPTION 'unfinished leave accepted'; END IF;
UPDATE study_sessions SET status='completed',actual_end_at='2027-01-04 16:00+09',net_study_minutes=299,teacher_confirmed_at=now() WHERE id=sid;
PERFORM prepare_runningmate_day(st,'2027-01-11'); PERFORM prepare_runningmate_day(st,'2027-01-11');
IF (SELECT count(*) FROM study_session_tasks WHERE carried_from=original)<>1 THEN RAISE EXCEPTION 'carry across week not once'; END IF;
IF prepare_runningmate_day(st,'2027-02-05') IS NOT NULL OR prepare_runningmate_day(st,'2027-01-09') IS NOT NULL THEN RAISE EXCEPTION 'off day session created'; END IF;
-- Three simultaneous eligible questions never exceed two; re-submit keeps used slot.
FOR idx IN 1..3 LOOP INSERT INTO study_session_tasks(session_id,content,status,proof_required,proof_kinds) VALUES(sid,'질문시험','submitted',false,'{photo}') RETURNING id INTO tid; ids:=array_append(ids,tid); reserv:=reserve_runningmate_check(st,tid); IF reserv IS DISTINCT FROM (idx<=2) THEN RAISE EXCEPTION 'question cap failed %',idx; END IF; END LOOP;
UPDATE study_session_tasks SET check_question='한 줄 설명' WHERE id=ids[1]; DELETE FROM runningmate_task_checks WHERE task_id=ids[1]; IF NOT reserve_runningmate_check(st,ids[1]) THEN RAISE EXCEPTION 'existing question lost on resubmit'; END IF;
RAISE EXCEPTION USING ERRCODE='P9999',MESSAGE='rollback-regression-success';
EXCEPTION WHEN SQLSTATE 'P9999' THEN RAISE NOTICE 'PASS splits, holiday exclusion, started preservation, dual proof, checkout, carry-over, question cap; all temporary rows rolled back';
END;
END $$;

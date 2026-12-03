CREATE OR REPLACE FUNCTION public.apply_office_task_student_sync(_task_id uuid)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  t RECORD;
  s RECORD;
  target TEXT;
  today_kst DATE := (now() AT TIME ZONE 'Asia/Seoul')::date;
  apply_date DATE;
  note TEXT;
  new_day INT;
BEGIN
  SELECT * INTO t FROM public.admin_office_tasks WHERE id = _task_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN 'missing';
  END IF;

  target := public.office_task_target_status(t.category);

  -- 학생 연결이 없거나 상태 변경 분류가 아니면 동기화 대상이 아니다
  IF target IS NULL OR t.student_id IS NULL THEN
    IF t.student_sync_status IS NOT NULL THEN
      UPDATE public.admin_office_tasks
      SET student_sync_status = NULL, student_sync_note = NULL
      WHERE id = t.id;
    END IF;
    RETURN 'not_applicable';
  END IF;

  -- 이미 반영된 업무는 다시 건드리지 않는다 (재원상태를 사람이 이후에 바꿨을 수 있음)
  IF t.student_sync_status = 'applied' THEN
    RETURN 'applied';
  END IF;

  apply_date := COALESCE(t.effective_date, today_kst);

  IF apply_date > today_kst THEN
    UPDATE public.admin_office_tasks
    SET student_sync_status = 'scheduled',
        student_sync_note = format('%s에 재원상태를 ''%s''(으)로 변경 예정', to_char(apply_date, 'YYYY-MM-DD'), target)
    WHERE id = t.id;
    RETURN 'scheduled';
  END IF;

  SELECT id, name, enrollment_status, payment_due_day INTO s
  FROM public.students WHERE id = t.student_id FOR UPDATE;
  IF NOT FOUND THEN
    UPDATE public.admin_office_tasks
    SET student_sync_status = 'skipped', student_sync_note = '연결된 학생 기록을 찾을 수 없음', student_synced_at = now()
    WHERE id = t.id;
    RETURN 'skipped';
  END IF;

  IF s.enrollment_status = target THEN
    UPDATE public.admin_office_tasks
    SET student_sync_status = 'no_change',
        student_sync_note = format('%s 학생은 이미 ''%s'' 상태', s.name, target),
        student_synced_at = now()
    WHERE id = t.id;
    RETURN 'no_change';
  END IF;

  IF target = '퇴원' THEN
    -- 정오 KST로 저장해 UTC 날짜 잘림(월말 경계)에도 같은 날로 집계되게 한다
    UPDATE public.students
    SET enrollment_status = '퇴원',
        withdrawn_at = ((apply_date + time '12:00') AT TIME ZONE 'Asia/Seoul'),
        updated_at = now()
    WHERE id = s.id;
  ELSIF target = '재등원' THEN
    -- 재등원: 결제일은 재등원일 기준으로 다시 잡고 이력을 남긴다
    new_day := EXTRACT(DAY FROM apply_date)::int;
    UPDATE public.students
    SET enrollment_status = target,
        payment_due_day = new_day,
        updated_at = now()
    WHERE id = s.id;

    IF s.payment_due_day IS DISTINCT FROM new_day THEN
      INSERT INTO public.student_payment_day_changes (student_id, old_day, new_day, reason, changed_by)
      VALUES (s.id, s.payment_due_day, new_day,
              format('재등원(%s) 기준 결제일 변경', to_char(apply_date, 'YYYY-MM-DD')), t.created_by);

      -- 재등원한 달 이후의 아직 안 낸 청구만 납부기한을 맞춘다
      UPDATE public.billing_schedules b
      SET due_date = (to_date(b.billing_month || '-01', 'YYYY-MM-DD')
                      + (LEAST(new_day, EXTRACT(DAY FROM (to_date(b.billing_month || '-01', 'YYYY-MM-DD') + interval '1 month - 1 day'))::int) - 1))
      WHERE b.student_id = s.id
        AND b.status = 'pending'
        AND b.billing_month >= to_char(apply_date, 'YYYY-MM');
    END IF;
  ELSE
    UPDATE public.students
    SET enrollment_status = target,
        updated_at = now()
    WHERE id = s.id;
  END IF;

  note := format('%s 재원상태 %s → %s (적용일 %s)',
                 s.name, COALESCE(s.enrollment_status, '재학'), target, to_char(apply_date, 'YYYY-MM-DD'));
  IF target = '재등원' AND s.payment_due_day IS DISTINCT FROM new_day THEN
    note := note || format(' · 결제일 %s → %s일', COALESCE(s.payment_due_day::text || '일', '미설정'), new_day);
  END IF;

  UPDATE public.admin_office_tasks
  SET student_sync_status = 'applied', student_sync_note = note, student_synced_at = now()
  WHERE id = t.id;

  INSERT INTO public.admin_office_task_comments (task_id, body, author_id, author_name)
  VALUES (t.id, '🔄 학생 기록 자동 반영: ' || note, t.created_by, '시스템');

  RETURN 'applied';
END;
$function$;
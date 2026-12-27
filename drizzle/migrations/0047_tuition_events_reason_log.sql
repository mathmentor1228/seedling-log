CREATE TABLE public.tuition_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  student_id uuid NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  billing_month text CONSTRAINT tuition_events_month_format CHECK (billing_month ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  event_type text NOT NULL CONSTRAINT tuition_events_type CHECK (event_type IN
    ('수납처리','청구액변경','환불재결제','분할결제','결제취소','수강취소정산','청구월정정','입금자명별칭','기타')),
  reason text NOT NULL CONSTRAINT tuition_events_reason_present CHECK (btrim(reason) <> ''),
  amount_before numeric,
  amount_after numeric,
  payment_record_id uuid REFERENCES public.payment_records(id) ON DELETE SET NULL,
  billing_schedule_id uuid REFERENCES public.billing_schedules(id) ON DELETE SET NULL,
  created_by uuid,
  created_by_name text NOT NULL DEFAULT '황은지(수집기)'
);
CREATE INDEX tuition_events_student_idx ON public.tuition_events (student_id, created_at DESC);
CREATE INDEX tuition_events_month_idx ON public.tuition_events (billing_month);
CREATE INDEX tuition_events_payment_idx ON public.tuition_events (payment_record_id);
CREATE INDEX tuition_events_bill_idx ON public.tuition_events (billing_schedule_id);

-- Append-only: corrections are new rows, so nobody (collector included) gets UPDATE or DELETE.
REVOKE ALL ON public.tuition_events FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT ON public.tuition_events TO authenticated, service_role;
ALTER TABLE public.tuition_events ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Staff read tuition events" ON public.tuition_events FOR SELECT TO authenticated
  USING ((SELECT public.is_staff()));
CREATE POLICY "Staff add tuition events" ON public.tuition_events FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.is_staff()) AND created_by = (SELECT auth.uid()));

-- Signed-in staff cannot choose the author or date; the service role may set both.
CREATE FUNCTION public.stamp_tuition_event() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF auth.uid() IS NOT NULL THEN
    NEW.created_by := auth.uid();
    NEW.created_at := now();
    NEW.created_by_name := COALESCE((SELECT NULLIF(btrim(full_name), '') FROM public.profiles WHERE id = auth.uid()), '직원');
  END IF;
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.stamp_tuition_event() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER stamp_tuition_event BEFORE INSERT ON public.tuition_events
  FOR EACH ROW EXECUTE FUNCTION public.stamp_tuition_event();

CREATE FUNCTION public.tuition_reason(p_reason text) RETURNS text
LANGUAGE plpgsql IMMUTABLE SET search_path TO 'public' AS $$
DECLARE _r text := btrim(regexp_replace(COALESCE(p_reason, ''), '\s+', ' ', 'g'));
BEGIN
  IF _r = '' THEN RAISE EXCEPTION '사유를 입력해 주세요' USING ERRCODE = '22023'; END IF;
  RETURN _r;
END;
$$;

-- All functions below run with the caller's own rights, so existing table permissions keep deciding who can write.
CREATE FUNCTION public.log_tuition_receipt(p_payment_id uuid, p_reason text, p_append_memo boolean)
RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path TO 'public' AS $$
DECLARE
  _p public.payment_records;
  _r text := public.tuition_reason(p_reason);
  _month text;
  _task uuid;
BEGIN
  SELECT * INTO _p FROM public.payment_records WHERE id = p_payment_id;
  IF NOT FOUND THEN RAISE EXCEPTION '납부 기록을 찾을 수 없습니다'; END IF;
  _month := COALESCE(_p.billing_month, (SELECT billing_month FROM public.billing_schedules WHERE id = _p.billing_schedule_id));

  INSERT INTO public.tuition_events (student_id, billing_month, event_type, reason, payment_record_id, billing_schedule_id)
  VALUES (_p.student_id, _month, '수납처리',
    format('%s (%s %s원)', _r, _p.payment_method, to_char(_p.amount, 'FM999,999,999,990')), _p.id, _p.billing_schedule_id);

  IF p_append_memo THEN
    UPDATE public.payment_records SET memo = COALESCE(NULLIF(memo, '') || ', ', '') || '사유: ' || _r WHERE id = _p.id;
    IF NOT FOUND THEN RAISE EXCEPTION '장부 메모를 저장할 권한이 없습니다' USING ERRCODE = '42501'; END IF;
  END IF;

  -- The card linked to this payment, else the open card of the same student and month that no other payment owns.
  SELECT t.id INTO _task FROM public.admin_office_tasks t
  WHERE t.category = '원비 수납' AND (
    t.source_id = _p.id
    OR (t.student_id = _p.student_id AND t.status <> '완료' AND t.description LIKE '%청구월 ' || _month || '%'
        AND NOT EXISTS (SELECT 1 FROM public.payment_records o WHERE o.id = t.source_id AND o.id <> _p.id)))
  ORDER BY (t.source_id IS NOT DISTINCT FROM _p.id) DESC,
    (t.title LIKE '% ' || to_char(_p.amount / 10000, 'FM999990') || '만%' OR t.title LIKE '% ' || to_char(_p.amount, 'FM999,999,999,990') || '원%') DESC,
    t.created_at DESC
  LIMIT 1;
  IF _task IS NOT NULL THEN
    UPDATE public.admin_office_tasks SET description = concat_ws(E'\n', NULLIF(description, ''), '사유: ' || _r), updated_at = now() WHERE id = _task;
  END IF;
END;
$$;

CREATE FUNCTION public.record_tuition_payment(p_student_id uuid, p_billing_month text, p_amount numeric, p_paid_date date, p_payment_method text, p_memo text, p_reason text)
RETURNS uuid LANGUAGE plpgsql SECURITY INVOKER SET search_path TO 'public' AS $$
DECLARE
  _r text := public.tuition_reason(p_reason);
  _bill uuid;
  _id uuid;
BEGIN
  IF COALESCE(p_amount, 0) <= 0 THEN RAISE EXCEPTION '금액을 입력해 주세요' USING ERRCODE = '22023'; END IF;
  SELECT id INTO _bill FROM public.billing_schedules
    WHERE student_id = p_student_id AND billing_month = p_billing_month AND status <> 'cancelled' ORDER BY id LIMIT 1;
  INSERT INTO public.payment_records (student_id, billing_month, billing_schedule_id, amount, paid_date, payment_method, memo, recorded_by, source, matched_by)
  VALUES (p_student_id, p_billing_month, _bill, p_amount, p_paid_date, p_payment_method,
    COALESCE(NULLIF(btrim(p_memo), '') || ', ', '') || '사유: ' || _r, auth.uid(), '수기', 'manual')
  RETURNING id INTO _id;
  PERFORM public.log_tuition_receipt(_id, _r, false);
  RETURN _id;
END;
$$;

CREATE FUNCTION public.assign_tuition_payment(p_payment_id uuid, p_student_id uuid, p_billing_month text, p_review_note text, p_reason text)
RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path TO 'public' AS $$
BEGIN
  PERFORM public.tuition_reason(p_reason);
  UPDATE public.payment_records SET student_id = p_student_id, billing_month = p_billing_month, billing_schedule_id = NULL,
    matched_by = 'manual', needs_review = false,
    review_note = COALESCE(NULLIF(concat_ws(' ', review_note, NULLIF(btrim(p_review_note), '')), ''), review_note)
  WHERE id = p_payment_id AND needs_review AND canceled_at IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION '이미 처리됐거나 처리할 권한이 없는 납부입니다'; END IF;
  PERFORM public.log_tuition_receipt(p_payment_id, p_reason, true);
END;
$$;

CREATE FUNCTION public.cancel_tuition_payment(p_payment_id uuid, p_note text)
RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path TO 'public' AS $$
DECLARE _p public.payment_records;
BEGIN
  UPDATE public.payment_records SET canceled_at = now(), review_note = COALESCE(NULLIF(btrim(p_note), ''), review_note)
  WHERE id = p_payment_id AND canceled_at IS NULL RETURNING * INTO _p;
  IF NOT FOUND THEN RAISE EXCEPTION '이미 취소되었거나 취소할 수 없는 납부입니다'; END IF;
  INSERT INTO public.tuition_events (student_id, billing_month, event_type, reason, payment_record_id, billing_schedule_id)
  VALUES (_p.student_id, COALESCE(_p.billing_month, (SELECT billing_month FROM public.billing_schedules WHERE id = _p.billing_schedule_id)), '결제취소',
    format('%s (%s 결제 %s원)', COALESCE(NULLIF(btrim(p_note), ''), '납부 취소'), _p.paid_date, to_char(_p.amount, 'FM999,999,999,990')),
    _p.id, _p.billing_schedule_id);
END;
$$;

-- One path for editing a bill. Returns false when the bill no longer matches p_expected (someone else changed it).
CREATE FUNCTION public.change_tuition_bill(p_bill_id uuid, p_changes jsonb, p_expected jsonb, p_reason text)
RETURNS boolean LANGUAGE plpgsql SECURITY INVOKER SET search_path TO 'public' AS $$
DECLARE
  _b public.billing_schedules;
  _n public.billing_schedules;
  _pay uuid;
BEGIN
  IF EXISTS (SELECT 1 FROM jsonb_object_keys(p_changes) k WHERE k NOT IN
    ('base_amount','discount_amount','extra_amount','extra_memo','final_amount','late_fee','memo','status')) THEN
    RAISE EXCEPTION '바꿀 수 없는 청구 항목입니다' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO _b FROM public.billing_schedules WHERE id = p_bill_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION '청구를 찾을 수 없거나 수정할 권한이 없습니다' USING ERRCODE = '42501'; END IF;
  IF EXISTS (SELECT 1 FROM jsonb_each(COALESCE(p_expected, '{}'::jsonb)) e WHERE to_jsonb(_b) -> e.key IS DISTINCT FROM e.value) THEN
    RETURN false;
  END IF;
  _n := jsonb_populate_record(_b, p_changes);
  IF _n.final_amount < 0 THEN RAISE EXCEPTION '청구액은 0원 이상이어야 합니다' USING ERRCODE = '22023'; END IF;

  UPDATE public.billing_schedules SET base_amount = _n.base_amount, discount_amount = _n.discount_amount, extra_amount = _n.extra_amount,
    extra_memo = _n.extra_memo, final_amount = _n.final_amount, late_fee = _n.late_fee, memo = _n.memo, status = _n.status, updated_at = now()
  WHERE id = _b.id;
  IF NOT FOUND THEN RAISE EXCEPTION '청구를 수정할 권한이 없습니다' USING ERRCODE = '42501'; END IF;

  IF _n.final_amount <> _b.final_amount THEN
    INSERT INTO public.tuition_events (student_id, billing_month, event_type, reason, amount_before, amount_after, billing_schedule_id)
    VALUES (_b.student_id, _b.billing_month, '청구액변경', public.tuition_reason(p_reason), _b.final_amount, _n.final_amount, _b.id);
  END IF;
  IF _n.status = 'paid' AND _b.status <> 'paid' THEN
    SELECT id INTO _pay FROM public.payment_records
      WHERE student_id = _b.student_id AND canceled_at IS NULL AND (billing_schedule_id = _b.id OR (billing_schedule_id IS NULL AND billing_month = _b.billing_month))
      ORDER BY paid_date DESC, created_at DESC LIMIT 1;
    IF _pay IS NOT NULL THEN
      PERFORM public.log_tuition_receipt(_pay, p_reason, true);
    ELSE
      INSERT INTO public.tuition_events (student_id, billing_month, event_type, reason, billing_schedule_id)
      VALUES (_b.student_id, _b.billing_month, '수납처리', public.tuition_reason(p_reason) || ' (납부 기록 없이 청구 상태만 변경)', _b.id);
    END IF;
  END IF;
  RETURN true;
END;
$$;

-- Wrappers: which bills may change stays decided by the existing functions.
CREATE FUNCTION public.apply_fee_change_with_reason(p_student_id uuid, p_from_month text, p_new_total numeric, p_reason text)
RETURNS integer LANGUAGE plpgsql SECURITY INVOKER SET search_path TO 'public' AS $$
DECLARE
  _r text := public.tuition_reason(p_reason);
  _before jsonb;
  _n integer;
BEGIN
  PERFORM 1 FROM public.billing_schedules WHERE student_id = p_student_id AND status IN ('pending', 'overdue') FOR UPDATE;
  SELECT COALESCE(jsonb_object_agg(id, final_amount), '{}'::jsonb) INTO _before
    FROM public.billing_schedules WHERE student_id = p_student_id AND status IN ('pending', 'overdue');
  _n := public.apply_fee_change(p_student_id, p_from_month, p_new_total);
  INSERT INTO public.tuition_events (student_id, billing_month, event_type, reason, amount_before, amount_after, billing_schedule_id)
  SELECT b.student_id, b.billing_month, '청구액변경', _r, (_before ->> b.id::text)::numeric, b.final_amount, b.id
  FROM public.billing_schedules b
  WHERE b.student_id = p_student_id AND _before ? b.id::text AND b.final_amount <> (_before ->> b.id::text)::numeric;
  RETURN _n;
END;
$$;

CREATE FUNCTION public.accept_payment_amount_with_reason(p_payment_id uuid, p_reason text)
RETURNS uuid LANGUAGE plpgsql SECURITY INVOKER SET search_path TO 'public' AS $$
DECLARE
  _r text := public.tuition_reason(p_reason);
  _before jsonb;
  _bill uuid;
BEGIN
  PERFORM 1 FROM public.payment_records WHERE id = p_payment_id FOR UPDATE;
  SELECT COALESCE(jsonb_object_agg(b.id, b.final_amount), '{}'::jsonb) INTO _before
    FROM public.billing_schedules b JOIN public.payment_records p ON p.student_id = b.student_id AND p.billing_month = b.billing_month
    WHERE p.id = p_payment_id;
  _bill := public.accept_payment_amount(p_payment_id);
  INSERT INTO public.tuition_events (student_id, billing_month, event_type, reason, amount_before, amount_after, payment_record_id, billing_schedule_id)
  SELECT b.student_id, b.billing_month, '청구액변경', _r, (_before ->> b.id::text)::numeric, b.final_amount, p_payment_id, b.id
  FROM public.billing_schedules b WHERE b.id = _bill AND b.final_amount <> (_before ->> b.id::text)::numeric;
  PERFORM public.log_tuition_receipt(p_payment_id, _r, true);
  RETURN _bill;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.log_tuition_receipt(uuid, text, boolean), public.record_tuition_payment(uuid, text, numeric, date, text, text, text),
  public.assign_tuition_payment(uuid, uuid, text, text, text), public.cancel_tuition_payment(uuid, text), public.change_tuition_bill(uuid, jsonb, jsonb, text),
  public.apply_fee_change_with_reason(uuid, text, numeric, text), public.accept_payment_amount_with_reason(uuid, text), public.tuition_reason(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.log_tuition_receipt(uuid, text, boolean), public.record_tuition_payment(uuid, text, numeric, date, text, text, text),
  public.assign_tuition_payment(uuid, uuid, text, text, text), public.cancel_tuition_payment(uuid, text), public.change_tuition_bill(uuid, jsonb, jsonb, text),
  public.apply_fee_change_with_reason(uuid, text, numeric, text), public.accept_payment_amount_with_reason(uuid, text), public.tuition_reason(text) TO authenticated;
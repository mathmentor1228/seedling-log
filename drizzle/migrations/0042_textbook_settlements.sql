CREATE TABLE public.textbook_settlements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  teacher_name text NOT NULL,
  scope text NOT NULL DEFAULT 'inhouse' CHECK (scope IN ('inhouse','requested')),
  cutoff_date date NOT NULL,
  settlement_date date NOT NULL,
  total_amount integer NOT NULL DEFAULT 0,
  item_count integer NOT NULL DEFAULT 0,
  note text,
  created_by uuid,
  created_by_name text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX textbook_settlements_teacher_idx ON public.textbook_settlements (teacher_name, settlement_date DESC);
GRANT SELECT, DELETE ON public.textbook_settlements TO authenticated;
GRANT ALL ON public.textbook_settlements TO service_role;
ALTER TABLE public.textbook_settlements ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admin reads textbook settlements" ON public.textbook_settlements
  FOR SELECT TO authenticated USING ((select public.has_role((select auth.uid()), 'admin'::public.app_role)));
CREATE POLICY "Admin deletes textbook settlements" ON public.textbook_settlements
  FOR DELETE TO authenticated USING ((select public.has_role((select auth.uid()), 'admin'::public.app_role)));

CREATE TABLE public.textbook_settlement_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  settlement_id uuid NOT NULL REFERENCES public.textbook_settlements(id) ON DELETE CASCADE,
  distribution_id uuid UNIQUE REFERENCES public.textbook_distributions(id) ON DELETE SET NULL,
  student_id uuid,
  student_name text NOT NULL,
  textbook_name text NOT NULL,
  quantity integer NOT NULL DEFAULT 1,
  amount integer NOT NULL DEFAULT 0,
  paid_at timestamptz,
  depositor_name text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX textbook_settlement_items_settlement_idx ON public.textbook_settlement_items (settlement_id);
GRANT SELECT ON public.textbook_settlement_items TO authenticated;
GRANT ALL ON public.textbook_settlement_items TO service_role;
ALTER TABLE public.textbook_settlement_items ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admin reads textbook settlement items" ON public.textbook_settlement_items
  FOR SELECT TO authenticated USING ((select public.has_role((select auth.uid()), 'admin'::public.app_role)));

CREATE OR REPLACE FUNCTION public.create_textbook_settlement(
  p_teacher_name text, p_scope text, p_cutoff_date date, p_settlement_date date, p_note text, p_distribution_ids uuid[]
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_ids uuid[];
  v_ok integer;
  v_id uuid;
  v_name text;
BEGIN
  IF v_uid IS NULL OR NOT public.has_role(v_uid, 'admin'::public.app_role) THEN
    RAISE EXCEPTION '원장만 정산을 기록할 수 있습니다' USING ERRCODE = '42501';
  END IF;
  IF coalesce(btrim(p_teacher_name), '') = '' OR p_scope NOT IN ('inhouse','requested')
     OR p_cutoff_date IS NULL OR p_settlement_date IS NULL THEN
    RAISE EXCEPTION '정산 정보가 올바르지 않습니다' USING ERRCODE = '22023';
  END IF;
  SELECT array_agg(DISTINCT x) INTO v_ids FROM unnest(p_distribution_ids) x WHERE x IS NOT NULL;
  IF v_ids IS NULL THEN
    RAISE EXCEPTION '정산할 입금 내역이 없습니다' USING ERRCODE = '22023';
  END IF;

  PERFORM 1 FROM public.textbook_distributions d WHERE d.id = ANY(v_ids) FOR UPDATE;

  SELECT count(*) INTO v_ok
  FROM public.textbook_distributions d
  JOIN public.textbook_orders o ON o.id = d.order_id
  WHERE d.id = ANY(v_ids)
    AND d.payment_status = '수납완료'
    AND d.paid_at IS NOT NULL
    AND (d.paid_at AT TIME ZONE 'Asia/Seoul')::date <= p_cutoff_date
    AND NOT EXISTS (SELECT 1 FROM public.textbook_settlement_items i WHERE i.distribution_id = d.id)
    AND CASE p_scope
          WHEN 'inhouse' THEN o.is_inhouse AND coalesce(nullif(btrim(o.inhouse_author), ''), o.requested_by_name) = btrim(p_teacher_name)
          ELSE o.requested_by_name = btrim(p_teacher_name)
        END;
  IF v_ok <> array_length(v_ids, 1) THEN
    RAISE EXCEPTION '정산할 수 없는 내역이 포함되어 있습니다 (미입금, 마감일 이후 입금, 이미 정산됨, 다른 선생님 교재)' USING ERRCODE = '22023';
  END IF;

  SELECT full_name INTO v_name FROM public.profiles WHERE id = v_uid;

  INSERT INTO public.textbook_settlements (teacher_name, scope, cutoff_date, settlement_date, note, created_by, created_by_name)
  VALUES (btrim(p_teacher_name), p_scope, p_cutoff_date, p_settlement_date, nullif(btrim(coalesce(p_note, '')), ''), v_uid, v_name)
  RETURNING id INTO v_id;

  INSERT INTO public.textbook_settlement_items (settlement_id, distribution_id, student_id, student_name, textbook_name, quantity, amount, paid_at, depositor_name)
  SELECT v_id, d.id, d.student_id, d.student_name, o.textbook_name, d.quantity, d.total_amount, d.paid_at, d.depositor_name
  FROM public.textbook_distributions d JOIN public.textbook_orders o ON o.id = d.order_id
  WHERE d.id = ANY(v_ids);

  UPDATE public.textbook_settlements s
  SET item_count = t.c, total_amount = t.s
  FROM (SELECT count(*)::int c, coalesce(sum(amount), 0)::int s FROM public.textbook_settlement_items WHERE settlement_id = v_id) t
  WHERE s.id = v_id;

  RETURN v_id;
END $$;
REVOKE EXECUTE ON FUNCTION public.create_textbook_settlement(text, text, date, date, text, uuid[]) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.create_textbook_settlement(text, text, date, date, text, uuid[]) TO authenticated, service_role;

-- 자체 검증: 기록 → 합계 확인 → 중복·권한 거절 확인 → 기록 삭제. 실패하면 전체가 적용되지 않는다.
DO $$
DECLARE
  v_admin uuid; v_teacher uuid; v_ids uuid[]; v_sum int; v_id uuid; v_row record; v_failed boolean;
BEGIN
  SELECT user_id INTO v_admin FROM public.user_roles WHERE role = 'admin' LIMIT 1;
  SELECT r.user_id INTO v_teacher FROM public.user_roles r WHERE r.role = 'teacher'
    AND NOT EXISTS (SELECT 1 FROM public.user_roles a WHERE a.user_id = r.user_id AND a.role = 'admin') LIMIT 1;
  SELECT array_agg(d.id), sum(d.total_amount)::int INTO v_ids, v_sum
  FROM public.textbook_distributions d JOIN public.textbook_orders o ON o.id = d.order_id
  WHERE d.payment_status = '수납완료' AND d.paid_at IS NOT NULL AND o.is_inhouse
    AND coalesce(nullif(btrim(o.inhouse_author), ''), o.requested_by_name) = '이재진';
  IF v_admin IS NULL OR v_ids IS NULL THEN RETURN; END IF;

  IF v_teacher IS NOT NULL THEN
    PERFORM set_config('request.jwt.claims', json_build_object('sub', v_teacher, 'role', 'authenticated')::text, true);
    v_failed := false;
    BEGIN
      PERFORM public.create_textbook_settlement('이재진', 'inhouse', current_date + 1, current_date, NULL, v_ids);
    EXCEPTION WHEN insufficient_privilege THEN v_failed := true; END;
    IF NOT v_failed THEN RAISE EXCEPTION 'selfcheck: teacher was allowed'; END IF;
  END IF;

  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);

  v_failed := false;
  BEGIN
    PERFORM public.create_textbook_settlement('이재진', 'inhouse', DATE '2000-01-01', current_date, NULL, v_ids);
  EXCEPTION WHEN invalid_parameter_value THEN v_failed := true; END;
  IF NOT v_failed THEN RAISE EXCEPTION 'selfcheck: payments after the cutoff were accepted'; END IF;

  v_id := public.create_textbook_settlement('이재진', 'inhouse', current_date + 1, current_date, 'selfcheck', v_ids);
  SELECT item_count, total_amount INTO v_row FROM public.textbook_settlements WHERE id = v_id;
  IF v_row.item_count <> array_length(v_ids, 1) OR v_row.total_amount <> v_sum THEN
    RAISE EXCEPTION 'selfcheck: totals mismatch';
  END IF;

  v_failed := false;
  BEGIN
    PERFORM public.create_textbook_settlement('이재진', 'inhouse', current_date + 1, current_date, NULL, v_ids);
  EXCEPTION WHEN invalid_parameter_value THEN v_failed := true; END;
  IF NOT v_failed THEN RAISE EXCEPTION 'selfcheck: double settlement was accepted'; END IF;

  DELETE FROM public.textbook_settlements WHERE id = v_id;
  IF EXISTS (SELECT 1 FROM public.textbook_settlements) OR EXISTS (SELECT 1 FROM public.textbook_settlement_items) THEN
    RAISE EXCEPTION 'selfcheck: cleanup failed';
  END IF;
  PERFORM set_config('request.jwt.claims', '', true);
END $$;
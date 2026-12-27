// INGEST-TESTBANK-V1: 원장 맥의 취약유형 문제은행(로컬)이 승인한 채점 결과를 받아 mb_* 테이블에 기록하는 수신 함수. (2026-12-28)
//  - 인증: 헤더 x-testbank-secret == TESTBANK_SECRET (로컬 도구 ~/.config/mentor-testbank/secret 와 같은 값)
//  - 입력: { students: [{ name, web_id?, events[], submissions[], issues[] }], replace?: boolean }
//  - 학생 매칭: web_id가 실제 students에 있으면 그것, 없으면 재원생 중 같은 이름 1명. 0명이나 2명 이상이면 그 학생은 기록하지 않고 unmatched로 돌려준다(추측 금지).
//  - 멱등: (student_id, local_key) 로 upsert. replace=true면 그 학생의 로컬 쪽에 없는 행은 지운다(로컬이 원본).
//  - 문항 원문과 정답은 받지도 저장하지도 않는다.
import { createClient } from 'npm:@supabase/supabase-js@2';

const corsHeaders = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-testbank-secret' };
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
const normName = (n: unknown) => String(n ?? '').replace(/\s+/g, '').trim();
const SRC = new Set(['workbook', 'book', 'test_wrong', 'test_right', 'nowork']);
const isDate = (s: unknown) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);
const ints = (a: unknown) => (Array.isArray(a) ? a.map(Number).filter(Number.isInteger) : []);
const strs = (a: unknown) => (Array.isArray(a) ? a.map(String) : []);

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  // 붙여 넣기로 생긴 앞뒤 공백과 줄바꿈은 무시하고 비교한다. 시크릿이 비어 있는 것(설정 누락)과 값이 다른 것을 구분해 알린다.
  const secret = (Deno.env.get('TESTBANK_SECRET') ?? '').trim();
  if (!secret) return json({ error: 'TESTBANK_SECRET is not set' }, 500);
  if ((req.headers.get('x-testbank-secret') ?? '').trim() !== secret) return json({ error: 'Unauthorized' }, 401);
  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const body = await req.json().catch(() => null);
  if (!body || !Array.isArray(body.students)) return json({ error: 'students required' }, 400);

  const { data: studs, error: sErr } = await admin.from('students').select('id, name, enrollment_status');
  if (sErr) return json({ error: sErr.message }, 500);
  const active = (studs ?? []).filter((s: any) => ['재학', '재등원'].includes(s.enrollment_status));

  const matched: { name: string; web_id: string }[] = [];
  const unmatched: { name: string; reason: string }[] = [];
  const written: Record<string, { events: number; submissions: number; issues: number; removed: number }> = {};

  for (const st of body.students) {
    const name = normName(st?.name);
    let sid: string | null = null;
    if (st?.web_id && (studs ?? []).some((s: any) => s.id === st.web_id)) sid = st.web_id;
    else {
      const c = active.filter((s: any) => normName(s.name) === name);
      if (c.length === 1) sid = c[0].id;
      else { unmatched.push({ name, reason: c.length === 0 ? '재원생 중 같은 이름 없음' : '동명이인 ' + c.length + '명' }); continue; }
    }
    matched.push({ name, web_id: sid! });

    const events = (Array.isArray(st.events) ? st.events : []).filter((e: any) => e?.key && SRC.has(e.src) && e.unit && e.type && isDate(e.date))
      .map((e: any) => ({ student_id: sid, local_key: String(e.key), src: e.src, unit: String(e.unit), q_type: String(e.type), item_id: e.item_id ? String(e.item_id) : null,
        ref: e.ref ? String(e.ref).slice(0, 200) : null, n: Number.isInteger(e.n) ? e.n : 1, event_date: e.date, resolved_issue: Number.isInteger(e.done) ? e.done : null }));
    const submissions = (Array.isArray(st.submissions) ? st.submissions : []).filter((x: any) => x?.key && x.unit && isDate(x.date))
      .map((x: any) => ({ student_id: sid, local_key: String(x.key), unit: String(x.unit), step: Number(x.step) === 1 ? 1 : 2, total: Number(x.total) || 0,
        wrong_nos: ints(x.wrong), nowork_nos: ints(x.nowork), unread_nos: ints(x.unread), submitted_label: x.time ? String(x.time).slice(0, 40) : null, submitted_date: x.date }));
    const issues = (Array.isArray(st.issues) ? st.issues : []).filter((x: any) => x?.key && Number.isInteger(x.no) && isDate(x.date) && ['daily', 'weekly'].includes(x.mode))
      .map((x: any) => ({ student_id: sid, local_key: String(x.key), issue_no: x.no, issue_date: x.date, mode: x.mode, item_ids: strs(x.items), reasons: strs(x.reasons),
        graded: !!x.graded, wrong_nos: ints(x.wrong) }));

    const w = { events: 0, submissions: 0, issues: 0, removed: 0 };
    for (const [table, rows] of [['mb_wrong_events', events], ['mb_homework_submissions', submissions], ['mb_issues', issues]] as const) {
      if (rows.length) {
        const { error } = await admin.from(table).upsert(rows as any, { onConflict: 'student_id,local_key' });
        if (error) return json({ error: `${table}: ${error.message}`, name }, 500);
      }
      if (body.replace) {
        const { data: have } = await admin.from(table).select('id, local_key').eq('student_id', sid);
        const keep = new Set((rows as any[]).map((r) => r.local_key));
        const drop = (have ?? []).filter((r: any) => !keep.has(r.local_key)).map((r: any) => r.id);
        if (drop.length) { await admin.from(table).delete().in('id', drop); w.removed += drop.length; }
      }
      if (table === 'mb_wrong_events') w.events = rows.length; else if (table === 'mb_homework_submissions') w.submissions = rows.length; else w.issues = rows.length;
    }
    written[name] = w;
  }
  return json({ ok: true, matched, unmatched, written });
});

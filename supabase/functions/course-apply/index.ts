// COURSE-APPLY-V1: 수강신청 안내 페이지에서 로그인 없이 접수한다.
// 읽기는 없다. 저장만 하고 {ok, id}만 돌려준다. 서비스 키는 이 함수 안에서만 쓴다.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { corsHeaders as baseCors } from 'npm:@supabase/supabase-js@2/cors';
import { COURSE_SEASON, DEDUPE_WINDOW_MS, MAX_BODY_BYTES, findResubmission, validateCourseApplication, type StoredSubmission } from './validate.ts';

const ALLOWED_ORIGINS = new Set([
  'https://thementor-2027-courses.mathmentor1228.chatgpt.site',
  'https://seedling-log.lovable.app',
  'https://id-preview--e1ae4080-de09-4904-b5e2-1a5032a8876c.lovable.app',
  'https://e1ae4080-de09-4904-b5e2-1a5032a8876c.lovableproject.com',
  'http://localhost:8080',
]);

Deno.serve(async (req) => {
  const origin = req.headers.get('origin');
  // 브라우저가 아닌 호출(Origin 없음)은 CORS 대상이 아니다. 브라우저는 허용한 주소만 받는다.
  const originAllowed = !origin || ALLOWED_ORIGINS.has(origin);
  const cors: Record<string, string> = {
    ...baseCors,
    'Access-Control-Allow-Origin': origin && originAllowed ? origin : 'https://thementor-2027-courses.mathmentor1228.chatgpt.site',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin',
  };
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (!originAllowed) return json({ ok: false, error: '허용되지 않은 주소입니다.' }, 403);
  if (req.method !== 'POST') return json({ ok: false, error: 'POST만 받습니다.' }, 405);

  try {
    const raw = await req.text();
    if (new TextEncoder().encode(raw).length > MAX_BODY_BYTES) {
      return json({ ok: false, error: '신청 내용이 너무 깁니다.' }, 413);
    }
    let body: unknown;
    try { body = JSON.parse(raw); } catch { return json({ ok: false, error: '신청 내용을 읽을 수 없습니다.' }, 400); }

    const parsed = validateCourseApplication(body);
    if (!parsed.ok) return json({ ok: false, error: '입력값을 확인해 주세요.', fields: parsed.errors }, 400);
    // 숨김 칸이 채워진 요청은 저장하지 않고 성공처럼 답한다.
    if (parsed.honeypot) return json({ ok: true, id: crypto.randomUUID() });

    const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
    const data = parsed.data;

    // COURSE-APPLY-DEDUPE-V2: 앞 신청은 절대 바꾸지 않는다. 내용까지 완전히 같은 신청을 10분 안에
    // 다시 보낸 경우에만 앞 접수 번호를 돌려주고, 그 밖에는(역할·내용이 다르면) 새 원본으로 저장한다.
    const now = new Date();
    const since = new Date(now.getTime() - DEDUPE_WINDOW_MS).toISOString();
    const { data: recent, error: recentError } = await supabase
      .from('course_applications')
      .select('id, created_at, season, status, student_name, phone, applicant, grade, regular, special, running_mate, sibling, monthly_total, special_total, summary_text')
      .eq('season', COURSE_SEASON)
      .eq('student_name', data.student_name)
      .neq('status', '취소')
      .gte('created_at', since)
      .order('created_at', { ascending: false })
      .limit(50);
    if (recentError) throw recentError;
    const same = findResubmission((recent || []) as unknown as StoredSubmission[], data, now);
    if (same) return json({ ok: true, id: same.id });

    const { data: inserted, error } = await supabase
      .from('course_applications')
      .insert({ ...data, season: COURSE_SEASON })
      .select('id')
      .single();
    if (error) throw error;
    return json({ ok: true, id: inserted.id });
  } catch (e) {
    console.error('course-apply failed', e instanceof Error ? e.message : e);
    return json({ ok: false, error: '접수 중 문제가 생겼습니다. 잠시 후 다시 시도해 주세요.' }, 500);
  }
});

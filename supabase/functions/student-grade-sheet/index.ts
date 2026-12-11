// EXAM-RETRO-COUNSEL-V1 (요청 #42 D): 학생이 성적표 사진·PDF를 올린다.
//   파일은 비공개 저장소(student-grades)에 원본 그대로 두고 원장만 본다.
//   사진이면 AI가 학기·과목·단위수·등급을 표로 읽어 돌려주고, 학생이 확인·수정한 뒤 student-data 의 save_school_grades 로 저장한다.
//   읽기에 실패해도 원본은 남는다(원장 화면에 그대로 보인다).
import { createClient } from 'npm:@supabase/supabase-js@2';
import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { z } from 'npm:zod@3.25.76';
import { GatewayError, streamResponse } from 'npm:@lovable.dev/ai-gateway@0.2.1';
import type {} from '../_shared/ai-gateway/models.d.ts';
import { cleanGradeRows, type GradeSystem } from '../_shared/examRetro.ts';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
const TYPES: Record<string, string> = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
const MAX_BYTES = 8 * 1024 * 1024, MAX_UPLOADS = 12;

const Body = z.object({
  student_id: z.string().uuid(), student_token: z.string().min(10).max(200),
  content: z.string().min(100).max(12_000_000), content_type: z.string().max(40),
  grade_system: z.enum(['9', '5', 'achv']),
});

const SCHEMA = {
  type: 'object', additionalProperties: false, required: ['rows'],
  properties: { rows: { type: 'array', items: {
    type: 'object', additionalProperties: false, required: ['school_year', 'semester', 'subject', 'credits', 'grade'],
    properties: {
      school_year: { type: 'integer', description: '학년 (1~3)' }, semester: { type: 'integer', description: '학기 (1 또는 2)' },
      subject: { type: 'string' }, credits: { type: ['number', 'null'], description: '단위수(학점). 없으면 null' },
      grade: { type: 'string', description: '석차등급 숫자, 중학생은 성취도 A~E' },
    },
  } } },
} as const;

async function readGrades(dataUrl: string, system: GradeSystem): Promise<unknown[]> {
  const stream = await streamResponse({
    model: 'openai/gpt-6-astra',
    instructions: `학교 성적표(생활기록부 교과학습발달상황, 성적통지표) 사진에서 과목별 성적을 표로 옮깁니다.
- 사진에 보이는 값만 옮깁니다. 보이지 않거나 흐려서 읽을 수 없는 칸은 그 과목 행을 빼고, 추측해서 채우지 않습니다.
- 학년과 학기는 사진에 적힌 대로 씁니다.
- grade 는 ${system === 'achv' ? '성취도(A~E)' : `석차등급(1~${system})`}만 씁니다. 원점수·평균·표준편차는 옮기지 않습니다.
- 성적표가 아니면 rows 를 빈 배열로 돌려줍니다.`,
    input: [{ role: 'user', content: [{ type: 'input_text', text: '이 성적표의 과목별 성적을 옮겨 주세요.' }, { type: 'input_image', image_url: dataUrl, detail: 'high' }] }],
    text: { format: { type: 'json_schema', name: 'grade_sheet', schema: SCHEMA, strict: true } },
  });
  let text = '';
  for await (const ev of stream) if (ev.type === 'response.output_text.delta') text += ev.delta;
  const parsed = JSON.parse(text) as { rows?: unknown[] };
  return Array.isArray(parsed.rows) ? parsed.rows : [];
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);
  let raw: unknown; try { raw = await req.json(); } catch { return json({ error: 'invalid_json' }, 400); }
  const p = Body.safeParse(raw);
  if (!p.success) return json({ error: '올린 파일을 확인해 주세요', fields: p.error.flatten().fieldErrors }, 400);
  const { student_id, student_token, content, content_type, grade_system } = p.data;
  const ext = TYPES[content_type];
  if (!ext) return json({ error: '사진(JPG·PNG)이나 PDF만 올릴 수 있어요' }, 400);

  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  // 학생 앱 세션 확인 (student-data 와 같은 검사)
  const { data: sess } = await db.from('student_accounts').select('session_token, session_expires_at').eq('student_id', student_id).maybeSingle();
  if (!sess || sess.session_token !== student_token || !sess.session_expires_at || new Date(sess.session_expires_at).getTime() <= Date.now()) return json({ error: 'Invalid session' }, 401);

  const { count } = await db.from('student_grade_uploads').select('id', { count: 'exact', head: true }).eq('student_id', student_id);
  if ((count || 0) >= MAX_UPLOADS) return json({ error: '성적표는 12장까지 올릴 수 있어요. 더 필요하면 선생님께 말해 주세요' }, 400);

  let bytes: Uint8Array;
  try { bytes = Uint8Array.from(atob(content), c => c.charCodeAt(0)); } catch { return json({ error: '파일을 읽지 못했어요' }, 400); }
  if (bytes.length > MAX_BYTES) return json({ error: '파일이 너무 커요 (8MB까지)' }, 400);

  const path = `${student_id}/${Date.now()}-${crypto.randomUUID()}.${ext}`;
  const { error: upErr } = await db.storage.from('student-grades').upload(path, bytes, { contentType: content_type, upsert: false });
  if (upErr) { console.error('[student-grade-sheet] upload', upErr.message); return json({ error: '저장하지 못했어요. 다시 시도해 주세요' }, 500); }
  const { data: row, error: insErr } = await db.from('student_grade_uploads').insert({ student_id, file_path: path, content_type }).select('id').single();
  if (insErr) { console.error('[student-grade-sheet] insert', insErr.message); return json({ error: '저장하지 못했어요. 다시 시도해 주세요' }, 500); }

  // 사진만 자동으로 읽는다. PDF와 읽기 실패는 원본 그대로 원장 화면에 보인다.
  if (ext === 'pdf') return json({ saved: true, rows: null, reason: 'pdf' });
  try {
    const rows = cleanGradeRows(grade_system, await readGrades(`data:${content_type};base64,${content}`, grade_system));
    await db.from('student_grade_uploads').update({ parsed: { grade_system, rows } }).eq('id', row.id);
    return json({ saved: true, rows: rows.length ? rows : null, reason: rows.length ? null : 'unreadable' });
  } catch (e) {
    const info = e instanceof GatewayError ? { code: e.code, status: e.httpStatus, ids: e.ids } : { message: e instanceof Error ? e.message : String(e) };
    console.error('[student-grade-sheet] read failed', JSON.stringify(info));
    return json({ saved: true, rows: null, reason: 'unreadable' });
  }
});

// EXAM-RETRO-COUNSEL-V1 (요청 #42 D): 원장 상담 준비용 "입시 상담 메모" 초안.
//   원장만 호출한다. 메모는 학생·학부모 화면과 문자에 내보내지 않는다.
//   재료 = 학생이 올린 학기별 등급(요약은 서버가 계산), 희망 계열, 학생이 적은 고민·방향, 원장이 넣어 둔 입결 기준표(있을 때만).
//   규칙: 기준표에 없는 대학 합격선·합격 가능성 숫자를 지어내지 않는다. 기준표가 없으면 방향과 질문까지만.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { z } from 'npm:zod@3.25.76';
import { GatewayError, streamResponse } from 'npm:@lovable.dev/ai-gateway@0.2.1';
import type {} from '../_shared/ai-gateway/models.d.ts';
import { GRADE_SYSTEM_LABEL, REVIEW_METHOD_LABEL, reviewMethodOf, isCounselSubject, requiredAverage, summarizeGrades, type GradeRow, type GradeSystem } from '../_shared/examRetro.ts';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
const Body = z.object({ student_id: z.string().uuid() });

const SYSTEM = `당신은 입시 상담을 준비하는 학원 원장의 보조입니다. 원장이 1:1 상담 전에 읽을 준비 메모를 씁니다. 학생·학부모에게 보여 주는 글이 아닙니다.

[반드시 지킬 것]
1. [재료]에 있는 사실만 씁니다. 재료에 없는 성적, 활동, 성격, 태도를 만들지 않습니다.
2. 대학 이름, 합격선, 합격 가능성(%)은 [입결 기준표]에 있는 줄만 근거로 씁니다. 기준표가 "없음"이면 대학 이름과 합격선, 가능성 숫자를 일절 쓰지 않고 "대학 범위" 항목에는 "입결 기준표가 없어 비워 둠"이라고만 씁니다.
3. 기준표가 있어도 "지원해 볼 만한 범위"를 대학군 수준으로만 말하고, 합격을 장담하거나 확률을 숫자로 쓰지 않습니다.
4. 첫 줄에 어느 내신 체계로 읽었는지 적습니다. 9등급제와 5등급제는 같은 숫자라도 위치가 다르니 섞어 비교하지 않습니다.
5. 성취도(A~E) 체계(중학생)면 대입 전형이 아니라 고입 방향과 고교 선택(일반고·자사고·특목고에서 내신을 어떻게 받을지), 고등 과정 준비를 중심으로 씁니다.
6. 평균 등 숫자는 [성적 요약]에 계산된 값을 그대로 씁니다. 직접 다시 계산하지 않습니다. "남은 학기 계산"은 [성적 요약]에 미리 계산된 "최종 평균 ~을 목표로 하면" 줄만 옮겨 쓰고, 다른 목표를 새로 계산하지 않습니다. 그 줄이 없으면 "계산할 자료 없음"이라고 씁니다.

[형식] 아래 다섯 제목을 그대로 쓰고, 제목마다 2~4줄. 꾸밈말 없이 짧게.
■ 성적 요약
■ 전형 방향 (학생부교과 · 학생부종합 · 정시 중 어느 쪽이 현실적인지와 이유)
■ 남은 학기 계산
■ 상담 질문 (3~4개. 아이가 적은 고민·방향과 성적이 어긋나는 지점에서 뽑는다)
■ 대학 범위`;

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);
  const url = Deno.env.get('SUPABASE_URL')!;
  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const authHeader = req.headers.get('Authorization'); if (!authHeader) return json({ error: 'missing_auth' }, 401);
  const userClient = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: authHeader } } });
  const { data: { user } } = await userClient.auth.getUser(); if (!user) return json({ error: 'unauthorized' }, 401);
  const { data: roles } = await admin.from('user_roles').select('role').eq('user_id', user.id);
  if (!(roles || []).some((r: { role: string }) => r.role === 'admin')) return json({ error: 'forbidden', message: '원장만 만들 수 있습니다.' }, 403);

  let raw: unknown; try { raw = await req.json(); } catch { return json({ error: 'invalid_json' }, 400); }
  const p = Body.safeParse(raw); if (!p.success) return json({ error: p.error.flatten().fieldErrors }, 400);
  const studentId = p.data.student_id;

  const [{ data: st }, { data: grades }, { data: prof }, { data: results }] = await Promise.all([
    admin.from('students').select('id, name, school, school_level, grade_year').eq('id', studentId).maybeSingle(),
    admin.from('student_school_grades').select('school_year, semester, subject, credits, grade, grade_system').eq('student_id', studentId).order('school_year').order('semester'),
    admin.from('student_admission_profiles').select('desired_track').eq('student_id', studentId).maybeSingle(),
    admin.from('student_exam_results').select('id, subject, exam_year, exam_period, actual_score, previous_score').eq('student_id', studentId).order('exam_year', { ascending: false }).order('exam_period', { ascending: false }).limit(12),
  ]);
  if (!st) return json({ error: 'student_not_found' }, 404);
  const rows = (grades || []) as Array<GradeRow & { grade_system: GradeSystem }>;
  if (rows.length === 0) return json({ error: 'no_grades', message: '학생이 올린 성적이 없습니다. 성적이 있어야 메모를 만들 수 있습니다.' }, 400);
  const system = rows[0].grade_system;
  const sum = summarizeGrades(system, rows);

  const mathIds = ((results || []) as Array<{ id: string; subject: string }>).filter(r => isCounselSubject(r.subject)).map(r => r.id);
  const { data: ans } = mathIds.length ? await admin.from('exam_student_analyses').select('result_id, student_retro, student_reflection, student_submitted_at, student_review_method, student_summary').in('result_id', mathIds) : { data: [] };
  const latest = ((ans || []) as Array<{ student_retro: { worry?: string } | null; student_reflection: string | null; student_submitted_at: string | null; student_review_method: string | null; student_summary: string | null }>)
    .filter(a => a.student_submitted_at).sort((a, b) => String(b.student_submitted_at).localeCompare(String(a.student_submitted_at)))[0];

  const { data: refs } = system === 'achv' ? { data: [] } : await admin.from('admission_reference').select('year, university, major_track, admission_type, cut_low, cut_high, source_note').eq('grade_system', system).order('cut_high').limit(200);
  const refLines = ((refs || []) as Array<Record<string, unknown>>).map(r => `- ${r.year} ${r.university}${r.major_track ? ` (${r.major_track})` : ''}${r.admission_type ? ` · ${r.admission_type}` : ''}: ${r.cut_low ?? '?'}~${r.cut_high ?? '?'}등급`);

  const termsLeft = st.school_level === '고' ? Math.max(0, 5 - new Set(rows.map(r => `${r.school_year}-${r.semester}`)).size) : null;
  // 남은 학기 계산은 서버가 한다 (AI가 직접 계산하지 않게)
  const doneTerms = new Set(rows.map(r => `${r.school_year}-${r.semester}`)).size;
  const needLines = sum.overall != null && termsLeft ? [0.3, 0.5, 1].map(step => {
    const target = Math.max(1, Math.round((sum.overall! - step) * 10) / 10);
    const need = requiredAverage(sum.overall!, doneTerms, termsLeft, target);
    return `- 최종 평균 ${target}을 목표로 하면: 남은 ${termsLeft}개 학기 평균 ${need != null ? need : '1등급으로도 닿지 않음'}`;
  }).join('\n') : '- 남은 학기 계산: 해당 없음';
  const material = `[재료]
학생: ${String(st.name).replace(/_.*$/, '')} · ${st.school || ''} ${st.school_level || ''}${st.grade_year || ''}
내신 체계: ${GRADE_SYSTEM_LABEL[system]}
희망 계열·학과·대학(학생이 적음): ${prof?.desired_track || '적지 않음'}

[학기별 성적]
${rows.map(r => `- ${r.school_year}학년 ${r.semester}학기 ${r.subject}${r.credits ? ` (${r.credits}단위)` : ''}: ${r.grade}`).join('\n')}

[성적 요약] (서버 계산값)
${sum.terms.map(t => `- ${t.label}: ${t.average != null ? `평균 ${t.average}` : `${t.count}과목`}`).join('\n')}
- 전 과목 평균: ${sum.overall ?? '계산하지 않음'}
- 주요 과목(국수영사과) 평균: ${sum.main ?? '계산하지 않음'}
- 국수영사 평균: ${sum.humanities ?? '계산하지 않음'} · 국수영과 평균: ${sum.science ?? '계산하지 않음'}
- 강한 과목: ${sum.strong.join(', ') || '뚜렷하지 않음'} · 약한 과목: ${sum.weak.join(', ') || '뚜렷하지 않음'}
${termsLeft != null ? `- 대입에 반영되는 남은 학기(3학년 1학기까지): ${termsLeft}개` : ''}
${needLines}

[아이가 적은 것]
- 지금 가장 큰 고민: ${latest?.student_retro?.worry || '없음'}
- 앞으로의 방향: ${latest?.student_reflection || '없음'}
- 수학 시험 돌아보기 방법: ${REVIEW_METHOD_LABEL[reviewMethodOf(latest?.student_review_method)]}${latest?.student_review_method === 'summary' ? ' (시험지와 문항 정보 없음. 문항별 분석을 쓰지 않는다)' : ''}${latest?.student_summary ? `\n- 아이가 적은 이번 시험 총평: ${latest.student_summary}` : ''}

[입결 기준표]
${refLines.length ? refLines.join('\n') : '없음'}`;

  let text = '';
  try {
    const stream = await streamResponse({ model: 'openai/gpt-6-astra', instructions: SYSTEM, input: [{ role: 'user', content: [{ type: 'input_text', text: material }] }] });
    for await (const ev of stream) if (ev.type === 'response.output_text.delta') text += ev.delta;
  } catch (e) {
    if (e instanceof GatewayError) {
      console.error('[admission-note] gateway', JSON.stringify({ code: e.code, status: e.httpStatus, ids: e.ids }));
      const msg = e.httpStatus === 402 ? 'AI 사용 한도가 부족합니다.' : e.httpStatus === 429 ? '요청이 몰렸습니다. 잠시 뒤 다시 눌러 주세요.' : 'AI 메모를 만들지 못했습니다.';
      return json({ error: 'ai_failed', message: msg }, 502);
    }
    throw e;
  }
  text = text.trim();
  if (text.length < 50) return json({ error: 'empty', message: '메모가 비어 있습니다. 다시 눌러 주세요.' }, 502);
  // 기준표가 없는데 합격 가능성 숫자가 섞여 나오면 저장하지 않는다
  if (refLines.length === 0 && /합격\s*(가능성|확률)[^\n]{0,12}\d+\s*%/.test(text)) return json({ error: 'rule_violation', message: '기준표 없이 합격 가능성 숫자가 나와 저장하지 않았습니다. 다시 눌러 주세요.' }, 502);

  const now = new Date().toISOString();
  const { error } = await admin.from('student_admission_profiles').upsert({ student_id: studentId, admission_note: text, admission_note_generated_at: now, updated_at: now }, { onConflict: 'student_id' });
  if (error) return json({ error: error.message }, 500);
  return json({ ok: true, note: text, generated_at: now, has_reference: refLines.length > 0 });
});

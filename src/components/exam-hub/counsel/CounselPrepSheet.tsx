// EXAM-RETRO-COUNSEL-V1 (요청 #42 B·D): 상담 준비 한 장 — 원장만 본다.
//   점수와 직전 대비 변화 · 1단계 회고 · 2단계 틀린 번호와 이유 묶음 · 3단계 수업 피드백 · 이야기하고 싶은 것 · 성적과 입시 상담 메모 · 면담 메모와 학원 대응.
//   면담 메모 저장 = 면담 완료(counseled_at) — StudentAnalysisPanel 과 같은 규칙.
import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { FileText, Loader2, RotateCcw, Save, Sparkles, X } from 'lucide-react';
import { toast } from 'sonner';
import { ReviewMethodChip, ReviewMethodView, type ReviewMethodFields } from './ReviewMethodView';
import { GRADE_SYSTEM_LABEL, baseSubject, cycleKeyOf, isCounselSubject, summarizeGrades, type ClassFeedback, type GradeRow, type GradeSystem, type Retro } from '@/lib/examRetro';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any;
type Result = { id: string; subject: string; exam_year: number; exam_period: string; exam_type: string; actual_score: number | null; previous_score: number | null };
type Analysis = ReviewMethodFields & { id: string; result_id: string; student_retro: Retro | null; student_reflection: string | null; student_submitted_at: string | null; retro_redo_requested_at: string | null; academy_action_text: string | null; counseled_at: string | null; status: string; wrong_count: number; total_items: number | null };
type BookingLite = { topics: string[]; topic_note: string | null } | null;

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="text-sm"><span className="mr-2 text-xs text-muted-foreground">{label}</span>{children}</div>;
}

export function CounselPrepSheet({ studentId, year, period, booking, onClose, onChanged }: { studentId: string; year: number; period: string; booking: BookingLite; onClose: () => void; onChanged: () => void }) {
  const qc = useQueryClient();
  const key = ['exam-counsel-prep', studentId, year, period];
  const q = useQuery({
    queryKey: key,
    queryFn: async () => {
      const [stR, resR, gradeR, upR, profR, refR, tagR] = await Promise.all([
        db.from('students').select('id, name, school, grade').eq('id', studentId).maybeSingle(),
        db.from('student_exam_results').select('id, subject, exam_year, exam_period, exam_type, actual_score, previous_score').eq('student_id', studentId).eq('exam_year', year),
        db.from('student_school_grades').select('school_year, semester, subject, credits, grade, grade_system, source').eq('student_id', studentId).order('school_year').order('semester').order('created_at'),
        db.from('student_grade_uploads').select('id, file_path, created_at, parsed').eq('student_id', studentId).order('created_at'),
        db.from('student_admission_profiles').select('desired_track, admission_note, admission_note_generated_at').eq('student_id', studentId).maybeSingle(),
        db.from('admission_reference').select('id', { count: 'exact', head: true }),
        db.from('exam_wrong_reason_tags').select('subject, code, label'),
      ]);
      if (stR.error) throw stR.error; if (resR.error) throw resR.error;
      const results = ((resR.data || []) as Result[]).filter(r => isCounselSubject(r.subject) && cycleKeyOf(r)?.period === period);
      const ids = results.map(r => r.id);
      const [anR, itR, cfR] = ids.length ? await Promise.all([
        db.from('exam_student_analyses').select('id, result_id, student_retro, student_reflection, student_submitted_at, retro_redo_requested_at, academy_action_text, counseled_at, status, wrong_count, total_items, student_review_method, student_summary, student_summary_reasons, student_reported_wrong_count, student_self_score').in('result_id', ids),
        db.from('exam_result_items').select('result_id, item_number, reason_tags, memo').in('result_id', ids).eq('is_wrong', true).order('item_number'),
        db.from('exam_class_feedback').select('result_id, answers').in('result_id', ids),
      ]) : [{ data: [] }, { data: [] }, { data: [] }];
      const uploads = await Promise.all(((upR.data || []) as Array<{ id: string; file_path: string; created_at: string }>).map(async u => {
        const { data } = await supabase.storage.from('student-grades').createSignedUrl(u.file_path, 3600);
        return { ...u, url: data?.signedUrl || null };
      }));
      return {
        student: stR.data as { id: string; name: string; school: string | null; grade: string | null } | null, results,
        analyses: (anR.data || []) as Analysis[], items: (itR.data || []) as Array<{ result_id: string; item_number: number; reason_tags: string[]; memo: string | null }>,
        feedback: (cfR.data || []) as Array<{ result_id: string; answers: ClassFeedback }>,
        grades: (gradeR.data || []) as Array<GradeRow & { grade_system: GradeSystem; source: string }>, uploads,
        profile: profR.data as { desired_track: string | null; admission_note: string | null; admission_note_generated_at: string | null } | null,
        refCount: refR.count || 0, tags: (tagR.data || []) as Array<{ subject: string; code: string; label: string }>,
      };
    },
  });
  const d = q.data;
  const [memo, setMemo] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const firstAnalysis = d?.analyses.find(a => a.result_id === d.results[0]?.id) || d?.analyses[0] || null;
  useEffect(() => { if (d) { setMemo(firstAnalysis?.academy_action_text || ''); setNote(d.profile?.admission_note || ''); } }, [d]); // eslint-disable-line react-hooks/exhaustive-deps
  const refresh = () => { qc.invalidateQueries({ queryKey: key }); onChanged(); };

  async function requestRedo() {
    if (!d || !confirm('고민과 방향을 다시 적도록 요청할까요? 학생의 제출이 풀리고 홈 카드에 안내가 뜹니다. 이미 잡은 상담 칸은 그대로 둡니다.')) return;
    setBusy('redo');
    const ids = d.analyses.filter(a => a.status !== 'published').map(a => a.id);
    const { error } = await db.from('exam_student_analyses').update({ student_submitted_at: null, retro_redo_requested_at: new Date().toISOString() }).in('id', ids);
    setBusy(null);
    if (error) { toast.error(error.message); return; }
    toast.success('다시 적기를 요청했습니다'); refresh();
  }
  async function saveMemo() {
    if (!d || !d.results[0]) { toast.error('이 회차의 수학 시험 기록이 있어야 면담 메모를 저장할 수 있습니다'); return; }
    setBusy('memo');
    const { data: u } = await supabase.auth.getUser();
    const r = d.results[0];
    const payload: Record<string, unknown> = { result_id: r.id, student_id: studentId, subject: r.subject, exam_year: r.exam_year, exam_period: r.exam_period, academy_action_text: memo.trim() || null };
    if (!firstAnalysis) { payload.status = 'draft'; payload.created_by = u.user?.id ?? null; payload.wrong_count = 0; }
    if (memo.trim().length >= 5 && !firstAnalysis?.counseled_at) { payload.counseled_at = new Date().toISOString(); payload.counseled_by = u.user?.id ?? null; }
    const { error } = await db.from('exam_student_analyses').upsert(payload, { onConflict: 'result_id' });
    setBusy(null);
    if (error) { toast.error(error.message); return; }
    toast.success(memo.trim().length >= 5 ? '저장 · 면담 완료' : '저장'); refresh();
  }
  async function generateNote() {
    setBusy('gen');
    try {
      const { data, error } = await supabase.functions.invoke('generate-admission-counsel-note', { body: { student_id: studentId } });
      if (error) { let msg = error.message; try { const b = await (error as { context?: Response }).context?.json(); msg = b?.message || b?.error || msg; } catch { /* 본문 없음 */ } throw new Error(msg); }
      setNote(data.note); toast.success('입시 상담 메모를 만들었습니다. 고쳐 쓸 수 있습니다.'); refresh();
    } catch (e) { toast.error(e instanceof Error ? e.message : '메모를 만들지 못했습니다'); } finally { setBusy(null); }
  }
  async function saveNote() {
    setBusy('note');
    const { error } = await db.from('student_admission_profiles').upsert({ student_id: studentId, admission_note: note.trim() || null, updated_at: new Date().toISOString() }, { onConflict: 'student_id' });
    setBusy(null);
    if (error) { toast.error(error.message); return; }
    toast.success('입시 상담 메모를 저장했습니다'); refresh();
  }

  if (q.isLoading) return <Skeleton className="h-64 rounded-xl" />;
  if (q.isError || !d) return <p className="rounded-lg border border-destructive/40 px-3 py-3 text-sm text-destructive">상담 준비 자료를 불러오지 못했습니다.</p>;
  const system = d.grades[0]?.grade_system;
  const sum = system ? summarizeGrades(system, d.grades) : null;
  const terms = [...new Set(d.grades.map(g => `${g.school_year}-${g.semester}`))];
  const anyRedo = d.analyses.some(a => a.retro_redo_requested_at && !a.student_submitted_at);

  return (
    <Card className="border-primary/40" aria-label="상담 준비 한 장">
      <CardHeader className="pb-3">
        <CardTitle className="flex flex-wrap items-center gap-2 text-base">
          상담 준비 한 장 · {d.student?.name}<span className="text-xs font-normal text-muted-foreground">{d.student?.school} {d.student?.grade}</span>
          {(d.grades.length > 0 || d.uploads.length > 0) && <Badge variant="outline" className="border-sky-500 text-sky-600">성적 올림</Badge>}
          {anyRedo && <Badge variant="outline" className="border-amber-500 text-amber-600">다시 적는 중</Badge>}
          <Button size="sm" variant="ghost" className="ml-auto h-8" onClick={onClose}><X className="mr-1 h-4 w-4" />닫기</Button>
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-5">
        {booking && <Field label="이야기하고 싶은 것">{booking.topics.join(', ') || '고르지 않음'}{booking.topic_note && ` · ${booking.topic_note}`}</Field>}
        {d.results.length === 0 && <p className="text-sm text-muted-foreground">이 회차의 수학 시험 기록이 없습니다. 학생이 시험지를 올리거나, 틀린 문제 사진·총평으로 돌아보기를 시작하거나, 점수가 들어오면 여기에 보입니다.</p>}

        {d.results.map(r => {
          const a = d.analyses.find(x => x.result_id === r.id) || null;
          const items = d.items.filter(i => i.result_id === r.id);
          const fb = d.feedback.find(f => f.result_id === r.id)?.answers || null;
          const delta = r.actual_score != null && r.previous_score != null ? r.actual_score - r.previous_score : null;
          const label = (code: string) => d.tags.find(t => t.code === code && (t.subject === baseSubject(r.subject) || t.subject === '공통'))?.label || code;
          const reasonCounts = new Map<string, number[]>();
          for (const it of items) { const k = it.reason_tags?.[0] ? label(it.reason_tags[0]) : '이유 없음'; reasonCounts.set(k, [...(reasonCounts.get(k) || []), it.item_number]); }
          const retro = a?.student_retro;
          return (
            <div key={r.id} className="space-y-3 rounded-lg border p-3">
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <Badge>{r.subject}</Badge>
                <span className="font-semibold">{r.actual_score != null ? `${r.actual_score}점` : '점수 없음'}</span>
                {delta != null && <span className={delta >= 0 ? 'text-emerald-500' : 'text-red-500'}>직전 {r.previous_score}점 대비 {delta > 0 ? `+${delta}` : delta}</span>}
                <span className="text-xs text-muted-foreground">{a?.student_submitted_at ? `${a.student_submitted_at.slice(0, 10)} 제출` : '돌아보기 미제출'}</span>
                <ReviewMethodChip method={a?.student_review_method || (a?.student_submitted_at ? 'paper' : null)} />
              </div>
              <div className="grid gap-3 md:grid-cols-2">
                <div className="space-y-1.5">
                  <p className="text-xs font-semibold text-muted-foreground">1단계 · 기본 회고</p>
                  {retro ? (<>
                    <Field label="목표와 비교">{retro.goal}</Field><Field label="준비 시작">{retro.prep_start}</Field>
                    <Field label="도움이 된 공부">{retro.helpful.join(', ')}</Field><Field label="가장 아쉬운 것">{retro.regret}</Field>
                    <div className="rounded-md bg-muted/50 p-2 text-sm"><p className="text-xs text-muted-foreground">지금 가장 큰 고민</p><p className="whitespace-pre-wrap">{retro.worry}</p></div>
                  </>) : <p className="text-sm text-muted-foreground">아직 적지 않았습니다.</p>}
                </div>
                <div className="space-y-1.5">
                  <p className="text-xs font-semibold text-muted-foreground">2단계 · 틀린 문제 {items.length}개{a?.total_items ? ` / ${a.total_items}문항` : ''}</p>
                  {reasonCounts.size === 0 ? (a?.student_review_method === 'summary' ? null : <p className="text-sm text-muted-foreground">표시한 문항이 없습니다.</p>)
                    : [...reasonCounts.entries()].sort((x, y) => y[1].length - x[1].length).map(([k, nums]) => <Field key={k} label={`${k} ${nums.length}개`}>{nums.map(n => `${n}번`).join(', ')}</Field>)}
                  <ReviewMethodView resultId={r.id} analysis={a} tagLabel={label} hasActualScore={r.actual_score != null} />
                  <div className="rounded-md bg-muted/50 p-2 text-sm"><p className="text-xs text-muted-foreground">앞으로의 방향</p><p className="whitespace-pre-wrap">{a?.student_reflection || '적지 않았습니다.'}</p></div>
                </div>
              </div>
              <div className="space-y-1.5">
                <p className="text-xs font-semibold text-muted-foreground">3단계 · 수업 방식 피드백 <span className="font-normal">(이름 붙은 답은 원장만 봅니다)</span></p>
                {fb ? (<div className="flex flex-wrap gap-x-6 gap-y-1">
                  <Field label="수업 속도">{fb.pace}</Field><Field label="숙제 양">{fb.homework}</Field><Field label="도움이 된 수업">{fb.helpful.join(', ')}</Field>
                  {fb.wish && <Field label="바뀌었으면 하는 것">{fb.wish}</Field>}
                </div>) : <p className="text-sm text-muted-foreground">아직 적지 않았습니다.</p>}
              </div>
            </div>);
        })}
        {d.analyses.some(a => a.student_submitted_at && a.status !== 'published') && (
          <Button size="sm" variant="outline" disabled={busy === 'redo'} onClick={requestRedo}><RotateCcw className="mr-1 h-3.5 w-3.5" />다시 적기 요청</Button>
        )}

        <div className="space-y-2 rounded-lg border p-3">
          <p className="text-sm font-semibold">성적 <span className="text-xs font-normal text-muted-foreground">{system ? GRADE_SYSTEM_LABEL[system] : '학생이 올리지 않음'}{d.profile?.desired_track && ` · 희망: ${d.profile.desired_track}`}</span></p>
          {d.uploads.length > 0 && <div className="flex flex-wrap gap-2">{d.uploads.map((u, i) => u.url
            ? <a key={u.id} href={u.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-md border px-2 py-1 text-xs hover:bg-muted"><FileText className="h-3.5 w-3.5" />성적표 원본 {i + 1}</a>
            : <span key={u.id} className="text-xs text-muted-foreground">성적표 원본 {i + 1} (열 수 없음)</span>)}</div>}
          {terms.length > 0 && (
            <div className="grid gap-2 md:grid-cols-3">{terms.map(t => (
              <div key={t} className="rounded-md bg-muted/40 p-2 text-xs">
                <p className="mb-1 font-semibold">{t.split('-')[0]}학년 {t.split('-')[1]}학기{sum?.terms.find(x => x.label.startsWith(`${t.split('-')[0]}학년 ${t.split('-')[1]}`))?.average != null && ` · 평균 ${sum!.terms.find(x => x.label.startsWith(`${t.split('-')[0]}학년 ${t.split('-')[1]}`))!.average}`}</p>
                {d.grades.filter(g => `${g.school_year}-${g.semester}` === t).map((g, i) => <p key={i} className="flex justify-between"><span>{g.subject}{g.credits ? ` (${g.credits})` : ''}</span><span className="font-medium tabular-nums">{g.grade}</span></p>)}
              </div>))}</div>
          )}
          {sum && sum.overall != null && (
            <div className="flex flex-wrap gap-x-6 gap-y-1">
              <Field label="전 과목 평균">{sum.overall}</Field><Field label="주요 과목 평균">{sum.main ?? '-'}</Field><Field label="국수영사">{sum.humanities ?? '-'}</Field><Field label="국수영과">{sum.science ?? '-'}</Field>
              <Field label="강한 과목">{sum.strong.join(', ') || '뚜렷하지 않음'}</Field><Field label="약한 과목">{sum.weak.join(', ') || '뚜렷하지 않음'}</Field>
            </div>
          )}

          <div className="space-y-1.5 pt-2">
            <div className="flex flex-wrap items-center gap-2">
              <label htmlFor="admission-note" className="text-sm font-semibold">입시 상담 메모</label>
              <span className="text-xs text-muted-foreground">원장 상담 준비용 · 학생과 학부모에게는 보이지 않습니다</span>
              <Button size="sm" variant="outline" className="ml-auto h-8" disabled={busy === 'gen' || d.grades.length === 0} onClick={generateNote}>
                {busy === 'gen' ? <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" /> : <Sparkles className="mr-1 h-3.5 w-3.5" />}{d.profile?.admission_note ? '다시 만들기' : '메모 만들기'}
              </Button>
            </div>
            {d.grades.length === 0 && <p className="text-xs text-muted-foreground">학생이 등급을 넣어야 메모를 만들 수 있습니다{d.uploads.length > 0 && ' (성적표 원본만 올린 상태입니다)'}.</p>}
            {d.refCount === 0 && <p className="text-xs text-amber-600">입결 기준표를 넣으면 대학 범위를 볼 수 있습니다.</p>}
            <Textarea id="admission-note" value={note} onChange={e => setNote(e.target.value)} rows={note ? 12 : 3} className="text-sm" />
            <Button size="sm" variant="outline" disabled={busy === 'note'} onClick={saveNote}><Save className="mr-1 h-3.5 w-3.5" />메모 저장</Button>
          </div>
        </div>

        <div className="space-y-1.5">
          <label htmlFor="counsel-memo" className="text-sm font-semibold">면담 메모와 학원 대응</label>
          <p className="text-xs text-muted-foreground">5자 이상 적어 저장하면 면담 완료로 표시됩니다{firstAnalysis?.counseled_at && ` · ${firstAnalysis.counseled_at.slice(0, 10)} 면담 완료`}.</p>
          <Textarea id="counsel-memo" value={memo} onChange={e => setMemo(e.target.value)} rows={4} className="text-sm" disabled={firstAnalysis?.status === 'published'} />
          <Button size="sm" disabled={busy === 'memo' || firstAnalysis?.status === 'published'} onClick={saveMemo}>{busy === 'memo' ? <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" /> : <Save className="mr-1 h-3.5 w-3.5" />}저장</Button>
        </div>
      </CardContent>
    </Card>
  );
}

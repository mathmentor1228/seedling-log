// EXAM-RETRO-COUNSEL-V1 (요청 #42 B): 내신 페이지 "상담" — 원장: 상담 시간 열기 · 신청 현황 · 상담 준비 한 장 · 수업 피드백 모아 보기 · 입결 기준표.
//   담당 선생님에게는 이름 없는 수업 피드백 집계만 보인다. 이름 붙은 답·상담 준비 한 장·성적은 원장만(RLS).
import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { CalendarPlus, Loader2, Lock, LockOpen, Trash2, UserRound } from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { buildSlotTimes, cycleKeyOf, isCounselSubject } from '@/lib/examRetro';
import { CounselPrepSheet } from './CounselPrepSheet';
import { ReviewMethodChip } from './ReviewMethodView';
import { ClassFeedbackSummary } from './ClassFeedbackSummary';
import { AdmissionReferencePanel } from './AdmissionReferencePanel';
import { isCounselRosterStudent } from '@/lib/counselRoster';

// 새 표는 생성된 타입보다 화면이 먼저라, 이 폴더에서는 느슨한 클라이언트를 쓴다
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any;
const DOW = ['일', '월', '화', '수', '목', '금', '토'];
const dayLabel = (d: string) => { const [y, m, day] = d.split('-').map(Number); return `${m}월 ${day}일 (${DOW[new Date(Date.UTC(y, m - 1, day)).getUTCDay()]})`; };
const PERIODS = [{ v: '1-a', l: '1학기 중간' }, { v: '1-b', l: '1학기 기말' }, { v: '2-a', l: '2학기 중간' }, { v: '2-b', l: '2학기 기말' }];
const selectCls = 'h-8 rounded-md border bg-background px-2 text-xs';

type Slot = { id: string; slot_date: string; start_time: string; end_time: string; is_open: boolean; teacher_id: string };
type Booking = { id: string; slot_id: string; student_id: string; subject: string | null; topics: string[]; topic_note: string | null };
type Student = { id: string; name: string; school: string | null; grade: string | null; school_level: string | null; grade_year: number | null; enrollment_status: string | null };
type Prep = { submitted: boolean; redo: boolean; method: string | null };

function defaultCycle() {
  const now = new Date(); const m = now.getMonth() + 1; const y = m <= 1 ? now.getFullYear() - 1 : now.getFullYear();
  return { year: y, period: m >= 11 || m <= 1 ? '2-b' : m >= 8 ? '2-a' : m >= 6 ? '1-b' : '1-a' };
}

export function ExamCounselTab({ isAdmin, userId }: { isAdmin: boolean; userId: string | null }) {
  const [params, setParams] = useSearchParams();
  const def = useMemo(defaultCycle, []);
  const year = Number(params.get('cyear')) || def.year;
  const period = params.get('cperiod') || def.period;
  const openStudent = params.get('cstudent');
  const setParam = (k: string, v: string | null) => setParams(prev => { const p = new URLSearchParams(prev); if (v) p.set(k, v); else p.delete(k); return p; });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="font-medium">회차</span>
        <Input type="number" aria-label="연도" value={year} onChange={e => setParam('cyear', e.target.value)} className="h-8 w-24 text-xs" />
        <select aria-label="시험" value={period} onChange={e => setParam('cperiod', e.target.value)} className={selectCls}>{PERIODS.map(p => <option key={p.v} value={p.v}>{p.l}</option>)}</select>
        <span className="text-xs text-muted-foreground">먼저 수학과에서 진행합니다. 학생은 수학 돌아보기를 제출해야 상담 시간을 고를 수 있습니다.</span>
      </div>
      {isAdmin ? <AdminCounsel year={year} period={period} userId={userId} openStudent={openStudent} onOpenStudent={id => setParam('cstudent', id)} />
        : <p className="rounded-lg bg-muted/50 px-3 py-2 text-xs text-muted-foreground">상담 시간표와 상담 준비 자료는 원장만 봅니다. 담당 학생의 수업 피드백은 이름 없이 집계로만 보입니다.</p>}
      <ClassFeedbackSummary year={year} period={period} isAdmin={isAdmin} />
      {isAdmin && <AdmissionReferencePanel />}
    </div>
  );
}

function AdminCounsel({ year, period, userId, openStudent, onOpenStudent }: { year: number; period: string; userId: string | null; openStudent: string | null; onOpenStudent: (id: string | null) => void }) {
  const qc = useQueryClient();
  const key = ['exam-counsel', year, period];
  const q = useQuery({
    queryKey: key,
    queryFn: async () => {
      const [slotsR, noTimeR, coursesR, resultsR, adminsR] = await Promise.all([
        db.from('exam_counsel_slots').select('id, slot_date, start_time, end_time, is_open, teacher_id').eq('exam_year', year).eq('exam_period', period).order('slot_date').order('start_time'),
        db.from('exam_counsel_no_time').select('student_id, note').eq('exam_year', year).eq('exam_period', period),
        db.from('student_courses').select('student_id, is_active, course_policies!inner(subject), students!inner(id, name, school, grade, school_level, grade_year, enrollment_status)').eq('course_policies.subject', '수학').in('students.enrollment_status', ['재학', '재등원']),
        db.from('student_exam_results').select('id, student_id, subject, exam_year, exam_period, exam_type').eq('exam_year', year),
        db.from('user_roles').select('user_id').eq('role', 'admin'),
      ]);
      for (const r of [slotsR, noTimeR, coursesR, resultsR]) if (r.error) throw r.error;
      const slots = (slotsR.data || []) as Slot[];
      const bookR = slots.length ? await db.from('exam_counsel_bookings').select('id, slot_id, student_id, subject, topics, topic_note').in('slot_id', slots.map(s => s.id)).is('cancelled_at', null) : { data: [] };
      if (bookR.error) throw bookR.error;
      const students = new Map<string, Student>();
      for (const c of (coursesR.data || []) as Array<{ is_active: boolean | null; students: Student }>) if (c.is_active !== false) students.set(c.students.id, c.students);
      const mathResults = ((resultsR.data || []) as Array<{ id: string; student_id: string; subject: string; exam_year: number; exam_period: string; exam_type: string }>).filter(r => isCounselSubject(r.subject) && cycleKeyOf(r)?.period === period);
      const ids = mathResults.map(r => r.id);
      const anR = ids.length ? await db.from('exam_student_analyses').select('result_id, student_submitted_at, student_retro, retro_redo_requested_at, student_review_method').in('result_id', ids) : { data: [] };
      const anBy = new Map<string, { student_submitted_at: string | null; student_retro: unknown; retro_redo_requested_at: string | null; student_review_method: string | null }>(((anR.data || []) as Array<{ result_id: string; student_submitted_at: string | null; student_retro: unknown; retro_redo_requested_at: string | null; student_review_method: string | null }>).map(a => [a.result_id, a]));
      const prep = new Map<string, Prep>();
      for (const r of mathResults) {
        const a = anBy.get(r.id); const cur: Prep = prep.get(r.student_id) || { submitted: false, redo: false, method: null };
        prep.set(r.student_id, { submitted: cur.submitted || (!!a?.student_submitted_at && !!a?.student_retro), redo: cur.redo || (!!a?.retro_redo_requested_at && !a?.student_submitted_at), method: a?.student_review_method || cur.method || (a?.student_submitted_at ? 'paper' : null) });
      }
      const bookings = (bookR.data || []) as Booking[];
      const extraIds = [...new Set([...bookings.map(b => b.student_id), ...((noTimeR.data || []) as Array<{ student_id: string }>).map(n => n.student_id)])].filter(id => !students.has(id));
      if (extraIds.length) { const { data } = await db.from('students').select('id, name, school, grade, school_level, grade_year, enrollment_status').in('id', extraIds); for (const s of (data || []) as Student[]) students.set(s.id, s); }
      const gradeR = await db.from('student_school_grades').select('student_id').in('student_id', [...students.keys()]);
      const upR = await db.from('student_grade_uploads').select('student_id').in('student_id', [...students.keys()]);
      const withGrades = new Set<string>([...(gradeR.data || []), ...(upR.data || [])].map((g: { student_id: string }) => g.student_id));
      const adminIds = ((adminsR.data || []) as Array<{ user_id: string }>).map(a => a.user_id);
      const profR = adminIds.length ? await db.from('profiles').select('id, full_name').in('id', adminIds) : { data: [] };
      const admins = ((profR.data || []) as Array<{ id: string; full_name: string | null }>).map(a => ({ id: a.id, name: a.full_name || '원장' }));
      const rosterIds = new Set([...students.values()].filter(isCounselRosterStudent).map(s => s.id));
      return { slots, bookings, noTime: ((noTimeR.data || []) as Array<{ student_id: string; note: string }>).filter(n => rosterIds.has(n.student_id)), students, prep, withGrades, admins };
    },
  });
  const refresh = () => qc.invalidateQueries({ queryKey: key });

  const [form, setForm] = useState({ date: '', start: '17:00', end: '22:00', minutes: 15, teacher: '' });
  const createSlots = useMutation({
    mutationFn: async () => {
      const times = buildSlotTimes(form.start, form.end, form.minutes);
      const teacher = form.teacher || userId;
      if (!form.date || times.length === 0 || !teacher) throw new Error('날짜와 시작·끝 시각, 한 칸 길이를 확인해 주세요');
      const { error, data } = await db.from('exam_counsel_slots')
        .upsert(times.map(t => ({ exam_year: year, exam_period: period, teacher_id: teacher, slot_date: form.date, start_time: t.start, end_time: t.end, created_by: userId })), { onConflict: 'teacher_id,slot_date,start_time', ignoreDuplicates: true }).select('id');
      if (error) throw error;
      return (data || []).length;
    },
    onSuccess: n => { toast.success(n ? `상담 칸 ${n}개를 열었습니다` : '이미 열려 있는 시간입니다'); refresh(); },
    onError: (e: Error) => toast.error(e.message),
  });
  const act = useMutation({
    mutationFn: async (a: { kind: 'toggle'; slot: Slot } | { kind: 'delete'; slot: Slot } | { kind: 'assign'; slotId: string; studentId: string; fromBookingId?: string } | { kind: 'cancel'; bookingId: string }) => {
      if (a.kind === 'toggle') { const { error } = await db.from('exam_counsel_slots').update({ is_open: !a.slot.is_open }).eq('id', a.slot.id); if (error) throw error; return a.slot.is_open ? '칸을 닫았습니다' : '칸을 다시 열었습니다'; }
      if (a.kind === 'delete') {
        const { error } = await db.from('exam_counsel_slots').delete().eq('id', a.slot.id);
        if (!error) return '칸을 지웠습니다';
        // 예전에 신청 기록이 있던 칸은 지우지 않고 닫아 둔다
        const { error: e2 } = await db.from('exam_counsel_slots').update({ is_open: false }).eq('id', a.slot.id); if (e2) throw e2;
        return '신청 기록이 남아 있어 지우지 않고 닫았습니다';
      }
      if (a.kind === 'cancel') { const { error } = await db.from('exam_counsel_bookings').update({ cancelled_at: new Date().toISOString() }).eq('id', a.bookingId); if (error) throw error; return '신청을 취소했습니다'; }
      // 한 칸에 한 명: 새 칸을 먼저 잡고, 잡힌 뒤에 이전 신청을 정리한다
      const { error } = await db.from('exam_counsel_bookings').insert({ slot_id: a.slotId, student_id: a.studentId, subject: '수학', booked_by: userId });
      if (error) throw new Error(error.code === '23505' ? '이미 다른 학생이 신청한 칸입니다' : error.message);
      const others = (q.data?.bookings || []).filter(b => b.student_id === a.studentId && b.slot_id !== a.slotId).map(b => b.id);
      if (others.length) { const { error: e2 } = await db.from('exam_counsel_bookings').update({ cancelled_at: new Date().toISOString() }).in('id', others); if (e2) throw e2; }
      await db.from('exam_counsel_no_time').delete().eq('student_id', a.studentId).eq('exam_year', year).eq('exam_period', period);
      return a.fromBookingId ? '다른 칸으로 옮겼습니다' : '칸에 넣었습니다';
    },
    onSuccess: msg => { toast.success(msg); refresh(); },
    onError: (e: Error) => { toast.error(e.message); refresh(); },
  });

  if (q.isLoading) return <Skeleton className="h-64 rounded-xl" />;
  if (q.isError || !q.data) return <p className="rounded-lg border border-destructive/40 px-3 py-3 text-sm text-destructive">상담 현황을 불러오지 못했습니다. 새로고침해 주세요.</p>;
  const d = q.data;
  const bySlot = new Map(d.bookings.map(b => [b.slot_id, b]));
  const booked = new Set(d.bookings.map(b => b.student_id));
  const noTimeIds = new Set(d.noTime.map(n => n.student_id));
  const all = [...d.students.values()].filter(isCounselRosterStudent).sort((a, b) => a.name.localeCompare(b.name, 'ko'));
  const unbooked = all.filter(s => !booked.has(s.id) && !noTimeIds.has(s.id));
  const assignable = all.filter(s => !booked.has(s.id));
  const freeSlots = d.slots.filter(s => !bySlot.has(s.id));
  const dates = [...new Set(d.slots.map(s => s.slot_date))];
  const name = (id: string) => d.students.get(id)?.name || '학생';
  const prepBadge = (id: string) => { const p = d.prep.get(id); return p?.redo ? <Badge variant="outline" className="border-amber-500 text-amber-600">다시 적는 중</Badge> : p?.submitted ? <Badge variant="outline" className="border-emerald-500 text-emerald-600">제출</Badge> : <Badge variant="outline" className="text-muted-foreground">미제출</Badge>; };

  return (
    <>
      <Card>
        <CardHeader className="pb-3"><CardTitle className="flex items-center gap-2 text-base"><CalendarPlus className="h-4 w-4" />상담 시간 열기</CardTitle></CardHeader>
        <CardContent>
          <form className="flex flex-wrap items-end gap-3" onSubmit={e => { e.preventDefault(); createSlots.mutate(); }}>
            <div className="space-y-1"><Label htmlFor="slot-date" className="text-xs">날짜</Label><Input id="slot-date" type="date" required value={form.date} onChange={e => setForm(f => ({ ...f, date: e.target.value }))} className="h-9 w-40" /></div>
            <div className="space-y-1"><Label htmlFor="slot-start" className="text-xs">시작</Label><Input id="slot-start" type="time" required value={form.start} onChange={e => setForm(f => ({ ...f, start: e.target.value }))} className="h-9 w-28" /></div>
            <div className="space-y-1"><Label htmlFor="slot-end" className="text-xs">끝</Label><Input id="slot-end" type="time" required value={form.end} onChange={e => setForm(f => ({ ...f, end: e.target.value }))} className="h-9 w-28" /></div>
            <div className="space-y-1"><Label htmlFor="slot-min" className="text-xs">한 칸 길이(분)</Label><Input id="slot-min" type="number" min={5} max={120} step={5} value={form.minutes} onChange={e => setForm(f => ({ ...f, minutes: Number(e.target.value) }))} className="h-9 w-24" /></div>
            <div className="space-y-1"><Label htmlFor="slot-teacher" className="text-xs">담당 선생님</Label>
              <select id="slot-teacher" value={form.teacher || userId || ''} onChange={e => setForm(f => ({ ...f, teacher: e.target.value }))} className={cn(selectCls, 'h-9')}>{d.admins.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}</select></div>
            <Button type="submit" className="h-9" disabled={createSlots.isPending}>{createSlots.isPending && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}칸 만들기{form.date && ` (${buildSlotTimes(form.start, form.end, form.minutes).length}칸)`}</Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-3"><CardTitle className="text-base">신청 현황 <span className="ml-2 text-xs font-normal text-muted-foreground">전체 {d.slots.length}칸 · 신청 {d.bookings.length}명 · 현재 고1·고2 수학 재원생 {all.length}명</span></CardTitle></CardHeader>
        <CardContent className="space-y-5">
          {dates.length === 0 && <p className="text-sm text-muted-foreground">이 회차에 열어 둔 상담 칸이 없습니다. 위에서 시간을 열어 주세요.</p>}
          {dates.map(date => (
            <div key={date}>
              <p className="mb-1.5 text-sm font-semibold">{dayLabel(date)} <span className="text-xs font-normal text-muted-foreground">{d.slots.filter(s => s.slot_date === date && bySlot.has(s.id)).length}/{d.slots.filter(s => s.slot_date === date).length}</span></p>
              <div className="overflow-x-auto rounded-lg border">
                <table className="w-full text-xs">
                  <thead className="bg-muted/50 text-left text-muted-foreground"><tr><th className="px-2 py-1.5 w-24">시각</th><th className="px-2 py-1.5 w-32">학생</th><th className="px-2 py-1.5 w-16">과목</th><th className="px-2 py-1.5">이야기하고 싶은 것</th><th className="px-2 py-1.5 w-40">사전 응답 · 방법</th><th className="px-2 py-1.5 w-64">관리</th></tr></thead>
                  <tbody>
                    {d.slots.filter(s => s.slot_date === date).map(s => { const b = bySlot.get(s.id); const t = `${s.start_time.slice(0, 5)}~${s.end_time.slice(0, 5)}`; return (
                      <tr key={s.id} className={cn('border-t', !s.is_open && !b && 'opacity-50')}>
                        <td className="px-2 py-1.5 tabular-nums">{t}</td>
                        {b ? (<>
                          <td className="px-2 py-1.5"><button type="button" className="inline-flex items-center gap-1 font-medium text-primary underline-offset-2 hover:underline" onClick={() => onOpenStudent(b.student_id)}><UserRound className="h-3.5 w-3.5" />{name(b.student_id)}</button></td>
                          <td className="px-2 py-1.5">{b.subject || '수학'}</td>
                          <td className="px-2 py-1.5">{b.topics.join(', ')}{b.topic_note && <span className="text-muted-foreground"> · {b.topic_note}</span>}</td>
                          <td className="px-2 py-1.5"><span className="inline-flex flex-wrap gap-1">{prepBadge(b.student_id)}<ReviewMethodChip method={d.prep.get(b.student_id)?.method} />{d.withGrades.has(b.student_id) && <Badge variant="outline" className="border-sky-500 text-sky-600">성적 올림</Badge>}</span></td>
                          <td className="px-2 py-1.5"><span className="flex flex-wrap items-center gap-1.5">
                            <select aria-label={`${name(b.student_id)} 다른 칸으로 옮기기`} value="" disabled={act.isPending} onChange={e => e.target.value && act.mutate({ kind: 'assign', slotId: e.target.value, studentId: b.student_id, fromBookingId: b.id })} className={selectCls}>
                              <option value="">옮기기</option>{freeSlots.map(f => <option key={f.id} value={f.id}>{dayLabel(f.slot_date)} {f.start_time.slice(0, 5)}</option>)}</select>
                            <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" disabled={act.isPending} onClick={() => { if (confirm(`${name(b.student_id)} 학생의 신청을 취소할까요?`)) act.mutate({ kind: 'cancel', bookingId: b.id }); }}>신청 취소</Button>
                          </span></td>
                        </>) : (<>
                          <td className="px-2 py-1.5 text-muted-foreground" colSpan={4}>{s.is_open ? '신청 가능' : '닫아 둔 칸'}</td>
                          <td className="px-2 py-1.5"><span className="flex flex-wrap items-center gap-1.5">
                            <select aria-label={`${dayLabel(date)} ${t} 칸에 학생 넣기`} value="" disabled={act.isPending} onChange={e => e.target.value && act.mutate({ kind: 'assign', slotId: s.id, studentId: e.target.value })} className={selectCls}>
                              <option value="">학생 넣기</option>{assignable.map(st => <option key={st.id} value={st.id}>{st.name}</option>)}</select>
                            <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" disabled={act.isPending} onClick={() => act.mutate({ kind: 'toggle', slot: s })}>{s.is_open ? <><Lock className="mr-1 h-3 w-3" />닫기</> : <><LockOpen className="mr-1 h-3 w-3" />열기</>}</Button>
                            <Button size="sm" variant="ghost" className="h-7 px-2 text-xs text-destructive" disabled={act.isPending} aria-label={`${dayLabel(date)} ${t} 칸 지우기`} onClick={() => act.mutate({ kind: 'delete', slot: s })}><Trash2 className="h-3 w-3" /></Button>
                          </span></td>
                        </>)}
                      </tr>); })}
                  </tbody>
                </table>
              </div>
            </div>
          ))}

          <div className="grid gap-4 md:grid-cols-2">
            <div>
              <p className="mb-1.5 text-sm font-semibold">맞는 시간이 없다고 한 학생 <span className="text-xs font-normal text-muted-foreground">{d.noTime.length}명</span></p>
              {d.noTime.length === 0 ? <p className="text-xs text-muted-foreground">없습니다.</p> : (
                <ul className="space-y-1 text-xs">{d.noTime.map(n => <li key={n.student_id} className="rounded-md border border-amber-500/40 px-2 py-1.5"><button type="button" className="font-medium text-primary hover:underline" onClick={() => onOpenStudent(n.student_id)}>{name(n.student_id)}</button> <span className="text-muted-foreground">가능한 시간: {n.note}</span></li>)}</ul>)}
            </div>
            <div>
              <p className="mb-1.5 text-sm font-semibold">아직 신청하지 않은 학생 <span className="text-xs font-normal text-muted-foreground">{unbooked.length}명</span></p>
              {unbooked.length === 0 ? <p className="text-xs text-muted-foreground">모두 신청했습니다.</p> : (
                <div className="flex flex-wrap gap-1.5">{unbooked.map(s => (
                  <button key={s.id} type="button" onClick={() => onOpenStudent(s.id)} className="inline-flex items-center gap-1 rounded-full border px-2 py-1 text-xs hover:bg-muted">
                    {s.name}<span className={cn('h-1.5 w-1.5 rounded-full', d.prep.get(s.id)?.submitted ? 'bg-emerald-500' : d.prep.get(s.id)?.redo ? 'bg-amber-500' : 'bg-muted-foreground/40')} title={d.prep.get(s.id)?.submitted ? '돌아보기 제출' : '돌아보기 미제출'} />
                  </button>))}</div>)}
              <p className="mt-1.5 text-[11px] text-muted-foreground">초록 점 = 돌아보기 제출, 회색 점 = 미제출. 이름을 누르면 상담 준비 한 장이 열립니다.</p>
            </div>
          </div>
        </CardContent>
      </Card>

      {openStudent && <CounselPrepSheet key={openStudent} studentId={openStudent} year={year} period={period} booking={d.bookings.find(b => b.student_id === openStudent) || null} onClose={() => onOpenStudent(null)} onChanged={refresh} />}
    </>
  );
}

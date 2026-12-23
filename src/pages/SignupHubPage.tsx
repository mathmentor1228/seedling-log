// SIGNUP-HUB-V1: 신청·임시 배정 — 날짜를 고르면 그날 선착순 시간대·정원·신청자·직접 추가,
// 강의실 임시 배정, 오늘 반 명단 얹기, 자습·특강 신청이 한 화면에 보인다. (기존 표·저장 방식 그대로)
import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { ProtectedRoute } from '@/components/ProtectedRoute';
import { useAuth } from '@/lib/auth';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { toast } from 'sonner';
import {
  CalendarPlus, CheckCircle2, ChevronLeft, ChevronRight, Copy, DoorOpen, Loader2, Plus, Trash2, UserPlus, Users, X,
} from 'lucide-react';
import {
  autoMatchStudent, dateLabel, dayOfWeek, directAddCheck, isDateStr, roomSpan, seatsLeft, shiftDate, signupTimeError, timeOptions, todayKst,
} from '@/lib/signupHub';
import { confirmSignupSlot } from '@/lib/signupConfirm';

const db = supabase as any;
const SUBJECTS = ['수학', '영어', '국어', '과학'] as const;
const ROOMS = [
  { id: 'general', label: '일반강의실' },
  { id: 'room10', label: '10강의실' },
  { id: 'glass', label: '유리문강의실' },
];
const TIMES = timeOptions('09:00', '22:00');
const NEW_EVENT = '__new__';
const NONE = '__none__';
const hhmm = (t?: string | null) => (t ? t.slice(0, 5) : '');

interface Student { id: string; name: string; grade: string | null; enrollment_status: string | null }
interface Entry { id: string; slot_id: string; student_name: string; grade: string | null; phone: string | null; memo: string | null; student_id: string | null; confirmed_at: string | null }
interface EventRow { id: string; title: string; subject: string | null; teacher_id: string | null; share_token: string; is_open: boolean }
interface Slot { id: string; event_id: string; slot_date: string; start_time: string; end_time: string | null; capacity: number; note: string | null; confirmed_at: string | null; entries: Entry[]; event: EventRow | null }

function must<T>(res: { data: T | null; error: any }): T {
  if (res.error) throw res.error;
  return (res.data ?? ([] as unknown as T));
}

/** 이름으로 찾아 한 명을 고르는 작은 목록 */
function StudentSearch({ students, onPick, exclude, placeholder }: {
  students: Student[]; onPick: (s: Student) => void; exclude?: Set<string>; placeholder?: string;
}) {
  const [q, setQ] = useState('');
  const hits = useMemo(() => {
    const t = q.trim();
    if (!t) return [];
    return students.filter(s => s.name.includes(t) && !exclude?.has(s.id)).slice(0, 8);
  }, [q, students, exclude]);
  return (
    <div className="space-y-1">
      <Input value={q} onChange={e => setQ(e.target.value)} placeholder={placeholder || '학생 이름 검색'} className="h-8 text-xs" aria-label={placeholder || '학생 이름 검색'} />
      {q.trim() && (
        <div className="border rounded-md max-h-40 overflow-auto">
          {hits.length === 0 ? <p className="p-2 text-xs text-muted-foreground">맞는 재원생이 없습니다.</p> : hits.map(s => (
            <button key={s.id} type="button" className="w-full text-left px-2 py-1.5 text-xs hover:bg-muted"
              onClick={() => { onPick(s); setQ(''); }}>
              {s.name}{s.grade ? <span className="text-muted-foreground"> ({s.grade})</span> : null}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function SignupHub() {
  const { user, role } = useAuth();
  const isAdmin = role === 'admin';
  const qc = useQueryClient();
  const [params, setParams] = useSearchParams();
  const today = todayKst();
  const date = isDateStr(params.get('date')) ? (params.get('date') as string) : today;
  const setDate = (d: string) => setParams(prev => { const n = new URLSearchParams(prev); n.set('date', d); return n; });

  const [matches, setMatches] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [addingTo, setAddingTo] = useState<string | null>(null);
  const [timeEdit, setTimeEdit] = useState<{ id: string; start: string; end: string } | null>(null);
  const [slotForm, setSlotForm] = useState({ eventId: '', title: '', subject: '수학', start: '', end: '', capacity: '5', note: '' });
  const [roomForm, setRoomForm] = useState<{ room: string; start: string; end: string; picked: Student[] }>({ room: 'general', start: '', end: '', picked: [] });

  const studentsQ = useQuery({
    queryKey: ['signup-hub', 'students'],
    queryFn: async () => must<Student[]>(await db.from('students').select('id, name, grade, enrollment_status').order('name')),
  });
  const students = studentsQ.data || [];
  const active = useMemo(() => students.filter(s => ['재학', '재등원'].includes(s.enrollment_status || '')), [students]);

  const eventsQ = useQuery({
    queryKey: ['signup-hub', 'events'],
    queryFn: async () => must<EventRow[]>(await db.from('signup_events').select('id, title, subject, teacher_id, share_token, is_open').order('created_at', { ascending: false })),
  });
  const events = eventsQ.data || [];

  const slotsQ = useQuery({
    queryKey: ['signup-hub', 'slots', date],
    queryFn: async (): Promise<Slot[]> => {
      const slots = must<any[]>(await db.from('signup_slots').select('*').eq('slot_date', date).eq('is_active', true).order('start_time'));
      if (slots.length === 0) return [];
      const [entries, evs] = await Promise.all([
        db.from('signup_entries').select('*').in('slot_id', slots.map(s => s.id)).order('created_at').then(must<Entry[]>),
        db.from('signup_events').select('id, title, subject, teacher_id, share_token, is_open').in('id', [...new Set(slots.map(s => s.event_id))]).then(must<EventRow[]>),
      ]);
      return slots.map(s => ({ ...s, entries: entries.filter(e => e.slot_id === s.id), event: evs.find(e => e.id === s.event_id) || null }));
    },
  });
  const slots = slotsQ.data || [];

  const roomsQ = useQuery({
    queryKey: ['signup-hub', 'rooms', date],
    queryFn: async () => must<any[]>(await db.from('room_assignments').select('id, room, slot_start, slot_end, student_names, memo, teacher_id')
      .eq('assigned_date', date).eq('is_fixed', false).order('slot_start')),
  });

  const surveyQ = useQuery({
    queryKey: ['signup-hub', 'survey', date],
    queryFn: async () => must<any[]>(await db.from('autonomous_study_surveys').select('id, student_name, grade, start_time, end_time, is_test')
      .eq('survey_date', date).order('start_time')),
  });
  const survey = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const r of (surveyQ.data || []).filter(r => !r.is_test)) {
      const k = `${hhmm(r.start_time)}~${hhmm(r.end_time)}`;
      const name = `${r.student_name}(${r.grade})`;
      if (!map.has(k)) map.set(k, []);
      if (!map.get(k)!.includes(name)) map.get(k)!.push(name);
    }
    return [...map.entries()];
  }, [surveyQ.data]);

  const intensiveQ = useQuery({
    queryKey: ['signup-hub', 'intensive', date],
    enabled: isAdmin,
    queryFn: async () => {
      const from = new Date(`${date}T00:00:00+09:00`).toISOString();
      const to = new Date(`${shiftDate(date, 1)}T00:00:00+09:00`).toISOString();
      const [all, day] = await Promise.all([
        db.from('intensive_applications').select('id', { count: 'exact', head: true }),
        db.from('intensive_applications').select('id', { count: 'exact', head: true }).gte('created_at', from).lt('created_at', to),
      ]);
      if (all.error) throw all.error;
      if (day.error) throw day.error;
      return { all: all.count || 0, day: day.count || 0 };
    },
  });

  const designsQ = useQuery({
    queryKey: ['signup-hub', 'designs'],
    enabled: date === today,
    queryFn: async () => must<any[]>(await db.from('plan_designs').select('id, title, rhythm').eq('status', 'active').order('title')),
  });
  const todayDesigns = useMemo(() => {
    const dow = String(new Date(`${date}T00:00:00Z`).getUTCDay());
    return (designsQ.data || []).filter(d => Object.keys(d.rhythm || {}).includes(dow));
  }, [designsQ.data, date]);

  const matchOf = (en: Entry) => matches[en.id] ?? en.student_id ?? autoMatchStudent(en.student_name, students) ?? '';
  const refresh = (key: string) => qc.invalidateQueries({ queryKey: ['signup-hub', key] });

  const timeMutation = useMutation({
    mutationFn: async ({ slot, start, end }: { slot: Slot; start: string; end: string }) => {
      const error = signupTimeError(start, end);
      if (error) throw new Error(error);
      let query = db.from('signup_slots').update({ start_time: start, end_time: end || null })
        .eq('id', slot.id).eq('start_time', slot.start_time);
      query = slot.end_time === null ? query.is('end_time', null) : query.eq('end_time', slot.end_time);
      const result = await query.select('id');
      if (result.error) throw result.error;
      if (!result.data?.length) throw new Error('시간대가 이미 변경되었거나 수정 권한이 없습니다. 새로고침 후 다시 확인해 주세요.');
    },
    onSuccess: () => {
      setTimeEdit(null);
      toast.success('신청 시간대를 변경했습니다.');
      refresh('slots');
      qc.invalidateQueries({ queryKey: ['signup_slots'] });
    },
    onError: (error: Error) => { toast.error('시간 변경 실패: ' + error.message); refresh('slots'); },
  });

  async function addSlot() {
    if (!slotForm.start) { toast.error('시작 시간을 골라 주세요.'); return; }
    if (slotForm.end && roomSpan(slotForm.start, slotForm.end) === null) { toast.error('끝 시간은 시작 시간보다 늦어야 합니다.'); return; }
    let eventId = slotForm.eventId;
    setBusy('slot');
    if (!eventId || eventId === NEW_EVENT) {
      if (slotForm.title.trim().length < 2) { setBusy(null); toast.error('새 신청의 제목을 입력해 주세요.'); return; }
      const res = await db.from('signup_events').insert({
        title: slotForm.title.trim(), subject: slotForm.subject, teacher_id: user?.id || null, created_by: user?.id || null,
      }).select('id').single();
      if (res.error) { setBusy(null); toast.error('개설 실패: ' + res.error.message); return; }
      eventId = res.data.id;
    }
    const { error } = await db.from('signup_slots').insert({
      event_id: eventId, slot_date: date, start_time: slotForm.start, end_time: slotForm.end || null,
      capacity: Math.max(1, parseInt(slotForm.capacity || '1', 10) || 1), note: slotForm.note.trim() || null,
    });
    setBusy(null);
    if (error) { toast.error('시간대 추가 실패: ' + error.message); refresh('events'); return; }
    toast.success('시간대를 추가했습니다.');
    setSlotForm(f => ({ ...f, eventId, title: '', start: '', end: '', note: '' }));
    refresh('events'); refresh('slots');
  }

  async function directAdd(slot: Slot, s: Student) {
    // 방금 들어온 링크 신청까지 반영해 정원을 다시 센다
    const fresh = await db.from('signup_entries').select('student_id, student_name').eq('slot_id', slot.id);
    if (fresh.error) { toast.error('신청 현황을 확인하지 못해 추가하지 않았습니다.'); return; }
    const check = directAddCheck({ capacity: slot.capacity, entries: fresh.data || [] }, s);
    if (check.ok === false) {
      toast.error(check.reason === 'full' ? '정원이 찼습니다. 정원을 늘린 뒤 추가해 주세요.' : `${s.name} 학생은 이미 이 시간대에 있습니다.`);
      refresh('slots');
      return;
    }
    const { error } = await db.from('signup_entries').insert({
      slot_id: slot.id, student_id: s.id, student_name: s.name, grade: s.grade, memo: '직접 추가',
    });
    if (error) { toast.error('추가 실패: ' + error.message); return; }
    toast.success(`${s.name} 학생을 추가했습니다.`);
    setAddingTo(null);
    refresh('slots');
  }

  async function removeEntry(en: Entry) {
    if (!window.confirm(`${en.student_name} 신청을 이 시간대에서 뺄까요?${en.confirmed_at ? '\n이미 만들어진 수업일지는 그대로 남습니다.' : ''}`)) return;
    const { error } = await db.from('signup_entries').delete().eq('id', en.id);
    if (error) { toast.error('삭제 실패: ' + error.message); return; }
    refresh('slots');
  }

  async function changeCapacity(slot: Slot, delta: number) {
    const next = slot.capacity + delta;
    if (next < Math.max(1, slot.entries.length)) { toast.error('신청 인원보다 적게 줄일 수 없습니다.'); return; }
    const { error } = await db.from('signup_slots').update({ capacity: next }).eq('id', slot.id);
    if (error) { toast.error('정원 변경 실패: ' + error.message); return; }
    refresh('slots');
  }

  async function removeSlot(slot: Slot) {
    if (!window.confirm(`${hhmm(slot.start_time)} 시간대와 신청 ${slot.entries.length}건을 삭제할까요?`)) return;
    const { error } = await db.from('signup_slots').delete().eq('id', slot.id);
    if (error) { toast.error('삭제 실패: ' + error.message); return; }
    refresh('slots');
  }

  async function confirmSlot(slot: Slot) {
    if (!slot.event) return;
    setBusy(slot.id);
    const m: Record<string, string> = {};
    slot.entries.forEach(en => { m[en.id] = matchOf(en); });
    const res = await confirmSignupSlot(slot.event, slot, slot.entries, m, user?.id || null);
    setBusy(null);
    if (res.ok === false) {
      if (res.reason === 'none') toast.info('이미 모두 확정되었습니다.');
      else if (res.reason === 'unmatched') toast.error(`재원생 연결이 안 된 신청자가 있습니다: ${(res.names || []).join(', ')}`);
      else toast.error('담당 선생님이 지정되지 않았습니다.');
      return;
    }
    toast.success(`${res.count}명 확정 · ${dateLabel(date)} 수업일지를 만들었습니다.`);
    refresh('slots');
  }

  function copyLink(token: string) {
    navigator.clipboard.writeText(`${window.location.origin}/class-signup?token=${token}`);
    toast.success('신청 링크를 복사했습니다.');
  }

  async function addRoom() {
    const span = roomSpan(roomForm.start, roomForm.end);
    if (roomForm.picked.length === 0) { toast.error('학생을 한 명 이상 골라 주세요.'); return; }
    if (span === null) { toast.error('끝 시간은 시작 시간보다 늦어야 합니다.'); return; }
    setBusy('room');
    const { error } = await db.from('room_assignments').insert({
      room: roomForm.room, slot_start: roomForm.start, slot_end: roomForm.end,
      student_ids: roomForm.picked.map(s => s.id), student_names: roomForm.picked.map(s => s.name),
      span, teacher_id: user?.id || null, is_fixed: false, day: dayOfWeek(date), assigned_date: date,
    });
    setBusy(null);
    if (error) { toast.error('배정 실패: ' + error.message); return; }
    toast.success('강의실 임시 배정을 저장했습니다.');
    setRoomForm(f => ({ ...f, start: '', end: '', picked: [] }));
    refresh('rooms');
  }

  async function removeRoom(id: string) {
    if (!window.confirm('이 임시 배정을 삭제할까요?')) return;
    const { error } = await db.from('room_assignments').delete().eq('id', id).eq('is_fixed', false);
    if (error) { toast.error('삭제 실패: ' + error.message); return; }
    refresh('rooms');
  }

  const loadError = (q: { isError: boolean }) => q.isError
    ? <p className="text-sm text-destructive">불러오지 못했습니다. 새로고침 후 다시 확인해 주세요.</p> : null;
  const spinner = <div className="flex justify-center py-4"><Loader2 className="w-5 h-5 animate-spin text-muted-foreground" /></div>;

  return (
    <div className="p-4 md:p-6 space-y-5 max-w-4xl mx-auto">
      <div>
        <h1 className="text-xl font-bold flex items-center gap-2"><CalendarPlus className="w-5 h-5" /> 신청·임시 배정</h1>
        <p className="text-sm text-muted-foreground mt-1">날짜를 고르면 그날의 선착순 신청, 직접 추가, 강의실 임시 배정, 자습·특강 신청을 한 번에 봅니다.</p>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" size="icon" aria-label="전날" onClick={() => setDate(shiftDate(date, -1))}><ChevronLeft className="w-4 h-4" /></Button>
        <Input type="date" aria-label="날짜" value={date} onChange={e => isDateStr(e.target.value) && setDate(e.target.value)} className="w-44" />
        <Button variant="outline" size="icon" aria-label="다음날" onClick={() => setDate(shiftDate(date, 1))}><ChevronRight className="w-4 h-4" /></Button>
        {date !== today && <Button variant="ghost" size="sm" onClick={() => setDate(today)}>오늘</Button>}
        <span className="text-sm font-medium ml-1">{dateLabel(date)}{date === today ? ' · 오늘' : ''}</span>
      </div>

      {/* 1. 선착순 신청 */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between gap-2">
            <CardTitle className="text-base flex items-center gap-2"><Users className="w-4 h-4" /> 선착순 신청 시간대</CardTitle>
            <Button asChild variant="ghost" size="sm" className="text-xs"><Link to="/admin/class-signups">전체 신청 목록·안내문</Link></Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          {slotsQ.isLoading ? spinner : loadError(slotsQ) || (slots.length === 0 && <p className="text-sm text-muted-foreground">이 날짜에 열린 시간대가 없습니다. 아래에서 바로 추가할 수 있어요.</p>)}
          {slots.map(slot => {
            const pending = slot.entries.filter(en => !en.confirmed_at).length;
            const left = seatsLeft(slot);
            const inSlot = new Set(slot.entries.map(e => e.student_id).filter(Boolean) as string[]);
            return (
              <div key={slot.id} className="p-3 rounded-lg border space-y-2" data-testid="hub-slot">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-sm font-semibold">{hhmm(slot.start_time)}{slot.end_time ? `–${hhmm(slot.end_time)}` : ''} · {slot.event?.title || '신청'}</div>
                    <div className="text-xs text-muted-foreground">
                      {[slot.event?.subject, slot.event && !slot.event.is_open ? '링크 접수 마감' : null, slot.note].filter(Boolean).join(' · ')}
                    </div>
                  </div>
                  <div className="flex items-center gap-1">
                    <Button size="sm" variant="outline" className="h-7 text-xs" disabled={timeMutation.isPending}
                      onClick={() => setTimeEdit({ id: slot.id, start: hhmm(slot.start_time), end: hhmm(slot.end_time) })}>시간 변경</Button>
                    <Button size="icon" variant="ghost" className="h-7 w-7" aria-label="정원 줄이기" onClick={() => changeCapacity(slot, -1)}>−</Button>
                    <Badge variant={left === 0 ? 'destructive' : 'secondary'} className="text-xs">{slot.entries.length}/{slot.capacity}명{left === 0 ? ' · 마감' : ''}</Badge>
                    <Button size="icon" variant="ghost" className="h-7 w-7" aria-label="정원 늘리기" onClick={() => changeCapacity(slot, 1)}>+</Button>
                    {slot.event && <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => copyLink(slot.event!.share_token)}><Copy className="w-3 h-3 mr-1" />링크</Button>}
                    <Button size="icon" variant="ghost" className="h-7 w-7" aria-label="시간대 삭제" onClick={() => removeSlot(slot)}><Trash2 className="w-3 h-3" /></Button>
                  </div>
                </div>

                {timeEdit?.id === slot.id && (
                  <div className="rounded-md bg-muted/50 p-3 space-y-2">
                    <div className="flex flex-wrap items-end gap-2">
                      <div className="space-y-1">
                        <Label htmlFor={`time-start-${slot.id}`} className="text-xs">변경할 시작 시간</Label>
                        <Input id={`time-start-${slot.id}`} type="time" value={timeEdit.start} className="h-8 w-36"
                          disabled={timeMutation.isPending} onChange={e => setTimeEdit({ ...timeEdit, start: e.target.value })} />
                      </div>
                      <div className="space-y-1">
                        <Label htmlFor={`time-end-${slot.id}`} className="text-xs">변경할 끝 시간 (선택)</Label>
                        <Input id={`time-end-${slot.id}`} type="time" value={timeEdit.end} className="h-8 w-36"
                          disabled={timeMutation.isPending} onChange={e => setTimeEdit({ ...timeEdit, end: e.target.value })} />
                      </div>
                      <Button size="sm" disabled={timeMutation.isPending} onClick={() => timeMutation.mutate({ slot, start: timeEdit.start, end: timeEdit.end })}>
                        {timeMutation.isPending ? '저장 중…' : '시간 저장'}
                      </Button>
                      <Button size="sm" variant="ghost" disabled={timeMutation.isPending} onClick={() => setTimeEdit(null)}>취소</Button>
                    </div>
                    <p className="text-xs text-muted-foreground">신청자와 정원은 그대로 유지되며, 신청 링크에도 변경된 시간이 표시됩니다.</p>
                    {(slot.confirmed_at || slot.entries.some(en => en.confirmed_at)) && (
                      <p className="text-xs text-destructive">이미 생성된 수업일지의 시간은 바뀌지 않습니다. 수업일지는 별도로 확인해 주세요.</p>
                    )}
                  </div>
                )}

                {slot.entries.map((en, i) => (
                  <div key={en.id} className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="w-4 text-muted-foreground">{i + 1}</span>
                    <span className="font-medium">{en.student_name}</span>
                    <span className="text-muted-foreground">{en.grade ? `(${en.grade})` : ''} {en.phone}{en.memo ? ` · ${en.memo}` : ''}</span>
                    <div className="ml-auto flex items-center gap-1">
                      {en.confirmed_at ? (
                        <Badge variant="outline" className="text-[10px]"><CheckCircle2 className="w-3 h-3 mr-1" />확정 · 일지 생성</Badge>
                      ) : (
                        <Select value={matchOf(en) || NONE} onValueChange={v => setMatches(p => ({ ...p, [en.id]: v === NONE ? '' : v }))}>
                          <SelectTrigger className="h-7 w-36 text-xs"><SelectValue placeholder="재원생 연결" /></SelectTrigger>
                          <SelectContent className="max-h-64">
                            <SelectItem value={NONE}>연결 안 함</SelectItem>
                            {students.map(s => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}
                          </SelectContent>
                        </Select>
                      )}
                      <Button size="icon" variant="ghost" className="h-7 w-7" aria-label={`${en.student_name} 빼기`} onClick={() => removeEntry(en)}><X className="w-3 h-3" /></Button>
                    </div>
                  </div>
                ))}

                {addingTo === slot.id && (
                  <StudentSearch students={active} exclude={inSlot} placeholder="직접 추가할 학생 이름" onPick={s => directAdd(slot, s)} />
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <Button size="sm" variant="outline" className="h-7 text-xs" disabled={left === 0}
                    onClick={() => setAddingTo(addingTo === slot.id ? null : slot.id)}>
                    <UserPlus className="w-3 h-3 mr-1" />{left === 0 ? '정원 마감' : addingTo === slot.id ? '닫기' : '직접 추가'}
                  </Button>
                  {slot.entries.length > 0 && (
                    <Button size="sm" className="h-7 text-xs" disabled={pending === 0 || busy === slot.id} onClick={() => confirmSlot(slot)}>
                      {busy === slot.id ? <Loader2 className="w-3 h-3 mr-1 animate-spin" /> : <CheckCircle2 className="w-3 h-3 mr-1" />}
                      확정 ({pending}명) · 수업일지 만들기
                    </Button>
                  )}
                </div>
              </div>
            );
          })}

          <div className="rounded-lg border border-dashed p-3 space-y-2">
            <p className="text-xs font-medium">{dateLabel(date)}에 시간대 추가</p>
            <div className="grid grid-cols-2 md:grid-cols-6 gap-2 items-end">
              <div className="col-span-2 space-y-1">
                <Label className="text-xs">어느 신청에</Label>
                <Select value={slotForm.eventId || NEW_EVENT} onValueChange={v => setSlotForm(f => ({ ...f, eventId: v }))}>
                  <SelectTrigger className="h-9 text-xs" aria-label="어느 신청에"><SelectValue /></SelectTrigger>
                  <SelectContent className="max-h-64">
                    <SelectItem value={NEW_EVENT}>새 신청 만들기</SelectItem>
                    {events.map(e => <SelectItem key={e.id} value={e.id}>{e.title}{e.is_open ? '' : ' (마감)'}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label className="text-xs">시작</Label>
                <Input type="time" aria-label="시작 시간" value={slotForm.start} onChange={e => setSlotForm(f => ({ ...f, start: e.target.value }))} className="h-9" />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">끝</Label>
                <Input type="time" aria-label="끝 시간" value={slotForm.end} onChange={e => setSlotForm(f => ({ ...f, end: e.target.value }))} className="h-9" />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">정원</Label>
                <Input type="number" min={1} aria-label="정원" value={slotForm.capacity} onChange={e => setSlotForm(f => ({ ...f, capacity: e.target.value }))} className="h-9" />
              </div>
              <Button className="h-9" onClick={addSlot} disabled={busy === 'slot'}>
                {busy === 'slot' ? <Loader2 className="w-4 h-4 mr-1 animate-spin" /> : <Plus className="w-4 h-4 mr-1" />}추가
              </Button>
              {(!slotForm.eventId || slotForm.eventId === NEW_EVENT) && (
                <>
                  <div className="col-span-2 md:col-span-4 space-y-1">
                    <Label className="text-xs">새 신청 제목</Label>
                    <Input aria-label="새 신청 제목" value={slotForm.title} onChange={e => setSlotForm(f => ({ ...f, title: e.target.value }))} placeholder="예: 기말대비 클리닉 신청" className="h-9" />
                  </div>
                  <div className="col-span-2 space-y-1">
                    <Label className="text-xs">과목</Label>
                    <Select value={slotForm.subject} onValueChange={v => setSlotForm(f => ({ ...f, subject: v }))}>
                      <SelectTrigger className="h-9 text-xs"><SelectValue /></SelectTrigger>
                      <SelectContent>{SUBJECTS.map(s => <SelectItem key={s} value={s}>{s}</SelectItem>)}</SelectContent>
                    </Select>
                  </div>
                </>
              )}
              <div className="col-span-2 md:col-span-6 space-y-1">
                <Label className="text-xs">세부설명 (선택)</Label>
                <Input aria-label="세부설명" value={slotForm.note} onChange={e => setSlotForm(f => ({ ...f, note: e.target.value }))} placeholder="학년 제한, 준비물 등" className="h-9" />
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* 2. 강의실 임시 배정 */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between gap-2">
            <CardTitle className="text-base flex items-center gap-2"><DoorOpen className="w-4 h-4" /> 강의실 임시 배정 (게릴라 배정)</CardTitle>
            <Button asChild variant="ghost" size="sm" className="text-xs"><Link to="/timetable">강의실 시간표</Link></Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          {roomsQ.isLoading ? spinner : loadError(roomsQ) || ((roomsQ.data || []).length === 0 && <p className="text-sm text-muted-foreground">이 날짜에 임시 배정이 없습니다.</p>)}
          {(roomsQ.data || []).map(r => (
            <div key={r.id} className="flex flex-wrap items-center gap-2 text-sm p-2 rounded-lg border" data-testid="hub-room">
              <span className="font-semibold">{hhmm(r.slot_start)}–{hhmm(r.slot_end)}</span>
              <Badge variant="secondary" className="text-xs">{ROOMS.find(x => x.id === r.room)?.label || r.room}</Badge>
              <span className="text-xs">{(Array.isArray(r.student_names) ? r.student_names : []).join(', ') || '학생 없음'}</span>
              <Button size="icon" variant="ghost" className="h-7 w-7 ml-auto" aria-label="임시 배정 삭제" onClick={() => removeRoom(r.id)}><Trash2 className="w-3 h-3" /></Button>
            </div>
          ))}
          <div className="rounded-lg border border-dashed p-3 space-y-2">
            <p className="text-xs font-medium">{dateLabel(date)}에 임시 배정 추가</p>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-2 items-end">
              <div className="space-y-1">
                <Label className="text-xs">강의실</Label>
                <Select value={roomForm.room} onValueChange={v => setRoomForm(f => ({ ...f, room: v }))}>
                  <SelectTrigger className="h-9 text-xs" aria-label="강의실"><SelectValue /></SelectTrigger>
                  <SelectContent>{ROOMS.map(r => <SelectItem key={r.id} value={r.id}>{r.label}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label className="text-xs">시작</Label>
                <Select value={roomForm.start} onValueChange={v => setRoomForm(f => ({ ...f, start: v }))}>
                  <SelectTrigger className="h-9 text-xs" aria-label="배정 시작"><SelectValue placeholder="선택" /></SelectTrigger>
                  <SelectContent className="max-h-64">{TIMES.slice(0, -1).map(t => <SelectItem key={t} value={t}>{t}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label className="text-xs">끝</Label>
                <Select value={roomForm.end} onValueChange={v => setRoomForm(f => ({ ...f, end: v }))}>
                  <SelectTrigger className="h-9 text-xs" aria-label="배정 끝"><SelectValue placeholder="선택" /></SelectTrigger>
                  <SelectContent className="max-h-64">{TIMES.filter(t => !roomForm.start || t > roomForm.start).map(t => <SelectItem key={t} value={t}>{t}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <Button className="h-9" onClick={addRoom} disabled={busy === 'room'}>
                {busy === 'room' ? <Loader2 className="w-4 h-4 mr-1 animate-spin" /> : <Plus className="w-4 h-4 mr-1" />}배정
              </Button>
            </div>
            {roomForm.picked.length > 0 && (
              <div className="flex flex-wrap gap-1">
                {roomForm.picked.map(s => (
                  <Badge key={s.id} variant="secondary" className="text-xs cursor-pointer" onClick={() => setRoomForm(f => ({ ...f, picked: f.picked.filter(x => x.id !== s.id) }))}>{s.name} ×</Badge>
                ))}
              </div>
            )}
            <StudentSearch students={active} exclude={new Set(roomForm.picked.map(s => s.id))} placeholder="배정할 학생 이름"
              onPick={s => setRoomForm(f => ({ ...f, picked: [...f.picked, s] }))} />
          </div>
        </CardContent>
      </Card>

      {/* 3. 오늘 반 명단에 얹기 */}
      <Card>
        <CardHeader className="pb-3"><CardTitle className="text-base flex items-center gap-2"><UserPlus className="w-4 h-4" /> 반 수업에 얹기 (게릴라 등록)</CardTitle></CardHeader>
        <CardContent className="space-y-2">
          {date !== today ? (
            <p className="text-sm text-muted-foreground">게릴라 등록은 수업 당일, 그 반의 '오늘 수업' 화면에서 합니다. 오늘 날짜로 돌아오면 오늘 수업이 있는 반이 여기에 나옵니다.</p>
          ) : designsQ.isLoading ? spinner : loadError(designsQ) || (todayDesigns.length === 0 ? (
            <p className="text-sm text-muted-foreground">오늘 수업 계획이 잡힌 반이 없습니다.</p>
          ) : (
            <>
              <p className="text-xs text-muted-foreground">반을 누르면 오늘 수업 화면이 열리고, 명단 옆 '게릴라 등록'으로 오늘 온 학생을 얹습니다.</p>
              <div className="flex flex-wrap gap-2">
                {todayDesigns.map(d => (
                  <Button key={d.id} asChild variant="outline" size="sm"><Link to={`/plan/${d.id}/today`}>{d.title || '이름 없는 반'}</Link></Button>
                ))}
              </div>
            </>
          ))}
        </CardContent>
      </Card>

      {/* 4. 자습·특강 신청 */}
      <Card>
        <CardHeader className="pb-3"><CardTitle className="text-base">자율학습·특강 신청</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          <div className="space-y-1">
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm font-medium">자율학습 희망 시간</p>
              <Button asChild variant="ghost" size="sm" className="text-xs"><Link to="/admin/autonomous-study-survey">전체 집계</Link></Button>
            </div>
            {surveyQ.isLoading ? spinner : loadError(surveyQ) || (survey.length === 0 ? (
              <p className="text-sm text-muted-foreground">이 날짜에 접수된 자율학습 희망이 없습니다.</p>
            ) : survey.map(([time, names]) => (
              <div key={time} className="text-xs flex gap-2">
                <span className="font-medium w-24 shrink-0">{time}</span>
                <Badge variant="secondary" className="text-[10px] shrink-0">{names.length}명</Badge>
                <span className="text-muted-foreground">{names.join(', ')}</span>
              </div>
            )))}
          </div>
          {isAdmin && (
            <div className="flex items-center justify-between gap-2 border-t pt-3">
              <p className="text-sm">
                <span className="font-medium">특강 신청</span>{' '}
                {intensiveQ.isLoading ? <span className="text-muted-foreground">불러오는 중…</span>
                  : intensiveQ.isError ? <span className="text-destructive">불러오지 못했습니다.</span>
                  : <span className="text-muted-foreground">이 날 접수 {intensiveQ.data?.day ?? 0}건 · 누적 {intensiveQ.data?.all ?? 0}건</span>}
              </p>
              <Button asChild variant="ghost" size="sm" className="text-xs"><Link to="/admin/intensive-applications">신청서·수업료 합산</Link></Button>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

export default function SignupHubPage() {
  return <ProtectedRoute><SignupHub /></ProtectedRoute>;
}

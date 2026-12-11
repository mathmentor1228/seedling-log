// EXAM-RETRO-COUNSEL-V1 (요청 #42): 4단계 1:1 상담 신청. 회고를 제출해야 시간표가 열린다. 한 칸에 한 명, 다른 학생 이름은 보이지 않는다.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { studentApi, type CounselSlot, type CounselState } from '@/lib/studentApi';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { CalendarClock, Loader2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { toast } from 'sonner';
import { COUNSEL_TOPICS } from '@/lib/examRetro';
import { ChipGroup, COUNSEL_NOTICE } from './MathSteps';

const DOW = ['일', '월', '화', '수', '목', '금', '토'];
export const dayLabel = (d: string) => { const [y, m, day] = d.split('-').map(Number); return `${m}월 ${day}일 (${DOW[new Date(Date.UTC(y, m - 1, day)).getUTCDay()]})`; };

export function CounselStep({ submitted, onChanged }: { submitted: boolean; onChanged?: () => void }) {
  const [loading, setLoading] = useState(true);
  const [state, setState] = useState<(CounselState & { slots: CounselSlot[] }) | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [topics, setTopics] = useState<string[]>([]);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [noTimeOpen, setNoTimeOpen] = useState(false);
  const [noTime, setNoTime] = useState('');

  const load = useCallback(async () => {
    const { data, error } = await studentApi.getExamCounselSlots();
    setLoading(false);
    if (error || !data) { toast.error('상담 시간표를 불러오지 못했어요'); return; }
    setState(data);
    if (data.booking) { setTopics(data.booking.topics); setNote(data.booking.topic_note || ''); }
    if (data.no_time) setNoTime(data.no_time);
  }, []);
  useEffect(() => { if (submitted) void load(); else setLoading(false); }, [submitted, load]);

  const byDate = useMemo(() => {
    const m = new Map<string, CounselSlot[]>();
    for (const s of state?.slots || []) m.set(s.date, [...(m.get(s.date) || []), s]);
    return [...m.entries()];
  }, [state]);
  const booking = state?.booking || null;
  const pickedSlot = state?.slots.find(s => s.id === picked) || null;

  async function book(slotId: string) {
    setBusy(true);
    const { data, error } = await studentApi.bookExamCounsel({ slot_id: slotId, topics, topic_note: note.trim() || null });
    setBusy(false);
    if (error || !data?.success) { toast.error(error || '신청하지 못했어요'); setPicked(null); void load(); return; }
    toast.success(data.changed ? '상담 시간을 바꿨어요' : slotId === booking?.slot_id ? '이야기하고 싶은 것을 저장했어요' : '상담을 신청했어요');
    setPicked(null); await load(); onChanged?.();
  }
  async function cancel() {
    if (!confirm('상담 신청을 취소할까요?')) return;
    setBusy(true);
    const { error } = await studentApi.cancelExamCounsel();
    setBusy(false);
    if (error) { toast.error(error); return; }
    toast.success('신청을 취소했어요'); await load(); onChanged?.();
  }
  async function saveNoTime() {
    setBusy(true);
    const { error } = await studentApi.saveExamCounselNoTime(noTime);
    setBusy(false);
    if (error) { toast.error(error); return; }
    toast.success('선생님께 전달했어요. 시간을 따로 잡아 알려 줄게요'); setNoTimeOpen(false); await load(); onChanged?.();
  }

  if (!submitted) return <p className="rounded-lg border border-dashed px-3 py-4 text-center text-sm text-muted-foreground">회고를 제출하면 상담 시간을 고를 수 있어요</p>;
  if (loading) return <Skeleton className="h-32 rounded-xl" />;
  if (!state?.cycle || byDate.length === 0) return <p className="rounded-lg bg-muted/50 px-3 py-3 text-sm text-muted-foreground">아직 열린 상담 시간이 없어요. 시간이 열리면 여기서 고를 수 있어요.</p>;

  return (
    <div className="space-y-3">
      <p className="rounded-lg bg-primary/10 px-3 py-2 text-xs text-primary">{COUNSEL_NOTICE}</p>

      {booking && (
        <div className="rounded-xl border border-emerald-300 bg-emerald-50 p-3 text-gray-900">
          <p className="flex items-center gap-1.5 text-sm font-semibold"><CalendarClock className="h-4 w-4 text-emerald-700" />내 상담: {dayLabel(booking.date)} {booking.start}~{booking.end}</p>
          <p className="mt-1 text-xs text-gray-600">{booking.can_change ? '상담 전날 자정까지 시간을 바꾸거나 취소할 수 있어요.' : '이제는 시간을 바꾸려면 선생님께 말해 주세요.'}</p>
          {booking.can_change && <Button size="sm" variant="outline" className="mt-2 h-8 text-xs" disabled={busy} onClick={cancel}>신청 취소</Button>}
        </div>
      )}

      <ChipGroup label="상담에서 이야기하고 싶은 것" options={COUNSEL_TOPICS} value={topics} onChange={v => setTopics(v as string[])} multi />
      <Input value={note} onChange={e => setNote(e.target.value)} maxLength={200} placeholder="한 줄로 더 적어요 (선택)" aria-label="이야기하고 싶은 것 한 줄" className="h-9 text-sm" />
      {booking && <Button size="sm" variant="outline" className="h-8 text-xs" disabled={busy} onClick={() => book(booking.slot_id)}>이야기하고 싶은 것 저장</Button>}

      <div className="space-y-3">
        {byDate.map(([date, slots]) => (
          <div key={date} className="space-y-1.5">
            <p className="text-xs font-semibold">{dayLabel(date)}</p>
            <div className="grid grid-cols-4 gap-1.5">
              {slots.map(s => (
                <button key={s.id} type="button" disabled={busy || s.state === 'full' || (s.state === 'open' && !!booking && !booking.can_change)}
                  aria-label={`${dayLabel(s.date)} ${s.start} ${s.state === 'mine' ? '내 신청' : s.state === 'full' ? '마감' : '신청 가능'}`}
                  onClick={() => s.state === 'open' && setPicked(s.id)}
                  className={cn('rounded-md border py-1.5 text-center text-xs tabular-nums leading-tight',
                    s.state === 'mine' ? 'border-emerald-500 bg-emerald-500 text-white font-semibold'
                      : s.state === 'full' ? 'bg-muted text-muted-foreground line-through'
                      : picked === s.id ? 'border-primary bg-primary text-primary-foreground font-semibold' : 'bg-background')}>
                  {s.start}
                  <span className="block text-[10px] no-underline">{s.state === 'mine' ? '내 신청' : s.state === 'full' ? '마감' : '신청 가능'}</span>
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>

      {pickedSlot && (
        <div className="sticky bottom-2 flex items-center gap-2 rounded-xl border bg-background p-2 shadow-lg">
          <span className="flex-1 text-sm font-medium">{dayLabel(pickedSlot.date)} {pickedSlot.start}</span>
          <Button size="sm" variant="outline" className="h-9" onClick={() => setPicked(null)}>닫기</Button>
          <Button size="sm" className="h-9" disabled={busy} onClick={() => book(pickedSlot.id)}>
            {busy && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}{booking ? '이 시간으로 바꾸기' : '이 시간으로 신청'}
          </Button>
        </div>
      )}

      {!booking && (
        <div className="space-y-2">
          {state.no_time && !noTimeOpen && <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">맞는 시간이 없다고 전달했어요: {state.no_time}</p>}
          {noTimeOpen ? (
            <div className="space-y-2 rounded-lg border p-3">
              <label htmlFor="no-time-note" className="text-xs font-medium">가능한 요일과 시간을 한 줄로 적어요</label>
              <Input id="no-time-note" value={noTime} onChange={e => setNoTime(e.target.value)} maxLength={200} placeholder="예: 목요일 6시 이후, 토요일 오전" className="h-9 text-sm" />
              <div className="flex gap-2"><Button size="sm" variant="outline" className="h-8" onClick={() => setNoTimeOpen(false)}>닫기</Button><Button size="sm" className="h-8" disabled={busy || noTime.trim().length < 2} onClick={saveNoTime}>선생님께 전달</Button></div>
            </div>
          ) : <button type="button" className="text-xs text-primary underline" onClick={() => setNoTimeOpen(true)}>맞는 시간이 없어요</button>}
        </div>
      )}
    </div>
  );
}

import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { Loader2, Plus, StickyNote } from 'lucide-react';
import { toast } from 'sonner';
import { MANUAL_EVENT_TYPES, TUITION_EVENTS_KEY, TUITION_EVENT_TYPES, addTuitionEvent, amountChange, eventDate, filterTuitionEvents, loadStudentTuitionEvents, loadTuitionEventsForMonths, type TuitionEvent, type TuitionEventType } from '@/lib/tuitionEvents';
import { currentTuitionMonth } from './LedgerControls';

const TONE: Record<string, 'default' | 'secondary' | 'destructive' | 'outline'> = { 수납처리: 'default', 청구액변경: 'secondary', 결제취소: 'destructive' };

export function TuitionEventList({ events }: { events: TuitionEvent[] }) {
  return <ul aria-label="원비 기록" className="divide-y divide-border">
    {events.map(e => <li key={e.id} className="space-y-1 py-2.5 text-sm">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="tabular-nums text-muted-foreground">{eventDate(e)}</span>
        <Badge variant={TONE[e.event_type] || 'outline'} className="text-[10px]">{e.event_type}</Badge>
        <span className="text-xs text-muted-foreground">{e.billing_month ? `${e.billing_month}분` : '청구월 없음'}</span>
        {amountChange(e) && <span className="font-medium tabular-nums">{amountChange(e)}</span>}
        <span className="ml-auto text-xs text-muted-foreground">{e.created_by_name}</span>
      </div>
      <p className="whitespace-pre-wrap break-words">{e.reason}</p>
    </li>)}
  </ul>;
}

export function TuitionEventLog({ studentId }: { studentId: string }) {
  const client = useQueryClient();
  const { data: events, error, isLoading, refetch } = useQuery({ queryKey: [TUITION_EVENTS_KEY, 'student', studentId], queryFn: () => loadStudentTuitionEvents(studentId) });
  const [type, setType] = useState('all');
  const [month, setMonth] = useState('all');
  const [adding, setAdding] = useState(false);
  const [newType, setNewType] = useState<TuitionEventType>('기타');
  const [newMonth, setNewMonth] = useState(currentTuitionMonth());
  const [reason, setReason] = useState('');
  const months = useMemo(() => [...new Set((events || []).map(e => e.billing_month ?? 'none'))].sort().reverse(), [events]);
  const shown = filterTuitionEvents(events || [], type, month);
  const add = useMutation({
    mutationFn: () => addTuitionEvent({ student_id: studentId, billing_month: newMonth || null, event_type: newType, reason }),
    onSuccess: () => { toast.success('원비 기록을 추가했습니다'); setReason(''); setAdding(false); client.invalidateQueries({ queryKey: [TUITION_EVENTS_KEY] }); },
    onError: err => toast.error(err instanceof Error && err.message === '사유를 입력해 주세요' ? err.message : '원비 기록을 추가하지 못했습니다'),
  });

  if (isLoading) return <Loader2 className="mx-auto my-4 h-5 w-5 animate-spin" />;
  if (error) return <div role="alert" className="py-3 text-sm text-destructive">원비 기록을 불러오지 못했습니다 <Button size="sm" variant="outline" onClick={() => refetch()}>다시 불러오기</Button></div>;
  return <div className="space-y-2">
    <div className="flex flex-wrap items-center gap-2">
      <Select value={type} onValueChange={setType}><SelectTrigger className="h-8 w-32 text-xs" aria-label="원비 기록 종류"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">전체 종류</SelectItem>{TUITION_EVENT_TYPES.map(t => <SelectItem key={t} value={t}>{t}</SelectItem>)}</SelectContent></Select>
      <Select value={month} onValueChange={setMonth}><SelectTrigger className="h-8 w-32 text-xs" aria-label="원비 기록 청구월"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">전체 청구월</SelectItem>{months.map(m => <SelectItem key={m} value={m}>{m === 'none' ? '청구월 없음' : m}</SelectItem>)}</SelectContent></Select>
      <Button size="sm" variant="outline" className="ml-auto h-8 text-xs" onClick={() => setAdding(v => !v)}><Plus className="mr-1 h-3.5 w-3.5" />기록 추가</Button>
    </div>
    {adding && <form className="space-y-2 rounded-md border border-border bg-muted/40 p-3" onSubmit={e => { e.preventDefault(); add.mutate(); }}>
      <div className="flex flex-wrap gap-2">
        <Select value={newType} onValueChange={v => setNewType(v as TuitionEventType)}><SelectTrigger className="h-8 w-36 text-xs" aria-label="추가할 기록 종류"><SelectValue /></SelectTrigger><SelectContent>{MANUAL_EVENT_TYPES.map(t => <SelectItem key={t} value={t}>{t}</SelectItem>)}</SelectContent></Select>
        <Input type="month" className="h-8 w-40" aria-label="추가할 기록 청구월" value={newMonth} onChange={e => setNewMonth(e.target.value)} />
      </div>
      <Label htmlFor={`event-reason-${studentId}`} className="text-xs">내용 (필수)</Label>
      <Textarea id={`event-reason-${studentId}`} required rows={2} maxLength={300} value={reason} onChange={e => setReason(e.target.value)} />
      <p className="text-xs text-muted-foreground">저장한 기록은 고치거나 지울 수 없습니다. 틀렸으면 새 줄로 정정해 주세요.</p>
      <Button size="sm" type="submit" disabled={add.isPending || !reason.trim()}>{add.isPending ? '저장 중…' : '기록 저장'}</Button>
    </form>}
    {shown.length ? <TuitionEventList events={shown} /> : <p className="py-4 text-center text-sm text-muted-foreground">{events?.length ? '조건에 맞는 기록이 없습니다' : '원비 기록이 없습니다'}</p>}
  </div>;
}

// Rows of one or more billing months at once, so tables never query per student.
export function useTuitionEventsForMonths(months: string[]) {
  const key = [...new Set(months)].sort();
  const { data, isError } = useQuery({ queryKey: [TUITION_EVENTS_KEY, 'months', ...key], queryFn: () => loadTuitionEventsForMonths(key), enabled: key.length > 0 });
  return { events: data || [], failed: isError };
}
export function TuitionEventToggle({ count, open, label, onClick }: { count: number; open: boolean; label: string; onClick: () => void }) {
  if (!count) return null;
  return <Button size="icon" variant="ghost" className="ml-1 h-6 w-6 text-primary" aria-expanded={open} aria-label={`${label} 원비 기록 ${count}건`} title={`원비 기록 ${count}건`} onClick={onClick}><StickyNote className="h-3.5 w-3.5" /></Button>;
}

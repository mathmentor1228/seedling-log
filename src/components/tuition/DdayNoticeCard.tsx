// TUITION-DDAY-NOTICE-V1 (#41): 납부일 하루 전 알림톡 자동 발송 스위치(원장 전용)와 최근 발송 기록.
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BellRing, ChevronDown, ChevronUp, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { Badge } from '@/components/ui/badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { StudentPaymentLink } from './TuitionLedgerContext';
import { DdayExclusions } from './DdayExclusions';

interface Preview { enabled: boolean; template_ready: boolean; tomorrow: string; targets: { student_name: string; billing_month: string; amount: number; skip: string | null }[] }
export const DDAY_STATUS_LABEL: Record<string, string> = { sent: '보냄', failed: '실패', skipped: '건너뜀', sending: '보내는 중' };
const skipReason = (error?: string | null) => error === 'no_phone' ? '학부모 번호 없음' : error || '';
const kstDay = (iso: string) => new Date(iso).toLocaleDateString('ko-KR', { timeZone: 'Asia/Seoul', month: 'numeric', day: 'numeric' });

export function DdayNoticeCard() {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [preview, setPreview] = useState<Preview | null>(null);
  const setting = useQuery({
    queryKey: ['tuition-dday', 'enabled'],
    queryFn: async () => {
      const { data, error } = await supabase.from('academy_profile').select('tuition_dday_notice_enabled').eq('id', 1).maybeSingle();
      if (error) throw error;
      return data?.tuition_dday_notice_enabled === true;
    },
  });
  const recent = useQuery({
    queryKey: ['tuition-dday', 'recent'],
    queryFn: async () => {
      const { data, error } = await supabase.from('tuition_reminders')
        .select('id, student_id, billing_month, sent_at, status, error, due_date, students(name)')
        .eq('kind', 'dday').order('sent_at', { ascending: false }).order('id').limit(50);
      if (error) throw error;
      return data ?? [];
    },
  });
  const toggle = useMutation({
    mutationFn: async (next: boolean) => {
      const { data, error } = await supabase.from('academy_profile').update({ tuition_dday_notice_enabled: next }).eq('id', 1).select('tuition_dday_notice_enabled');
      if (error || !data?.length) throw new Error('저장하지 못했습니다');
      return next;
    },
    onSuccess: next => { qc.setQueryData(['tuition-dday', 'enabled'], next); toast.success(next ? '하루 전 안내 자동 발송을 켰습니다' : '하루 전 안내 자동 발송을 껐습니다'); },
    onError: () => toast.error('자동 발송 설정을 저장하지 못했습니다'),
  });
  const loadPreview = useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.functions.invoke('send-tuition-dday-notice', { body: { action: 'preview' } });
      if (error || !data?.ok) throw new Error('preview');
      return data as Preview;
    },
    onSuccess: setPreview,
    onError: () => toast.error('내일 대상을 불러오지 못했습니다'),
  });
  const failures = (recent.data ?? []).filter(r => r.status === 'failed' || r.status === 'skipped').length;

  return (
    <div className="rounded-lg border bg-card">
      <div className="flex flex-wrap items-center gap-3 px-4 py-3">
        <BellRing className="h-4 w-4 shrink-0 text-muted-foreground" />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium">납부일 하루 전 알림톡</p>
          <p className="text-xs text-muted-foreground">매일 오전 10시, 납부일이 내일인 미납 청구의 학부모님께 한 번 보냅니다.</p>
        </div>
        {setting.isError ? <span role="alert" className="text-xs text-destructive">설정을 불러오지 못했습니다</span> : (
          <label className="flex items-center gap-2 text-sm">
            <span>{setting.data ? '자동 발송 켜짐' : '자동 발송 꺼짐'}</span>
            <Switch aria-label="하루 전 안내 자동 발송" checked={!!setting.data} disabled={setting.isLoading || toggle.isPending} onCheckedChange={v => toggle.mutate(v)} />
          </label>
        )}
        <Button size="sm" variant="outline" onClick={() => loadPreview.mutate()} disabled={loadPreview.isPending}>
          {loadPreview.isPending && <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />}내일 대상 미리 보기
        </Button>
        <Button size="sm" variant="ghost" onClick={() => setOpen(v => !v)} aria-expanded={open}>
          발송 기록{failures > 0 && <Badge variant="destructive" className="ml-1.5">{failures}</Badge>}
          {open ? <ChevronUp className="ml-1 h-4 w-4" /> : <ChevronDown className="ml-1 h-4 w-4" />}
        </Button>
      </div>
      {preview && (
        <div role="status" className="border-t px-4 py-3 text-sm">
          {!preview.template_ready && <p className="mb-1 text-warning">알림톡 양식이 아직 승인되지 않아, 스위치를 켜도 발송되지 않습니다.</p>}
          <p>내일({preview.tomorrow}) 납부일 미납 대상 {preview.targets.length}명{preview.targets.length > 0 && ` · ${preview.targets.reduce((s, t) => s + t.amount, 0).toLocaleString()}원`}</p>
          {preview.targets.length > 0 && (
            <ul className="mt-1 space-y-0.5 text-xs text-muted-foreground">
              {preview.targets.map((t, i) => <li key={i}>{t.student_name} · {t.billing_month} · {t.amount.toLocaleString()}원{t.skip && <span className="text-destructive"> · {skipReason(t.skip)}</span>}</li>)}
            </ul>
          )}
        </div>
      )}
      <DdayExclusions onChange={() => setPreview(null)} />
      {open && (
        <div className="border-t px-2 py-2">
          {recent.isError ? <p role="alert" className="p-3 text-sm text-destructive">발송 기록을 불러오지 못했습니다</p>
            : !recent.data?.length ? <p className="p-3 text-sm text-muted-foreground">아직 발송 기록이 없습니다</p> : (
              <div className="overflow-x-auto">
                <Table aria-label="하루 전 안내 발송 기록">
                  <TableHeader><TableRow>{['학생', '청구월', '납부일', '하루 전 안내 발송일', '결과'].map(h => <TableHead key={h} className="whitespace-nowrap">{h}</TableHead>)}</TableRow></TableHeader>
                  <TableBody>
                    {recent.data.map(r => (
                      <TableRow key={r.id}>
                        <TableCell className="whitespace-nowrap"><StudentPaymentLink id={r.student_id} name={(r as any).students?.name || '학생'} /></TableCell>
                        <TableCell>{r.billing_month}</TableCell>
                        <TableCell>{r.due_date || '—'}</TableCell>
                        <TableCell>{kstDay(r.sent_at)}</TableCell>
                        <TableCell className="text-xs">
                          <Badge variant={r.status === 'sent' ? 'secondary' : r.status === 'sending' ? 'outline' : 'destructive'}>{DDAY_STATUS_LABEL[r.status] || r.status}</Badge>
                          {r.status !== 'sent' && r.error && <span className="ml-1.5 text-muted-foreground">{skipReason(r.error)}</span>}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
        </div>
      )}
    </div>
  );
}

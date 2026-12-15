// TUITION-DDAY-NOTICE-V1 (#41): 학부모가 누른 '링크 결제 요청' 목록. 결제선생에서 청구서를 보낸 뒤 '보냄'으로 닫는다.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CreditCard, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/lib/auth';
import { Button } from '@/components/ui/button';

const KEY = ['tuition-link-requests', 'open'];
const when = (iso: string) => new Date(iso).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false });

export function LinkPayRequestCard() {
  const qc = useQueryClient();
  const { user } = useAuth();
  const list = useQuery({
    queryKey: KEY,
    queryFn: async () => {
      const { data, error } = await supabase.from('tuition_link_requests')
        .select('id, student_id, billing_month, amount, requested_at, students(name)')
        .is('handled_at', null).order('requested_at').order('id').limit(200);
      if (error) throw error;
      return data ?? [];
    },
  });
  const close = useMutation({
    mutationFn: async (id: string) => {
      const { data, error } = await supabase.from('tuition_link_requests')
        .update({ handled_at: new Date().toISOString(), handled_by: user?.id ?? null }).eq('id', id).is('handled_at', null).select('id');
      if (error) throw error;
      if (!data?.length) throw new Error('이미 처리된 요청입니다');
    },
    onSuccess: () => { toast.success('보냄으로 처리했습니다'); },
    onError: e => toast.error(e instanceof Error && e.message ? e.message : '처리하지 못했습니다'),
    onSettled: () => qc.invalidateQueries({ queryKey: KEY }),
  });

  if (list.isError) return <p role="alert" className="text-sm text-destructive">링크 결제 요청을 불러오지 못했습니다</p>;
  if (!list.data?.length) return null;
  return (
    <section aria-label="링크 결제 요청" className="rounded-lg border border-primary/40 bg-primary/5 p-4">
      <h2 className="mb-2 flex items-center gap-2 text-sm font-semibold"><CreditCard className="h-4 w-4" />링크 결제 요청 {list.data.length}건</h2>
      <p className="mb-3 text-xs text-muted-foreground">결제선생에서 청구서를 보낸 뒤 '보냄'을 눌러 닫아 주세요.</p>
      <ul className="space-y-2">
        {list.data.map(r => (
          <li key={r.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-md border bg-background px-3 py-2 text-sm">
            <span className="font-medium">{(r as any).students?.name || '학생'}</span>
            <span>{r.billing_month}</span>
            <span className="tabular-nums">{Number(r.amount).toLocaleString()}원</span>
            <span className="text-xs text-muted-foreground">요청 {when(r.requested_at)}</span>
            <Button size="sm" className="ml-auto h-7" disabled={close.isPending} onClick={() => close.mutate(r.id)}>
              {close.isPending && close.variables === r.id && <Loader2 className="mr-1 h-3 w-3 animate-spin" />}보냄
            </Button>
          </li>
        ))}
      </ul>
    </section>
  );
}

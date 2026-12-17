import { paymentMonth } from '@/lib/tuitionLedger';

type Payment = {
  id: string; student_id: string; billing_schedule_id?: string | null;
  billing_month?: string | null; billing_schedules?: { billing_month?: string | null } | null;
  paid_date?: string | null; amount: number; canceled_at?: string | null; needs_review?: boolean | null;
};

export function BillPaymentDates({ bill, payments }: {
  bill: { id: string; student_id: string; billing_month: string; status: string };
  payments: Payment[];
}) {
  if (bill.status === 'cancelled') return <span className="text-muted-foreground">—</span>;
  const matching = payments.filter(p => p.student_id === bill.student_id && !p.canceled_at &&
    (p.billing_schedule_id === bill.id || (!p.billing_schedule_id && paymentMonth(p) === bill.billing_month)));
  if (!matching.length) return <span className="text-muted-foreground">—</span>;
  return <div className="space-y-2 text-xs tabular-nums whitespace-nowrap">
    {matching.map(p => <div key={p.id}>
      <div>{p.paid_date || '수납일 확인 필요'}</div>
      <div className="text-muted-foreground">{Number(p.amount).toLocaleString()}원</div>
      {!p.billing_schedule_id && <div className="text-muted-foreground">귀속월 기준 · 청구 미연결</div>}
      {p.needs_review && <div className="text-destructive">확인 필요</div>}
    </div>)}
  </div>;
}
import { supabase } from '@/integrations/supabase/client';
import { allRows } from './tuitionLedgerApi';
import { kstDate } from './tuitionLedger';

export const TUITION_EVENT_TYPES = ['수납처리', '청구액변경', '환불재결제', '분할결제', '결제취소', '수강취소정산', '청구월정정', '입금자명별칭', '기타'] as const;
export type TuitionEventType = typeof TUITION_EVENT_TYPES[number];
// 수납처리·청구액변경·결제취소 rows are written together with the money change itself, never by hand.
export const MANUAL_EVENT_TYPES: TuitionEventType[] = ['기타', '환불재결제', '분할결제', '수강취소정산', '청구월정정', '입금자명별칭'];

export const CUSTOM_REASON = '기타(직접 입력)';
export const RECEIPT_REASONS = ['계좌이체 확인', '현금 수령', '카드 결제 확인', '분할 결제 합산', '환불 후 재결제'];
export const AMOUNT_REASONS = ['원비 변경', '수강 취소로 들은 회차만 계산', '할인 적용', '환불 후 재결제'];

export interface TuitionEvent {
  id: string; created_at: string; student_id: string; billing_month: string | null; event_type: string; reason: string;
  amount_before: number | null; amount_after: number | null; created_by_name: string;
}
export const TUITION_EVENTS_KEY = 'tuition-events';

const COLUMNS = 'id,created_at,student_id,billing_month,event_type,reason,amount_before,amount_after,created_by_name';
const newestFirst = (query: any) => query.order('created_at', { ascending: false }).order('id');
export function loadStudentTuitionEvents(studentId: string): Promise<TuitionEvent[]> {
  return allRows(() => newestFirst(supabase.from('tuition_events').select(COLUMNS).eq('student_id', studentId)));
}
export function loadTuitionEventsForMonths(months: string[]): Promise<TuitionEvent[]> {
  return allRows(() => newestFirst(supabase.from('tuition_events').select(COLUMNS).in('billing_month', months)));
}
export async function addTuitionEvent(input: { student_id: string; billing_month: string | null; event_type: TuitionEventType; reason: string }) {
  const { data: { user } } = await supabase.auth.getUser();
  const { error } = await supabase.from('tuition_events').insert({ ...input, reason: requireReason(input.reason), created_by: user?.id ?? null });
  if (error) throw error;
}

export function requireReason(reason: string): string {
  const value = reason.trim();
  if (!value) throw new Error('사유를 입력해 주세요');
  return value;
}
export const eventDate = (event: Pick<TuitionEvent, 'created_at'>) => kstDate(event.created_at);
export function amountChange(event: Pick<TuitionEvent, 'amount_before' | 'amount_after'>): string {
  const { amount_before: before, amount_after: after } = event;
  if (before == null && after == null) return '';
  const won = (n: number | null) => n == null ? '—' : Number(n).toLocaleString();
  return `${won(before)} → ${won(after)}`;
}
export function filterTuitionEvents<T extends Pick<TuitionEvent, 'event_type' | 'billing_month'>>(events: T[], type: string, month: string): T[] {
  return events.filter(e => (type === 'all' || e.event_type === type) && (month === 'all' || (e.billing_month ?? 'none') === month));
}
export function eventsForRow(events: TuitionEvent[], studentId: string, month: string): TuitionEvent[] {
  return events.filter(e => e.student_id === studentId && e.billing_month === month);
}

export interface EditableBill { base_amount: number | string; discount_amount: number | string; extra_amount?: number | string | null; final_amount: number | string; status: string }
// Moves the saved amount by what was edited: an owner-confirmed amount is not reset to base − discount + extra.
export function editedBillAmount(bill: EditableBill, discount: number, extra: number): number {
  return Number(bill.final_amount) - (discount - Number(bill.discount_amount || 0)) + (extra - Number(bill.extra_amount || 0));
}
export function billEditNeedsReason(bill: EditableBill, next: { finalAmount: number; status: string }) {
  return { amount: next.finalAmount !== Number(bill.final_amount), paid: next.status === 'paid' && bill.status !== 'paid' };
}

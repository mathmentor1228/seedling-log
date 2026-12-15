// TUITION-DDAY-NOTICE-V1 (#41): 납부일 하루 전 안내 규칙. 서버와 화면이 이 한 벌만 쓴다 (src/lib/tuitionDday.ts가 재내보내기).
export const TUITION_DDAY_TEMPLATE_NAME = '수강료 납부 안내(하루 전)';
export const TUITION_ACCOUNT = { bank: '신한은행', number: '110-265-698329', holder: '황은지' };
export const DDAY_BILL_STATUSES = ['pending', 'partial'];
export const DDAY_ENROLLMENT = ['재학', '재등원'];

export interface DdayBill { student_id: string; billing_month: string; due_date: string; status: string; final_amount: number | string }
export interface DdayPayment { student_id: string; amount: number | string; billing_month?: string | null; canceled_at?: string | null; billing_schedules?: { billing_month?: string | null } | null }
export interface DdayStudent { id: string; name: string; parent_phone?: string | null; enrollment_status?: string | null }
export interface DdayReminder { student_id: string; billing_month: string; status: string }
export interface DdayTarget { student_id: string; student_name: string; billing_month: string; due_date: string; remaining: number; phone: string; skip?: 'no_phone' }

/** Today in Asia/Seoul as YYYY-MM-DD. */
export function seoulDate(now: Date = new Date()): string {
  return new Date(now.getTime() + 9 * 3600 * 1000).toISOString().slice(0, 10);
}
export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
/** '2026-12-15' -> '12월 15일' */
export function dueLabel(date: string): string {
  const [, m, d] = date.split('-').map(Number);
  return `${m}월 ${d}일`;
}
/** '2026-12' -> '12' */
export function monthNumber(month: string): string { return String(Number(month.slice(5, 7))); }
export function won(amount: number): string { return String(Math.round(amount)).replace(/\B(?=(\d{3})+(?!\d))/g, ','); }
export function normalizePhone(raw?: string | null): string {
  const digits = String(raw || '').replace(/\D/g, '');
  return /^01\d{8,9}$/.test(digits) ? digits : '';
}

/** 그 달 청구(취소 제외) 합계에서 그 달 결제(취소 제외)를 뺀 남은 금액. */
export function remainingAmount(bills: DdayBill[], payments: DdayPayment[], studentId: string, month: string): number {
  const billed = bills.filter(b => b.student_id === studentId && b.billing_month === month && b.status !== 'cancelled')
    .reduce((s, b) => s + Number(b.final_amount || 0), 0);
  const paid = payments.filter(p => p.student_id === studentId && !p.canceled_at && (p.billing_month || p.billing_schedules?.billing_month || null) === month)
    .reduce((s, p) => s + Number(p.amount || 0), 0);
  return billed - paid;
}

/**
 * 내일이 납부기한인 미납 청구를 학생·청구월마다 한 건으로 고른다 (형제는 아이마다 따로).
 * 이미 보냈거나 보내는 중인 학생·청구월은 빠지고, 학부모 번호가 없으면 skip 사유와 함께 남긴다.
 */
export function pickDdayTargets(input: { tomorrow: string; bills: DdayBill[]; payments: DdayPayment[]; students: DdayStudent[]; reminders: DdayReminder[]; excludedStudentIds?: string[] }): DdayTarget[] {
  const excluded = new Set(input.excludedStudentIds ?? []);
  const students = new Map(input.students.map(s => [s.id, s]));
  const done = new Set(input.reminders.filter(r => r.status === 'sent' || r.status === 'sending').map(r => `${r.student_id}|${r.billing_month}`));
  const seen = new Set<string>();
  const targets: DdayTarget[] = [];
  for (const bill of input.bills) {
    if (excluded.has(bill.student_id)) continue;
    if (bill.due_date !== input.tomorrow || !DDAY_BILL_STATUSES.includes(bill.status)) continue;
    const key = `${bill.student_id}|${bill.billing_month}`;
    if (seen.has(key) || done.has(key)) continue;
    seen.add(key);
    const student = students.get(bill.student_id);
    if (!student || !DDAY_ENROLLMENT.includes(student.enrollment_status || '')) continue;
    const remaining = remainingAmount(input.bills, input.payments, bill.student_id, bill.billing_month);
    if (remaining <= 0) continue;
    const phone = normalizePhone(student.parent_phone);
    targets.push({ student_id: student.id, student_name: student.name, billing_month: bill.billing_month, due_date: bill.due_date, remaining, phone, ...(phone ? {} : { skip: 'no_phone' as const }) });
  }
  return targets;
}

function base64Url(json: unknown): string {
  const bytes = new TextEncoder().encode(JSON.stringify(json));
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
/** /pay-info 링크 정보: 교재비와 같은 형식에 t:'tuition', m:청구월을 더한다. */
export function encodeTuitionPayData(studentName: string, amount: number, month: string): string {
  return base64Url({ s: studentName, a: amount, n: studentName, t: 'tuition', m: month });
}
export function ddayVariables(t: DdayTarget, requestToken: string): Record<string, string> {
  return {
    '#{학생명}': t.student_name,
    '#{청구월}': monthNumber(t.billing_month),
    '#{납부일}': dueLabel(t.due_date),
    '#{금액}': won(t.remaining),
    '#{결제정보}': encodeTuitionPayData(t.student_name, t.remaining, t.billing_month),
    '#{요청코드}': requestToken,
  };
}

// TEXTBOOK-SETTLE-V1: 교재비 정산 대상 고르기. 서버(create_textbook_settlement)가 같은 규칙으로 다시 검사한다.
export type SettlementScope = 'inhouse' | 'requested';

export interface SettlementOrder {
  textbook_name: string;
  subject?: string | null;
  is_inhouse?: boolean | null;
  inhouse_author?: string | null;
  requested_by_name?: string | null;
}

export interface SettlementDist {
  id: string;
  student_name: string;
  quantity: number;
  total_amount: number;
  payment_status: string;
  paid_at: string | null;
  depositor_name?: string | null;
  textbook_orders?: SettlementOrder | null;
}

/** 입금 시각을 한국 날짜(yyyy-MM-dd)로 바꾼다. */
export const seoulDate = (iso: string) => new Date(iso).toLocaleDateString('sv-SE', { timeZone: 'Asia/Seoul' });

/** 이 교재의 정산 대상 선생님. 자체제작은 제작자(없으면 신청자), 신청 교재 전체는 신청자. */
export function settlementOwner(order: SettlementOrder | null | undefined, scope: SettlementScope): string | null {
  if (!order) return null;
  const requester = (order.requested_by_name || '').trim() || null;
  if (scope === 'requested') return requester;
  if (!order.is_inhouse) return null;
  return (order.inhouse_author || '').trim() || requester;
}

export interface CandidateOptions {
  teacher: string;
  scope: SettlementScope;
  /** 입금 마감일 (yyyy-MM-dd, 한국 날짜). 이 날까지 입금된 내역이 정산 대상. */
  cutoff: string;
  settledIds: Set<string>;
}

/** eligible: 마감일까지 입금되고 아직 정산되지 않은 내역. later: 마감일 뒤에 입금되어 다음 정산으로 넘어가는 내역. */
export function settlementCandidates<T extends SettlementDist>(dists: T[], o: CandidateOptions) {
  const eligible: T[] = [];
  const later: T[] = [];
  for (const d of dists) {
    if (d.payment_status !== '수납완료' || !d.paid_at) continue;
    if (o.settledIds.has(d.id)) continue;
    if (settlementOwner(d.textbook_orders, o.scope) !== o.teacher) continue;
    (seoulDate(d.paid_at) <= o.cutoff ? eligible : later).push(d);
  }
  const byPaid = (a: T, b: T) => (a.paid_at || '').localeCompare(b.paid_at || '') || a.student_name.localeCompare(b.student_name, 'ko');
  return { eligible: eligible.sort(byPaid), later: later.sort(byPaid) };
}

export const sumAmount = (rows: { total_amount?: number; amount?: number }[]) =>
  rows.reduce((s, r) => s + (Number(r.total_amount ?? r.amount) || 0), 0);

export function settlementTeachers(dists: SettlementDist[], scope: SettlementScope): string[] {
  const names = new Set<string>();
  for (const d of dists) {
    const n = settlementOwner(d.textbook_orders, scope);
    if (n) names.add(n);
  }
  return [...names].sort((a, b) => a.localeCompare(b, 'ko'));
}

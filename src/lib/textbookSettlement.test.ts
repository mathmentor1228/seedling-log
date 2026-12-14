import { describe, expect, it } from 'vitest';
import { seoulDate, settlementCandidates, settlementOwner, sumAmount, unpaidSettlementDists, unpaidStudentCount, type SettlementDist } from './textbookSettlement';

const inhouse = { textbook_name: '자체교재', is_inhouse: true, inhouse_author: '이재진', requested_by_name: '이재진' };
const dist = (id: string, over: Partial<SettlementDist> = {}): SettlementDist => ({
  id, student_id: `student-${id}`, student_name: `학생${id}`, quantity: 1, total_amount: 20000, payment_status: '수납완료',
  paid_at: '2026-12-01T03:00:00Z', created_at: '2026-12-01T03:00:00Z', billed_at: null, textbook_orders: inhouse, ...over,
});
const opts = { teacher: '이재진', scope: 'inhouse' as const, cutoff: '2026-12-05', settledIds: new Set<string>() };

describe('교재비 정산 대상', () => {
  it('마감일까지 입금 완료된 내역만 정산 대상이고, 뒤에 입금된 건 다음 정산으로 넘어간다', () => {
    const r = settlementCandidates([
      dist('a'),
      dist('b', { paid_at: '2026-12-05T14:59:00Z' }), // 한국 12/5 23:59
      dist('c', { paid_at: '2026-12-05T15:30:00Z' }), // 한국 12/6 00:30
      dist('d', { payment_status: '미납', paid_at: null }),
      dist('e', { payment_status: '개별구매' }),
    ], opts);
    expect(r.eligible.map(d => d.id)).toEqual(['a', 'b']);
    expect(r.later.map(d => d.id)).toEqual(['c']);
    expect(sumAmount(r.eligible)).toBe(40000);
  });

  it('이미 정산된 입금은 다시 들어가지 않는다', () => {
    const r = settlementCandidates([dist('a'), dist('b')], { ...opts, settledIds: new Set(['a']) });
    expect(r.eligible.map(d => d.id)).toEqual(['b']);
  });

  it('자체제작 정산은 그 선생님의 자체제작 교재만 포함한다', () => {
    const r = settlementCandidates([
      dist('a'),
      dist('b', { textbook_orders: { textbook_name: '시중교재', is_inhouse: false, requested_by_name: '이재진' } }),
      dist('c', { textbook_orders: { ...inhouse, inhouse_author: '서미정' } }),
      dist('d', { textbook_orders: { ...inhouse, inhouse_author: null } }), // 제작자 미입력 → 신청자
    ], opts);
    expect(r.eligible.map(d => d.id).sort()).toEqual(['a', 'd']);
  });

  it('신청 교재 전체 정산은 신청자의 시중 교재도 포함한다', () => {
    const market = { textbook_name: '시중교재', is_inhouse: false, requested_by_name: '이재진' };
    expect(settlementOwner(market, 'requested')).toBe('이재진');
    expect(settlementOwner(market, 'inhouse')).toBeNull();
  });

  it('미납 명단은 마감일까지 등록된 같은 선생님·교재 범위만 보여 준다', () => {
    const rows = unpaidSettlementDists([
      dist('a', { payment_status: '미납', paid_at: null }),
      dist('b', { payment_status: '미납', paid_at: null, created_at: '2026-12-06T03:00:00Z' }),
      dist('c', { payment_status: '미납', paid_at: null, textbook_orders: { ...inhouse, inhouse_author: '서미정' } }),
      dist('d', { payment_status: '미납', paid_at: null, textbook_orders: { textbook_name: '시중교재', is_inhouse: false, requested_by_name: '이재진' } }),
      dist('e'),
      dist('f', { payment_status: '개별구매' }),
    ], opts);
    expect(rows.map((d) => d.id)).toEqual(['a']);
  });

  it('미납 학생 수는 student_id 기준으로 세고 동명이인을 합치지 않는다', () => {
    const rows = [
      dist('a', { payment_status: '미납' }),
      dist('a2', { payment_status: '미납', student_id: 'student-a', student_name: '학생a' }),
      dist('b', { payment_status: '미납', student_name: '학생a' }),
    ];
    expect(unpaidStudentCount(rows)).toBe(2);
  });

  it('입금일은 한국 날짜로 본다', () => {
    expect(seoulDate('2026-12-05T15:30:00Z')).toBe('2026-12-06');
  });
});

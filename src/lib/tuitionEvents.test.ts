import { describe, expect, it } from 'vitest';
import { amountChange, billEditNeedsReason, editedBillAmount, eventDate, filterTuitionEvents, requireReason } from './tuitionEvents';

const bill = { base_amount: 730000, discount_amount: 0, extra_amount: 0, final_amount: 435000, status: 'pending' };

describe('원비 기록 규칙', () => {
  it('빈칸이나 공백만 있는 사유는 받지 않는다', () => {
    expect(() => requireReason('  ')).toThrow('사유를 입력해 주세요');
    expect(requireReason(' 현금 수령 ')).toBe('현금 수령');
  });
  it('미납을 수납으로 바꾸거나 청구액이 바뀔 때만 사유가 필요하다', () => {
    expect(billEditNeedsReason(bill, { finalAmount: 435000, status: 'paid' })).toEqual({ amount: false, paid: true });
    expect(billEditNeedsReason(bill, { finalAmount: 382500, status: 'pending' })).toEqual({ amount: true, paid: false });
    expect(billEditNeedsReason({ ...bill, status: 'paid' }, { finalAmount: 435000, status: 'paid' })).toEqual({ amount: false, paid: false });
  });
  it('원장이 바꿔 둔 청구액은 다른 칸만 고칠 때 되돌아가지 않는다', () => {
    expect(editedBillAmount(bill, 0, 0)).toBe(435000);
    expect(editedBillAmount(bill, 10000, 50000)).toBe(475000);
  });
  it('금액 변화는 이전과 바뀐 금액을 함께 보여준다', () => {
    expect(amountChange({ amount_before: 730000, amount_after: 435000 })).toBe('730,000 → 435,000');
    expect(amountChange({ amount_before: null, amount_after: null })).toBe('');
  });
  it('기록 날짜는 한국 시간 기준이다', () => { expect(eventDate({ created_at: '2026-12-27T17:09:12+00:00' })).toBe('2026-12-28'); });
  it('종류와 청구월로 거른다', () => {
    const rows = [{ event_type: '분할결제', billing_month: '2026-12' }, { event_type: '수납처리', billing_month: '2026-12' }, { event_type: '분할결제', billing_month: null }];
    expect(filterTuitionEvents(rows, '분할결제', '2026-12')).toEqual([rows[0]]);
    expect(filterTuitionEvents(rows, 'all', 'none')).toEqual([rows[2]]);
  });
});

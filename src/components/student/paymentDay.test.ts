import { describe, it, expect } from 'vitest';
import { firstLessonPaymentDay, isReenrollment } from './paymentDay';

describe('firstLessonPaymentDay', () => {
  it('첫 수업일의 날짜를 결제일로 사용', () => {
    expect(firstLessonPaymentDay('2026-10-17')).toBe(17);
  });
  it('첫 수업일이 없으면 기본값 없음', () => {
    expect(firstLessonPaymentDay(null)).toBeNull();
  });
});

describe('재등원 결제일', () => {
  it('12월 1일 재등원이면 결제일은 1일', () => {
    expect(firstLessonPaymentDay('2026-12-01')).toBe(1);
  });
  it('퇴원·휴학에서 재등원으로 바뀔 때만 결제일을 다시 받는다', () => {
    expect(isReenrollment('퇴원', '재등원')).toBe(true);
    expect(isReenrollment('휴학', '재등원')).toBe(true);
    expect(isReenrollment('재등원', '재등원')).toBe(false);
    expect(isReenrollment('재학', '재등원')).toBe(false);
    expect(isReenrollment('퇴원', '재학')).toBe(false);
  });
});

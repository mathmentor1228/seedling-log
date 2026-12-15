import { describe, expect, it } from 'vitest';
import { addDays, ddayVariables, dueLabel, encodeTuitionPayData, monthNumber, pickDdayTargets, remainingAmount, seoulDate, won } from './tuitionDday';

const bill = (o: Partial<{ student_id: string; billing_month: string; due_date: string; status: string; final_amount: number }> = {}) =>
  ({ student_id: 's1', billing_month: '2026-12', due_date: '2026-12-15', status: 'pending', final_amount: 330000, ...o });
const student = (o: Partial<{ id: string; name: string; parent_phone: string | null; enrollment_status: string }> = {}) =>
  ({ id: 's1', name: '김하늘', parent_phone: '010-1234-5678', enrollment_status: '재학', ...o });
const pick = (o: Partial<Parameters<typeof pickDdayTargets>[0]> = {}) =>
  pickDdayTargets({ tomorrow: '2026-12-15', bills: [bill()], payments: [], students: [student()], reminders: [], ...o });

describe('납부일 하루 전 안내 대상', () => {
  it('지정한 학생은 청구월이 바뀌어도 해제할 때까지 제외한다', () => {
    expect(pick({ excludedStudentIds: ['s1'] })).toEqual([]);
    expect(pick({ tomorrow: '2027-01-15', bills: [bill({ billing_month: '2027-01', due_date: '2027-01-15' })], excludedStudentIds: ['s1'] })).toEqual([]);
    expect(pick({ excludedStudentIds: [] })).toHaveLength(1);
  });
  it('학생별 제외는 같은 연락처의 다른 학생까지 제외하지 않는다', () => {
    expect(pick({ bills: [bill(), bill({ student_id: 's2' })], students: [student(), student({ id: 's2' })], excludedStudentIds: ['s1'] }).map(t => t.student_id)).toEqual(['s2']);
  });
  it('납부일이 내일인 미납 청구의 남은 금액으로 한 건을 고른다', () => {
    expect(pick()).toEqual([{ student_id: 's1', student_name: '김하늘', billing_month: '2026-12', due_date: '2026-12-15', remaining: 330000, phone: '01012345678' }]);
  });
  it('납부일이 내일이 아니거나 납부완료·취소 청구는 보내지 않는다', () => {
    expect(pick({ bills: [bill({ due_date: '2026-12-16' })] })).toEqual([]);
    expect(pick({ bills: [bill({ status: 'paid' })] })).toEqual([]);
    expect(pick({ bills: [bill({ status: 'cancelled' })] })).toEqual([]);
  });
  it('재학·재등원 학생만 보낸다', () => {
    expect(pick({ students: [student({ enrollment_status: '재등원' })] })).toHaveLength(1);
    expect(pick({ students: [student({ enrollment_status: '휴학' })] })).toEqual([]);
    expect(pick({ students: [student({ enrollment_status: '퇴원' })] })).toEqual([]);
  });
  it('그 달 결제(취소 제외)를 뺀 금액을 안내하고, 다 냈으면 보내지 않는다', () => {
    const part = [{ student_id: 's1', amount: 100000, billing_month: '2026-12' }, { student_id: 's1', amount: 50000, billing_month: '2026-12', canceled_at: '2026-12-10' }, { student_id: 's1', amount: 70000, billing_month: '2026-11' }];
    expect(pick({ payments: part })[0].remaining).toBe(230000);
    expect(pick({ payments: [{ student_id: 's1', amount: 330000, billing_schedules: { billing_month: '2026-12' } }] })).toEqual([]);
  });
  it('같은 학생·청구월에 이미 보냈거나 보내는 중이면 다시 보내지 않고, 실패한 건은 다시 대상이 된다', () => {
    expect(pick({ reminders: [{ student_id: 's1', billing_month: '2026-12', status: 'sent' }] })).toEqual([]);
    expect(pick({ reminders: [{ student_id: 's1', billing_month: '2026-12', status: 'sending' }] })).toEqual([]);
    expect(pick({ reminders: [{ student_id: 's1', billing_month: '2026-12', status: 'failed' }] })).toHaveLength(1);
    expect(pick({ reminders: [{ student_id: 's1', billing_month: '2026-11', status: 'sent' }] })).toHaveLength(1);
  });
  it('학부모 번호가 없으면 사유와 함께 건너뛴다', () => {
    expect(pick({ students: [student({ parent_phone: '' })] })[0].skip).toBe('no_phone');
    expect(pick({ students: [student({ parent_phone: '02-123-4567' })] })[0].skip).toBe('no_phone');
  });
  it('형제는 번호가 같아도 아이마다 따로 보낸다', () => {
    const out = pick({ bills: [bill(), bill({ student_id: 's2', final_amount: 320000 })], students: [student(), student({ id: 's2', name: '김바다' })] });
    expect(out.map(t => [t.student_name, t.remaining])).toEqual([['김하늘', 330000], ['김바다', 320000]]);
  });
  it('같은 학생·청구월 청구가 여러 줄이면 합쳐 한 건으로 보낸다', () => {
    const out = pick({ bills: [bill({ final_amount: 200000 }), bill({ final_amount: 130000 })] });
    expect(out).toHaveLength(1);
    expect(out[0].remaining).toBe(330000);
  });
});

describe('안내 문구 값', () => {
  it('양식 변수 예시와 같게 만든다', () => {
    const [t] = pick();
    const v = ddayVariables(t, 'token-1');
    expect(v['#{학생명}']).toBe('김하늘');
    expect(v['#{청구월}']).toBe('12');
    expect(v['#{납부일}']).toBe('12월 15일');
    expect(v['#{금액}']).toBe('330,000');
    expect(v['#{요청코드}']).toBe('token-1');
  });
  it('결제정보에는 수강료 표시와 청구월이 들어간다', () => {
    const raw = encodeTuitionPayData('김하늘', 330000, '2026-12').replace(/-/g, '+').replace(/_/g, '/');
    const decoded = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(raw), c => c.charCodeAt(0))));
    expect(decoded).toEqual({ s: '김하늘', a: 330000, n: '김하늘', t: 'tuition', m: '2026-12' });
  });
  it('날짜와 금액 표기', () => {
    expect(seoulDate(new Date('2026-12-14T16:00:00Z'))).toBe('2026-12-15');
    expect(seoulDate(new Date('2026-12-15T01:00:00Z'))).toBe('2026-12-15');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(dueLabel('2027-01-05')).toBe('1월 5일');
    expect(monthNumber('2027-01')).toBe('1');
    expect(won(1234567)).toBe('1,234,567');
    expect(remainingAmount([bill()], [], 's1', '2026-12')).toBe(330000);
  });
});

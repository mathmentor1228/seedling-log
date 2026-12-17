import { render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import { BillPaymentDates } from './BillPaymentDates';

const bill = { id: 'bill-a', student_id: 'virtual', billing_month: '2026-10', status: 'paid' };
const payment = { id: 'payment-a', student_id: 'virtual', billing_schedule_id: 'bill-a', billing_month: '2026-10', paid_date: '2026-11-02', amount: 295000 };
it('청구의 실제 수납일과 금액을 표시하고 다른 분할 청구와 취소 납부는 섞지 않는다', () => {
  render(<BillPaymentDates bill={bill} payments={[payment,
    { ...payment, id: 'other', billing_schedule_id: 'bill-b', paid_date: '2026-10-25' },
    { ...payment, id: 'cancelled', canceled_at: '2026-11-03', paid_date: '2026-10-26' }]} />);
  expect(screen.getByText('2026-11-02')).toBeInTheDocument();
  expect(screen.getByText('295,000원')).toBeInTheDocument();
  expect(screen.queryByText('2026-10-25')).not.toBeInTheDocument();
  expect(screen.queryByText('2026-10-26')).not.toBeInTheDocument();
});
it('여러 번 나눠 낸 날짜와 금액을 모두 표시한다', () => {
  render(<BillPaymentDates bill={bill} payments={[payment, { ...payment, id: 'second', paid_date: '2026-11-05', amount: 305000 }]} />);
  expect(screen.getByText('2026-11-02')).toBeInTheDocument();
  expect(screen.getByText('2026-11-05')).toBeInTheDocument();
  expect(screen.getByText('305,000원')).toBeInTheDocument();
});
it('미연결 기록은 같은 학생 귀속월만 표시하고 확인 필요를 유지한다', () => {
  render(<BillPaymentDates bill={bill} payments={[
    { ...payment, billing_schedule_id: null, needs_review: true },
    { ...payment, id: 'other-month', billing_schedule_id: null, billing_month: '2026-09', paid_date: '2026-09-01' },
    { ...payment, id: 'other-student', student_id: 'someone-else', paid_date: '2026-10-01' },
  ]} />);
  expect(screen.getByText('귀속월 기준 · 청구 미연결')).toBeInTheDocument();
  expect(screen.getByText('확인 필요')).toBeInTheDocument();
  expect(screen.queryByText('2026-09-01')).not.toBeInTheDocument();
  expect(screen.queryByText('2026-10-01')).not.toBeInTheDocument();
});
it('수납 없는 청구와 취소 청구는 수납일을 추정하지 않는다', () => {
  const view = render(<BillPaymentDates bill={bill} payments={[]} />);
  expect(screen.getByText('—')).toBeInTheDocument();
  view.rerender(<BillPaymentDates bill={{ ...bill, status: 'cancelled' }} payments={[payment]} />);
  expect(screen.getByText('—')).toBeInTheDocument();
  expect(screen.queryByText('2026-11-02')).not.toBeInTheDocument();
});
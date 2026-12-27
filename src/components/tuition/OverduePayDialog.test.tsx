import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { OverduePayDialog } from './OverduePayDialog';

const rpc = vi.hoisted(() => vi.fn());
vi.mock('@/integrations/supabase/client', () => ({ supabase: { rpc, from: () => {
  const q: any = { select: () => q, eq: () => q, neq: () => q, or: () => q, is: () => q, order: () => q, range: () => Promise.resolve({ data: [], error: null }) };
  return q;
} } }));
vi.mock('./overpaymentConfirm', () => ({ confirmOverpayment: async () => '' }));
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() }));
vi.mock('sonner', () => ({ toast }));
beforeEach(() => { rpc.mockReset().mockResolvedValue({ data: 'p1', error: null }); toast.error.mockReset(); });

it('사유가 비어 있으면 수납을 저장하지 않고, 고른 문구는 고쳐서 저장된다', async () => {
  const onSaved = vi.fn();
  render(<OverduePayDialog target={{ studentId: 's1', name: '가상학생', month: '2031-03', required: 330000, paid: 0 }} onClose={vi.fn()} onSaved={onSaved} />);
  const save = screen.getByRole('button', { name: '수납 처리' });
  fireEvent.click(save);
  expect(toast.error).toHaveBeenCalledWith('사유를 입력해 주세요');
  expect(rpc).not.toHaveBeenCalled();

  fireEvent.click(screen.getByRole('button', { name: '현금 수령' }));
  const box = screen.getByLabelText('사유 (필수)');
  expect(box).toHaveValue('현금 수령');
  fireEvent.change(box, { target: { value: '현금 수령, 어머니 방문' } });
  fireEvent.click(save);
  await waitFor(() => expect(onSaved).toHaveBeenCalled());
  expect(rpc).toHaveBeenCalledWith('record_tuition_payment', expect.objectContaining({ p_student_id: 's1', p_billing_month: '2031-03', p_amount: 330000, p_reason: '현금 수령, 어머니 방문' }));
});

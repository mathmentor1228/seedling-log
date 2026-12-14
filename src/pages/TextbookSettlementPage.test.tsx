import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { TextbookSettlement } from './TextbookSettlementPage';

const rpc = vi.fn();
const order = { textbook_name: '가상 자체교재', is_inhouse: true, inhouse_author: '이재진', requested_by_name: '이재진' };
const dist = (id: string, paid_at: string | null, extra = {}) => ({ id, student_id: `student-${id}`, student_name: `가상${id}`, quantity: 1, total_amount: 20000, payment_status: '수납완료', paid_at, created_at: '2026-12-01T03:00:00Z', billed_at: null, depositor_name: null, textbook_orders: order, ...extra });
const tables: Record<string, unknown[]> = {
  textbook_distributions: [
    dist('A', '2026-12-01T03:00:00Z'),
    dist('B', '2026-12-03T03:00:00Z'),
    dist('C', '2026-12-10T03:00:00Z'), // 마감일 뒤 입금
    dist('D', '2026-11-20T03:00:00Z'), // 이미 정산됨
    dist('E', '2026-12-01T03:00:00Z', { textbook_orders: { ...order, is_inhouse: false, inhouse_author: null } }),
    dist('F', null, { payment_status: '미납', created_at: '2026-12-02T03:00:00Z', billed_at: '2026-12-03T03:00:00Z' }),
    dist('G', null, { payment_status: '미납', created_at: '2026-12-06T03:00:00Z' }),
    dist('H', null, { payment_status: '미납', textbook_orders: { ...order, inhouse_author: '서미정' } }),
  ],
  textbook_settlements: [{ id: 's1', teacher_name: '이재진', scope: 'inhouse', cutoff_date: '2026-11-30', settlement_date: '2026-12-01', total_amount: 20000, item_count: 1, note: '11월 정산', created_by_name: '원장', created_at: '2026-12-01T05:00:00Z' }],
  textbook_settlement_items: [{ id: 'i1', settlement_id: 's1', distribution_id: 'D', student_name: '가상D', textbook_name: '가상 자체교재', quantity: 1, amount: 20000, paid_at: '2026-11-20T03:00:00Z', depositor_name: null }],
};
vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    rpc: (...a: unknown[]) => rpc(...a),
    from: (table: string) => {
      const q: any = { select: () => q, eq: () => q, in: () => q, order: () => q, limit: () => q, then: (r: (v: unknown) => unknown) => Promise.resolve({ data: tables[table] || [], error: null }).then(r) };
      return q;
    },
  },
}));

describe('교재비 정산 화면', () => {
  beforeEach(() => { rpc.mockReset(); rpc.mockResolvedValue({ data: 'new', error: null }); });

  it('마감일까지 입금된 미정산 내역만 보여 주고, 정산 기준일과 함께 그 내역만 기록한다', async () => {
    render(
      <MemoryRouter initialEntries={['/admin/textbook-settlements?cutoff=2026-12-05']}>
        <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><TextbookSettlement /></QueryClientProvider>
      </MemoryRouter>,
    );
    expect(await screen.findByText('가상A')).toBeInTheDocument();
    expect(screen.getByText('가상B')).toBeInTheDocument();
    expect(screen.queryByText('가상C')).not.toBeInTheDocument();
    expect(screen.queryByText('가상D')).not.toBeInTheDocument();
    expect(screen.queryByText('가상E')).not.toBeInTheDocument();
    expect(screen.getByText(/마감일 뒤에 입금된 1건 · 20,000원/)).toBeInTheDocument();
    expect(screen.getByText(/정산 1회 · 누적 20,000원/)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('정산 기준일'), { target: { value: '2026-12-07' } });
    fireEvent.click(screen.getByRole('button', { name: /2건 · 40,000원 정산 기록/ }));
    await waitFor(() => expect(rpc).toHaveBeenCalledTimes(1));
    expect(rpc).toHaveBeenCalledWith('create_textbook_settlement', {
      p_teacher_name: '이재진', p_scope: 'inhouse', p_cutoff_date: '2026-12-05', p_settlement_date: '2026-12-07',
      p_note: '', p_distribution_ids: ['A', 'B'],
    });
  });

  it('미납 명단을 선택하면 해당 학생과 금액만 보여 주고 정산 기록은 만들지 않는다', async () => {
    render(
      <MemoryRouter initialEntries={['/admin/textbook-settlements?cutoff=2026-12-05&view=unpaid']}>
        <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><TextbookSettlement /></QueryClientProvider>
      </MemoryRouter>,
    );
    expect(await screen.findByText('가상F')).toBeInTheDocument();
    expect(screen.getByText('교재비 미납 명단')).toBeInTheDocument();
    expect(screen.getByText('1명 · 1건 · 20,000원')).toBeInTheDocument();
    expect(screen.getByText('청구 완료')).toBeInTheDocument();
    expect(screen.queryByText('가상G')).not.toBeInTheDocument();
    expect(screen.queryByText('가상H')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /정산 기록$/ })).not.toBeInTheDocument();
    expect(screen.getByText(/정산 1회 · 누적 20,000원/)).toBeInTheDocument();
    expect(rpc).not.toHaveBeenCalled();
  });
});

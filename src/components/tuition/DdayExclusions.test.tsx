import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, expect, it, vi } from 'vitest';
import { DdayExclusions } from './DdayExclusions';

const state = vi.hoisted(() => ({ excluded: false, fail: false, writes: [] as string[] }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { from: (table: string) => {
  let action = 'read';
  let offset = 0;
  const q: any = {
    select: () => q, order: () => q, ilike: () => q, limit: () => q, eq: () => q,
    range: (from: number) => { offset = from; return q; },
    insert: () => { action = 'insert'; return q; }, delete: () => { action = 'delete'; return q; },
    then: (resolve: any) => {
      if (action !== 'read') {
        state.writes.push(action);
        if (!state.fail) state.excluded = action === 'insert';
        return Promise.resolve({ data: state.fail ? null : [{ student_id: 'virtual' }], error: state.fail ? new Error('failed') : null }).then(resolve);
      }
      return Promise.resolve({ data: table === 'students' ? [{ id: 'virtual', name: '가상학생', school: '가상학교', grade: '고1' }]
        : state.excluded && offset === 0 ? [{ student_id: 'virtual', students: { name: '가상학생', school: '가상학교', grade: '고1' } }] : [], error: null }).then(resolve);
    },
  }; return q;
} } }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
beforeEach(() => { state.excluded = false; state.fail = false; state.writes = []; });
const mount = (onChange = vi.fn()) => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><DdayExclusions onChange={onChange} /></QueryClientProvider>);
it('학생을 제외하고 다시 열어도 유지되며 해제하면 목록에서 빠진다', async () => {
  const first = mount();
  fireEvent.change(screen.getByLabelText('안내 제외 학생 이름 검색'), { target: { value: '가상' } });
  fireEvent.click(await screen.findByRole('button', { name: '계속 제외' }));
  await screen.findByText('계속 제외 중 1명');
  first.unmount();
  mount();
  await screen.findByText('계속 제외 중 1명');
  fireEvent.click(screen.getByRole('button', { name: '제외 해제' }));
  await screen.findByText('계속 제외 중 0명');
  expect(state.writes).toEqual(['insert', 'delete']);
});
it('저장 실패는 성공으로 표시하거나 미리보기를 변경하지 않는다', async () => {
  const onChange = vi.fn(); state.fail = true;
  mount(onChange);
  fireEvent.change(screen.getByLabelText('안내 제외 학생 이름 검색'), { target: { value: '가상' } });
  fireEvent.click(await screen.findByRole('button', { name: '계속 제외' }));
  await waitFor(() => expect(state.writes).toEqual(['insert']));
  expect(onChange).not.toHaveBeenCalled();
  expect(state.excluded).toBe(false);
});
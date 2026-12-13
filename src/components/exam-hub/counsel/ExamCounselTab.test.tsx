import { render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { ExamCounselTab } from './ExamCounselTab';

vi.mock('./ClassFeedbackSummary', () => ({ ClassFeedbackSummary: () => null }));
vi.mock('./AdmissionReferencePanel', () => ({ AdmissionReferencePanel: () => null }));
vi.mock('./CounselPrepSheet', () => ({ CounselPrepSheet: () => null }));
vi.mock('@/integrations/supabase/client', () => ({
  supabase: { from: (table: string) => {
    const student = (id: string, grade_year: number, school_level = '고등') => ({ id, name: id, grade: String(grade_year), grade_year, school_level, school: '가상학교', enrollment_status: '재학' });
    const data = table === 'student_courses' ? [student('가상고1', 1), student('가상고2', 2), student('가상고3', 3), student('가상중1', 1, '중등')].map(students => ({ is_active: true, students }))
      : table === 'exam_counsel_slots' ? [{ id: 'slot', slot_date: '2026-12-14', start_time: '18:00', end_time: '18:15', is_open: true, teacher_id: 'admin' }]
      : table === 'exam_counsel_no_time' ? [{ student_id: '가상고2', note: '가상 고2 가능 시간' }, { student_id: '가상중1', note: '가상 중1 가능 시간' }]
      : [];
    const query = { select: () => query, eq: () => query, in: () => query, order: () => query, is: () => query, then: (resolve: (r: unknown) => unknown) => Promise.resolve({ data, error: null }).then(resolve) };
    return query;
  } },
}));

describe('상담명단 화면', () => {
  it('미신청 명단·시간 없음 명단·학생 넣기에 현재 고1·고2만 표시한다', async () => {
    render(<MemoryRouter><QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><ExamCounselTab isAdmin userId="admin" /></QueryClientProvider></MemoryRouter>);
    expect(await screen.findByText(/현재 고1·고2 수학 재원생 2명/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '가상고1' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '가상고2' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '가상고3' })).not.toBeInTheDocument();
    expect(screen.queryByText('가상 중1 가능 시간')).not.toBeInTheDocument();
    const assign = screen.getByRole('combobox', { name: /칸에 학생 넣기/ });
    expect(within(assign).getByRole('option', { name: '가상고1' })).toBeInTheDocument();
    expect(within(assign).getByRole('option', { name: '가상고2' })).toBeInTheDocument();
    expect(within(assign).queryByRole('option', { name: '가상고3' })).not.toBeInTheDocument();
    expect(within(assign).queryByRole('option', { name: '가상중1' })).not.toBeInTheDocument();
  });
});
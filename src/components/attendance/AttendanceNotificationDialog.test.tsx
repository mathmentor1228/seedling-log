import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { AttendanceNotificationDialog } from './AttendanceNotificationDialog';
import { buildAttendanceNotificationMessage, formatMakeupText } from '@/lib/attendanceNotification';
const { invoke } = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { functions: { invoke } } }));
const props = { open: true, onOpenChange: vi.fn(), onSent: vi.fn(), student: { id: 'fake', name: '가상학생', status: '결석' }, subject: '수학', startTime: '18:00', absence: { reason: '개인사정', makeupDate: null, makeupTime: null } };
beforeEach(() => {
  invoke.mockReset();
  invoke.mockImplementation(async (_, { body }) => ({ data: body.dry_run ? { preview: { student_id: 'fake', student_name: '가상학생', phone_masked: '010-****-0000', teacher_name: '가상교사', duplicate: false, previous_sent_at: null, missing: [], message: buildAttendanceNotificationMessage({ type: 'absent', studentName: '가상학생', subject: body.subject, startTime: body.start_time, teacherName: '가상교사', absenceReason: body.absence_reason, makeupText: formatMakeupText(body.makeup_date, body.makeup_time, body.no_makeup) }) } } : { notification_id: 'fake' }, error: null }));
});
describe('absence makeup selection', () => {
  it('previews and sends the explicit personal no-makeup choice and allows switching back', async () => {
    render(<AttendanceNotificationDialog {...props} />);
    await waitFor(() => expect(screen.getByRole('button', { name: '알림톡 발송' })).toBeEnabled());
    fireEvent.click(screen.getByRole('button', { name: '개인 사정 · 별도 보강 없음' }));
    await waitFor(() => expect(screen.getByRole('button', { name: '알림톡 발송' })).toBeEnabled());
    expect(screen.getByText(/보강 일정: 개인 사정으로 인한 결석으로 별도 보강은 진행하지 않습니다./)).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: '보강 일정 추후 안내' }));
    await waitFor(() => expect(screen.getByText(/보강 일정은 정해지는 대로 다시 안내드리겠습니다./)).toBeVisible());
    fireEvent.click(screen.getByRole('button', { name: '개인 사정 · 별도 보강 없음' }));
    await waitFor(() => expect(screen.getByRole('button', { name: '알림톡 발송' })).toBeEnabled());
    fireEvent.click(screen.getByRole('button', { name: '알림톡 발송' }));
    await waitFor(() => expect(invoke).toHaveBeenCalledWith('send-attendance-notification', { body: expect.objectContaining({ dry_run: false, no_makeup: true, absence_reason: '개인 사정', makeup_date: null }) }));
  });
  it('does not allow no-makeup selection when a makeup is already scheduled', async () => {
    render(<AttendanceNotificationDialog {...props} absence={{ reason: '개인사정', makeupDate: '2026-12-21', makeupTime: '17:00' }} />);
    expect(screen.getByRole('button', { name: '개인 사정 · 별도 보강 없음' })).toBeDisabled();
    await waitFor(() => expect(screen.getByText(/보강 일정: 12월 21일 17:00/)).toBeVisible());
  });
});

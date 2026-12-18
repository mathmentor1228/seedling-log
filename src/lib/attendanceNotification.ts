export * from '../../supabase/functions/_shared/attendanceNotification';

export function defaultAttendanceNotificationType(status: string): import('../../supabase/functions/_shared/attendanceNotification').AttendanceNotificationType {
  return status === '지각' ? 'late' : 'not_arrived';
}

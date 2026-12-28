export function netStudyMinutes(hours: string, minutes: string): number | null {
  if (!/^\d+$/.test(hours) || !/^\d+$/.test(minutes)) return null;
  const h = Number(hours), m = Number(minutes);
  return h >= 0 && m >= 0 && m < 60 && h * 60 + m <= 1440 ? h * 60 + m : null;
}
export function proofCountError(count: number, required: boolean): string | null {
  return count > 3 || count < (required ? 1 : 0) ? '사진은 과제당 1~3장을 선택해 주세요.' : null;
}
export function runningmateState(status: string): string {
  return status === 'completed' ? '하원' : status === 'in_progress' ? '공부 중' : '등원 전';
}
export function taskState(status: string): string {
  return ({ todo: '할 일', submitted: '제출 완료', passed: '통과', redo: '다시 하기' } as Record<string, string>)[status] || '할 일';
}
export function belowFiveHours(minutes: number | null): boolean { return minutes !== null && minutes < 300; }
export function seoulDate(now = new Date()): string { return new Date(now.getTime() + 9 * 3600000).toISOString().slice(0, 10); }
export function weekStart(date: string): string {
  const d = new Date(date + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() - (d.getUTCDay() + 6) % 7);
  return d.toISOString().slice(0, 10);
}

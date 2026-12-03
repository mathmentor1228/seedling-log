/** 첫 수업일(YYYY-MM-DD)의 '일'을 원비 결제일 기본값으로 사용 */
export function firstLessonPaymentDay(firstDate: string | null | undefined): number | null {
  if (!firstDate || !/^\d{4}-\d{2}-\d{2}/.test(firstDate)) return null;
  const d = Number(firstDate.slice(8, 10));
  return d >= 1 && d <= 31 ? d : null;
}

/** 퇴원·휴학에서 재등원으로 바뀌는 경우에만 결제일을 다시 잡는다 */
export function isReenrollment(prevStatus: string | null | undefined, nextStatus: string | null | undefined): boolean {
  return nextStatus === '재등원' && (prevStatus === '퇴원' || prevStatus === '휴학');
}

export function reenrollReason(date: string): string {
  return `재등원(${date}) 기준 결제일 변경`;
}

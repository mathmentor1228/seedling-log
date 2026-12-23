// SIGNUP-HUB-V1: '신청·임시 배정' 날짜별 화면의 규칙 (화면·저장과 분리된 순수 함수)

export interface HubEntry { student_id: string | null; student_name: string }
export interface HubSlot { capacity: number; entries: HubEntry[] }
export interface HubStudent { id: string; name: string }

const pad = (n: number) => String(n).padStart(2, '0');
const DAYS = ['일', '월', '화', '수', '목', '금', '토'];

/** 한국 시간 기준 오늘 (yyyy-MM-dd) */
export function todayKst(now: Date = new Date()): string {
  return new Date(now.getTime() + 9 * 3600 * 1000).toISOString().slice(0, 10);
}

export function isDateStr(v: string | null | undefined): v is string {
  return !!v && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`));
}

export function shiftDate(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function dayOfWeek(date: string): string {
  return DAYS[new Date(`${date}T00:00:00Z`).getUTCDay()];
}

export function dateLabel(date: string): string {
  const [, m, d] = date.split('-').map(Number);
  return `${m}월 ${d}일 (${dayOfWeek(date)})`;
}

/** 접미사(_M, _H)를 뗀 이름 */
export const baseName = (name: string) => name.trim().replace(/_[A-Z]$/, '');

/** 신청자 이름과 딱 한 명만 맞을 때만 재원생으로 연결한다 (동명이인은 직접 고르게 둔다) */
export function autoMatchStudent(name: string, roster: HubStudent[]): string | null {
  const nm = (name || '').trim();
  if (!nm) return null;
  const hit = roster.filter(s => s.name === nm || baseName(s.name) === nm);
  return hit.length === 1 ? hit[0].id : null;
}

export const seatsLeft = (slot: HubSlot) => Math.max(0, slot.capacity - slot.entries.length);

/** 신청 시간은 분 단위로 자유롭게 입력하며, 종료 시간은 생략할 수 있다. */
export function signupTimeError(start: string, end: string): string | null {
  const valid = (t: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(t);
  if (!valid(start)) return '시작 시간을 입력해 주세요.';
  if (end && (!valid(end) || end <= start)) return '끝 시간은 시작 시간보다 늦어야 합니다.';
  return null;
}

/** 직접 추가도 링크 신청과 같은 규칙: 정원이 찼거나 이미 있는 학생이면 넣지 않는다 */
export function directAddCheck(slot: HubSlot, student: HubStudent): { ok: true } | { ok: false; reason: 'full' | 'duplicate' } {
  const dup = slot.entries.some(e =>
    (e.student_id && e.student_id === student.id) ||
    (!e.student_id && baseName(e.student_name) === baseName(student.name)));
  if (dup) return { ok: false, reason: 'duplicate' };
  if (seatsLeft(slot) <= 0) return { ok: false, reason: 'full' };
  return { ok: true };
}

/** 30분 단위 시각 목록 (끝 시각 포함) */
export function timeOptions(from = '09:00', to = '22:00'): string[] {
  const toMin = (t: string) => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
  const out: string[] = [];
  for (let m = toMin(from); m <= toMin(to); m += 30) out.push(`${pad(Math.floor(m / 60))}:${pad(m % 60)}`);
  return out;
}

/** 강의실 임시 배정 길이(30분 칸 수). 끝이 시작보다 늦지 않으면 null */
export function roomSpan(start: string, end: string): number | null {
  if (!start || !end) return null;
  const toMin = (t: string) => { const [h, m] = t.slice(0, 5).split(':').map(Number); return h * 60 + m; };
  const diff = toMin(end) - toMin(start);
  if (diff <= 0 || diff % 30 !== 0) return null;
  return diff / 30;
}

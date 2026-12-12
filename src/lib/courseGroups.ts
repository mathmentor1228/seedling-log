// COURSE-APPLY-GROUPS-V1: 같은 학생의 신청을 묶고 집계·명단 기준 신청을 고르는 규칙 (읽기 전용 계산).
// 같은 재원생(student_id)에 연결되고 시즌도 같을 때만 "확인된 그룹"이다. 이름·연락처만 같아서는 합치지 않는다.
import { regularLabel, type CourseApplication, type RegularItem, type SpecialItem } from './courseApplications';

const asList = <T,>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);
const nameKey = (name: string) => (name || '').replace(/\s+/g, '');
const time = (a: Pick<CourseApplication, 'created_at'>) => new Date(a.created_at).getTime() || 0;
const active = (a: Pick<CourseApplication, 'status'>) => a.status !== '취소';

export const PARENT = '학부모';
export const STUDENT = '학생';

/** 확인된 그룹 열쇠: 연결한 재원생 + 시즌. 연결이 없으면 null (혼자 선다) */
export function confirmedGroupKey(app: Pick<CourseApplication, 'student_id' | 'season'>): string | null {
  return app.student_id ? `${app.season}|${app.student_id}` : null;
}

export type DiffItem = { label: string; parent: string; student: string };
export type GroupDiff = { studentAppId: string; items: DiffItem[]; message: string };

export type ApplicationRole = 'basis' | 'superseded' | 'cancelled';
export type ApplicationInfo = {
  role: ApplicationRole;
  /** 같은 확인된 그룹의 활성 신청 수 (자기 포함). 그룹이 아니면 1 */
  groupSize: number;
  /** 이 신청 대신 기준이 된 신청 */
  basisId: string | null;
  /** 같은 이름의 다른 신청이 있는데 같은 재원생으로 확인되지 않음 */
  needsIdentityCheck: boolean;
  /** 학부모 기준 신청에만: 같은 그룹의 최신 학생 신청과 다른 점 */
  diff: GroupDiff | null;
};

const latest = (apps: CourseApplication[]) => apps.reduce<CourseApplication | null>((best, a) => (!best || time(a) > time(best) ? a : best), null);

/** 그룹의 기준 신청: 취소를 빼고, 가장 최근 학부모 신청. 학부모 신청이 없으면 가장 최근 신청 */
export function pickBasis(group: CourseApplication[]): CourseApplication | null {
  const alive = group.filter(active);
  return latest(alive.filter((a) => a.applicant === PARENT)) || latest(alive);
}

/** summary_text의 "특강비 납부 방법:" 줄 */
export function specialPaymentMethod(summaryText: string): string {
  const m = /특강비\s*납부\s*방법\s*[::]\s*([^\n\r]*)/.exec(summaryText || '');
  return m ? m[1].replace(/\s+/g, ' ').trim() : '';
}

const regularText = (app: CourseApplication) =>
  asList<RegularItem>(app.regular).filter((r) => r?.name).map((r) => regularLabel(r) + (r.time ? ` · ${r.time}` : '')).sort().join(' / ');
const specialText = (app: CourseApplication) =>
  asList<SpecialItem>(app.special).filter((s) => s?.name).map((s) => s.name.trim()).sort().join(' / ');
const yesNo = (v: boolean) => (v ? '신청' : '신청 안 함');

/** 받침이 있으면 '이', 없으면 '가' */
function subjectParticle(word: string): string {
  const code = word.charCodeAt(word.length - 1) - 0xac00;
  if (code < 0 || code > 11171) return '이';
  return code % 28 === 0 ? '가' : '이';
}

/** 학부모님께 확인할 문구: 달라진 항목 이름만 담는다 (연락처·이름 등 개인정보 없음) */
export function parentConfirmMessage(labels: string[]): string {
  const joined = labels.join(', ');
  return `수강신청 내용 중 ${joined}${subjectParticle(joined)} 달라 확인드립니다. 현재 학부모님 신청을 기준으로 두었습니다. 그대로 진행할지, 수정할 항목이 있는지 알려주세요.`;
}

/** 학부모 신청과 학생 신청에서 달라진 항목만 */
export function diffApplications(parent: CourseApplication, student: CourseApplication): DiffItem[] {
  const pairs: [string, string, string][] = [
    ['학년', parent.grade, student.grade],
    ['정규 과목·옵션', regularText(parent), regularText(student)],
    ['특강', specialText(parent), specialText(student)],
    ['러닝메이트', yesNo(!!parent.running_mate), yesNo(!!student.running_mate)],
    ['형제·남매 할인', parent.sibling ? '체크' : '없음', student.sibling ? '체크' : '없음'],
    ['특강비 납부 방법', specialPaymentMethod(parent.summary_text), specialPaymentMethod(student.summary_text)],
  ];
  return pairs.filter(([, p, s]) => p !== s).map(([label, p, s]) => ({ label, parent: p || '없음', student: s || '없음' }));
}

export type Resolution = {
  /** 집계·명단에 쓰는 신청 (학년 거르기 전에 고른다) */
  basis: CourseApplication[];
  info: Map<string, ApplicationInfo>;
  /** 원본은 남아 있지만 집계에서 빠진 활성 신청 수 */
  superseded: number;
  cancelled: number;
};

export function resolveApplications(apps: CourseApplication[]): Resolution {
  const groups = new Map<string, CourseApplication[]>();
  for (const a of apps) {
    const key = confirmedGroupKey(a);
    if (!key) continue;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(a);
  }

  // 같은 시즌·같은 이름인 활성 신청 (동일인 확인용)
  const sameName = new Map<string, CourseApplication[]>();
  for (const a of apps) {
    if (!active(a)) continue;
    const k = `${a.season}|${nameKey(a.student_name)}`;
    if (!sameName.has(k)) sameName.set(k, []);
    sameName.get(k)!.push(a);
  }

  const info = new Map<string, ApplicationInfo>();
  const basis: CourseApplication[] = [];
  let superseded = 0;
  let cancelled = 0;

  for (const a of apps) {
    if (!active(a)) {
      cancelled += 1;
      info.set(a.id, { role: 'cancelled', groupSize: 1, basisId: null, needsIdentityCheck: false, diff: null });
      continue;
    }
    const key = confirmedGroupKey(a);
    const group = key ? groups.get(key)!.filter(active) : [a];
    const chosen = key ? pickBasis(group)! : a;
    const others = (sameName.get(`${a.season}|${nameKey(a.student_name)}`) || []).filter((b) => b.id !== a.id);
    // 둘 다 재원생에 연결돼 있으면 같은 학생(그룹)이거나 확인된 다른 학생이다. 한쪽이라도 미연결이면 확인이 필요하다.
    const needsIdentityCheck = others.some((b) => !a.student_id || !b.student_id);

    let diff: GroupDiff | null = null;
    if (chosen.id === a.id && a.applicant === PARENT) {
      const student = latest(group.filter((b) => b.applicant === STUDENT));
      const items = student ? diffApplications(a, student) : [];
      if (student && items.length) diff = { studentAppId: student.id, items, message: parentConfirmMessage(items.map((i) => i.label)) };
    }

    if (chosen.id === a.id) basis.push(a); else superseded += 1;
    info.set(a.id, {
      role: chosen.id === a.id ? 'basis' : 'superseded', groupSize: group.length, basisId: chosen.id, needsIdentityCheck, diff,
    });
  }
  return { basis, info, superseded, cancelled };
}

/** 집계·명단 기준 신청만 */
export function basisApplications(apps: CourseApplication[]): CourseApplication[] {
  return resolveApplications(apps).basis;
}

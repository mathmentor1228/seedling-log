// COURSE-APPLY-V1: 수강신청 현황 화면의 집계·거르기·내려받기 규칙.
// 접수 검사 규칙은 접수 함수와 한 벌만 둔다 (supabase/functions/course-apply/validate.ts).
export * from '../../supabase/functions/course-apply/validate';
import type { CourseGrade, CourseStatus, RegularItem, SpecialItem } from '../../supabase/functions/course-apply/validate';

export type CourseApplication = {
  id: string;
  created_at: string;
  season: string;
  student_name: string;
  phone: string;
  applicant: string | null;
  grade: CourseGrade;
  regular: RegularItem[];
  special: SpecialItem[];
  running_mate: boolean;
  sibling: boolean;
  monthly_total: number | null;
  special_total: number | null;
  summary_text: string;
  status: CourseStatus;
  admin_note: string | null;
  student_id: string | null;
};

export const REGULAR_SUBJECTS = ['수학', '영어', '국어', '과학', '탐구'] as const;
export const SUBJECT_FILTERS = [...REGULAR_SUBJECTS, '특강', '러닝메이트'] as const;

const SUBJECT_BY_ID: Record<string, string> = { math: '수학', eng: '영어', kor: '국어', sci: '과학', tam: '탐구' };

/** 정규 수업 한 줄이 어느 과목인지: 안내 페이지 id 먼저, 없으면 이름으로 */
export function regularSubject(item: Pick<RegularItem, 'id' | 'name'>): string {
  const byId = SUBJECT_BY_ID[(item.id || '').trim().toLowerCase()];
  if (byId) return byId;
  const name = item.name || '';
  if (name.includes('탐구') || name.includes('물리') || name.includes('화학')) return '탐구';
  for (const s of ['수학', '영어', '국어', '과학']) if (name.includes(s)) return s;
  return name.trim() || '기타';
}

export function regularLabel(item: RegularItem) {
  return item.option ? `${item.name}(${item.option})` : item.name;
}

const asList = <T,>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);

export function applicationSubjects(app: Pick<CourseApplication, 'regular'>): string[] {
  return Array.from(new Set(asList<RegularItem>(app.regular).map(regularSubject)));
}

export type CourseSummary = {
  total: number;
  cancelled: number;
  byGrade: Record<string, number>;
  bySubject: Record<string, number>;
  bySpecial: Record<string, number>;
  runningMate: number;
};

/** 취소한 신청은 건수·인원에서 빼고 따로 센다 */
export function summarizeApplications(apps: CourseApplication[]): CourseSummary {
  const out: CourseSummary = { total: 0, cancelled: 0, byGrade: {}, bySubject: {}, bySpecial: {}, runningMate: 0 };
  for (const app of apps) {
    if (app.status === '취소') { out.cancelled += 1; continue; }
    out.total += 1;
    out.byGrade[app.grade] = (out.byGrade[app.grade] || 0) + 1;
    for (const s of applicationSubjects(app)) out.bySubject[s] = (out.bySubject[s] || 0) + 1;
    for (const name of new Set(asList<SpecialItem>(app.special).map((s) => s.name))) {
      out.bySpecial[name] = (out.bySpecial[name] || 0) + 1;
    }
    if (app.running_mate) out.runningMate += 1;
  }
  return out;
}

const nameKey = (name: string) => (name || '').replace(/\s+/g, '');

/** 같은 이름이 두 줄 이상이면 "중복 신청" 표시 (지우지는 않는다) */
export function duplicateNames(apps: Pick<CourseApplication, 'student_name'>[]): Set<string> {
  const counts = new Map<string, number>();
  for (const a of apps) counts.set(nameKey(a.student_name), (counts.get(nameKey(a.student_name)) || 0) + 1);
  return new Set([...counts].filter(([, n]) => n >= 2).map(([k]) => k));
}

export function isDuplicate(app: Pick<CourseApplication, 'student_name'>, dups: Set<string>) {
  return dups.has(nameKey(app.student_name));
}

export type CourseFilters = { grade?: string; subject?: string; status?: string; q?: string };

export function filterApplications(apps: CourseApplication[], f: CourseFilters): CourseApplication[] {
  const q = nameKey(f.q || '');
  return apps.filter((app) => {
    if (f.grade && app.grade !== f.grade) return false;
    if (f.status && app.status !== f.status) return false;
    if (q && !nameKey(app.student_name).includes(q)) return false;
    if (f.subject) {
      if (f.subject === '특강') return asList(app.special).length > 0;
      if (f.subject === '러닝메이트') return app.running_mate;
      return applicationSubjects(app).includes(f.subject);
    }
    return true;
  });
}

/** 재원생 이름 뒤 구분 꼬리(_H, _M)를 떼고 같은 이름인지 본다 */
export function sameStudentName(applicationName: string, studentName: string) {
  return nameKey(applicationName) === nameKey((studentName || '').replace(/_[A-Za-z0-9]+$/, ''));
}

/** 엑셀이 숫자로 읽어 앞자리 0을 떼지 않게, 하이픈 없는 휴대폰 번호는 하이픈을 넣어 내보낸다 */
export function phoneForExport(phone: string): string {
  const p = (phone || '').trim();
  if (/^01\d{9}$/.test(p)) return `${p.slice(0, 3)}-${p.slice(3, 7)}-${p.slice(7)}`;
  if (/^01\d{8}$/.test(p)) return `${p.slice(0, 3)}-${p.slice(3, 6)}-${p.slice(6)}`;
  return p;
}

// 엑셀이 수식으로 읽지 않게 막고, 쉼표·따옴표·줄바꿈을 감싼다.
function csvCell(value: unknown): string {
  let s = value === null || value === undefined ? '' : String(value);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function applicationsToCsv(
  apps: CourseApplication[],
  opts: { formatDate: (iso: string) => string; studentName?: (id: string | null) => string },
): string {
  const header = ['접수 시각', '학년', '이름', '연락처', '신청자', '정규 수업', '특강', '러닝메이트', '형제 할인', '한 달 수강료', '특강비 합계', '상태', '메모', '연결한 재원생'];
  const rows = apps.map((a) => [
    opts.formatDate(a.created_at), a.grade, a.student_name, phoneForExport(a.phone), a.applicant || '',
    asList<RegularItem>(a.regular).map(regularLabel).join(' / '),
    asList<SpecialItem>(a.special).map((s) => s.name).join(' / '),
    a.running_mate ? '신청' : '', a.sibling ? '예' : '',
    a.monthly_total ?? '', a.special_total ?? '', a.status, a.admin_note || '',
    opts.studentName?.(a.student_id) || '',
  ]);
  // 맨 앞 BOM: 엑셀에서 한글이 깨지지 않게
  return '\uFEFF' + [header, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n');
}

// COURSE-APPLY-ROSTER-V1: 수강신청을 "수업별 명단"과 "아이별 표"로 다시 묶는 규칙 (읽기 전용 계산).
import {
  COURSE_GRADES, REGULAR_SUBJECTS, digitsOnly, phoneForExport, regularSubject,
  type CourseApplication, type RegularItem, type SpecialItem,
} from './courseApplications';

export const RUNNING_MATE_CLASS = '겨울 러닝메이트';

const asList = <T,>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);
const nameKey = (name: string) => (name || '').replace(/\s+/g, '');
const ko = (a: string, b: string) => a.localeCompare(b, 'ko');
const personKey = (a: Pick<CourseApplication, 'student_name' | 'phone'>) => `${nameKey(a.student_name)}|${digitsOnly(a.phone)}`;

/** 명단 대상: 취소를 빼고, 같은 이름·연락처는 가장 늦게 접수한 신청만 남긴다 */
export function rosterApplications(apps: CourseApplication[]): CourseApplication[] {
  const latest = new Map<string, CourseApplication>();
  for (const app of apps) {
    if (app.status === '취소') continue;
    const prev = latest.get(personKey(app));
    if (!prev || new Date(app.created_at).getTime() > new Date(prev.created_at).getTime()) latest.set(personKey(app), app);
  }
  return [...latest.values()];
}

/** 이름은 같은데 연락처가 다른 신청이 있는 이름 (동명이인 확인 표시용) */
export function homonymNames(roster: Pick<CourseApplication, 'student_name' | 'phone'>[]): Set<string> {
  const phones = new Map<string, Set<string>>();
  for (const a of roster) {
    const k = nameKey(a.student_name);
    if (!phones.has(k)) phones.set(k, new Set());
    phones.get(k)!.add(digitsOnly(a.phone));
  }
  return new Set([...phones].filter(([, set]) => set.size >= 2).map(([k]) => k));
}

export function isHomonym(app: Pick<CourseApplication, 'student_name'>, homonyms: Set<string>) {
  return homonyms.has(nameKey(app.student_name));
}

export type RosterClass = {
  key: string;
  grade: string;
  kind: 'regular' | 'special' | 'mate';
  name: string;
  time: string;
  students: CourseApplication[];
};
export type MathCount = { one: number; two: number };
export type RosterGrade = { grade: string; classes: RosterClass[]; math: MathCount };

/** "수학 (대수 + 기하)" → 2, "수학 (대수)"·"수학" → 1 */
export function mathSubjectCount(name: string): number {
  const inside = /\(([^)]*)\)/.exec(name || '')?.[1];
  if (!inside) return 1;
  return Math.max(1, inside.split(/[+,]/).filter((p) => p.trim()).length);
}

const subjectRank = (item: Pick<RegularItem, 'id' | 'name'>) => {
  const i = (REGULAR_SUBJECTS as readonly string[]).indexOf(regularSubject(item));
  return i < 0 ? REGULAR_SUBJECTS.length : i;
};

/** 학년 → 수업 이름으로 묶는다. 순서: 정규(수학·영어·국어·과학·탐구), 특강, 러닝메이트 */
export function buildRoster(apps: CourseApplication[]): RosterGrade[] {
  const roster = rosterApplications(apps);
  const grades = [...COURSE_GRADES, ...Array.from(new Set(roster.map((a) => a.grade))).filter((g) => !(COURSE_GRADES as readonly string[]).includes(g))];
  const out: RosterGrade[] = [];
  for (const grade of grades) {
    const inGrade = roster.filter((a) => a.grade === grade);
    if (!inGrade.length) continue;
    const classes = new Map<string, RosterClass & { rank: number; times: string[] }>();
    const math: MathCount = { one: 0, two: 0 };
    const add = (kind: RosterClass['kind'], name: string, rank: number, time: string | null, app: CourseApplication) => {
      const key = `${grade}|${kind}|${name}`;
      if (!classes.has(key)) classes.set(key, { key, grade, kind, name, time: '', students: [], rank, times: [] });
      const c = classes.get(key)!;
      if (!c.students.includes(app)) c.students.push(app);
      if (time && !c.times.includes(time)) c.times.push(time);
    };
    for (const app of inGrade) {
      let mathMax = 0;
      for (const r of asList<RegularItem>(app.regular)) {
        if (!r?.name) continue;
        add('regular', r.name.trim(), subjectRank(r), r.time, app);
        if (regularSubject(r) === '수학') mathMax = Math.max(mathMax, mathSubjectCount(r.name));
      }
      if (mathMax === 1) math.one += 1;
      else if (mathMax >= 2) math.two += 1;
      for (const s of asList<SpecialItem>(app.special)) if (s?.name) add('special', s.name.trim(), 0, null, app);
      if (app.running_mate) add('mate', RUNNING_MATE_CLASS, 0, null, app);
    }
    const kindRank = { regular: 0, special: 1, mate: 2 } as const;
    const sorted = [...classes.values()]
      .sort((a, b) => kindRank[a.kind] - kindRank[b.kind] || a.rank - b.rank || ko(a.name, b.name))
      .map(({ rank: _r, times, ...c }) => ({
        ...c,
        time: times.join(' / '),
        students: [...c.students].sort((a, b) => ko(a.student_name, b.student_name) || ko(a.phone, b.phone)),
      }));
    out.push({ grade, classes: sorted, math });
  }
  return out;
}

/** "수업 이름 (N명): 이름, 이름, …" */
export function rosterCopyText(c: Pick<RosterClass, 'name' | 'students'>): string {
  return `${c.name} (${c.students.length}명): ${c.students.map((s) => s.student_name).join(', ')}`;
}

function csvCell(value: unknown): string {
  let s = value === null || value === undefined ? '' : String(value);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** 한 아이가 세 수업을 신청했으면 세 줄 */
export function rosterToCsv(grades: RosterGrade[], formatDate: (iso: string) => string): string {
  const header = ['학년', '수업', '시간', '이름', '연락처', '신청자', '상태', '접수 시각'];
  const rows = grades.flatMap((g) => g.classes.flatMap((c) => c.students.map((s) => [
    g.grade, c.name, c.time, s.student_name, phoneForExport(s.phone), s.applicant || '', s.status, formatDate(s.created_at),
  ])));
  return '\uFEFF' + [header, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n');
}

/** 표 칸에 적을 짧은 이름: "수학 (대수 + 기하)" → "대수+기하", "국어 평가원 기출 분석 특강" → "국어 기출" */
export function shortRegularName(name: string): string {
  const inside = /\(([^)]*)\)/.exec(name || '')?.[1];
  return (inside ? inside.replace(/\s*\+\s*/g, '+') : name || '').trim();
}
export function shortSpecialName(name: string): string {
  const short = (name || '').replace(/평가원|분석|겨울|특강/g, ' ').replace(/\s+/g, ' ').trim();
  return short || (name || '').trim();
}

export type StudentRosterRow = {
  app: CourseApplication;
  math: string; eng: string; kor: string; sci: string; special: string;
  runningMate: boolean;
};

/** 아이별 표: 학년 → 이름 순 */
export function studentRosterRows(apps: CourseApplication[]): StudentRosterRow[] {
  const gradeRank = (g: string) => { const i = (COURSE_GRADES as readonly string[]).indexOf(g); return i < 0 ? COURSE_GRADES.length : i; };
  return rosterApplications(apps)
    .sort((a, b) => gradeRank(a.grade) - gradeRank(b.grade) || ko(a.student_name, b.student_name) || ko(a.phone, b.phone))
    .map((app) => {
      const of = (...subjects: string[]) => asList<RegularItem>(app.regular)
        .filter((r) => r?.name && subjects.includes(regularSubject(r))).map((r) => shortRegularName(r.name)).join(', ');
      return {
        app, math: of('수학'), eng: of('영어'), kor: of('국어'), sci: of('과학', '탐구'),
        special: asList<SpecialItem>(app.special).filter((s) => s?.name).map((s) => shortSpecialName(s.name)).join(', '),
        runningMate: !!app.running_mate,
      };
    });
}

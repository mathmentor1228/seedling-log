// COURSE-APPLY-V1: 수강신청 접수 규칙. 접수 함수와 앱 시험이 같은 파일을 쓴다 (Deno 전용 코드 금지).
export const COURSE_GRADES = ['예비고1', '예비고2', '예비고3'] as const;
export const COURSE_APPLICANTS = ['학생', '학부모'] as const;
export const COURSE_STATUSES = ['접수', '확인', '취소'] as const;
export const COURSE_SEASON = '2027-winter';
export const MAX_BODY_BYTES = 20 * 1024;
export const DEDUPE_WINDOW_MS = 10 * 60 * 1000;
const MAX_ITEMS = 12;
const MAX_WON = 20_000_000;

export type CourseGrade = (typeof COURSE_GRADES)[number];
export type CourseStatus = (typeof COURSE_STATUSES)[number];
export type RegularItem = { id: string; name: string; option: string | null; time: string | null; price: number | null };
export type SpecialItem = { id: string; name: string; price: number | null };

export type CourseApplicationInput = {
  student_name: string;
  phone: string;
  applicant: '학생' | '학부모' | null;
  grade: CourseGrade;
  regular: RegularItem[];
  special: SpecialItem[];
  running_mate: boolean;
  sibling: boolean;
  monthly_total: number | null;
  special_total: number | null;
  summary_text: string;
};

export type ValidationResult =
  | { ok: true; honeypot: boolean; data: CourseApplicationInput }
  | { ok: false; errors: Record<string, string> };

const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
const optStr = (v: unknown, max: number) => {
  const s = str(v);
  return s ? s.slice(0, max) : null;
};
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

// null·빈 값은 null, 그 밖에는 0 이상 정수만 통과. 잘못된 값은 undefined.
function won(v: unknown): number | null | undefined {
  if (v === null || v === undefined || v === '') return null;
  if (typeof v !== 'number' || !Number.isInteger(v) || v < 0 || v > MAX_WON) return undefined;
  return v;
}

export function digitsOnly(phone: string) {
  return (phone || '').replace(/[^0-9]/g, '');
}

/** 하이픈 유무와 상관없이 같은 번호인지 */
export function samePhone(a: string, b: string) {
  const da = digitsOnly(a);
  return da.length > 0 && da === digitsOnly(b);
}

/** 앞 신청이 다시 보내기로 볼 수 있는 시간(10분) 안인지 */
export function isWithinDedupeWindow(previousCreatedAt: string | Date, now: Date = new Date()) {
  const prev = new Date(previousCreatedAt).getTime();
  if (Number.isNaN(prev)) return false;
  const diff = now.getTime() - prev;
  return diff >= 0 && diff <= DEDUPE_WINDOW_MS;
}

// COURSE-APPLY-DEDUPE-V2: 원본은 절대 덮어쓰지 않는다. 완전히 같은 신청을 다시 보낸 경우에만 앞 접수 번호를 돌려준다.
export type StoredSubmission = CourseApplicationInput & { id: string; created_at: string; status: string; season?: string | null };

const items = <T,>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);

/** 신청 한 건의 내용 전체(이름·연락처 숫자·학년·신청자·정규·특강·러닝메이트·할인·금액·전문)를 한 줄로 */
export function submissionFingerprint(a: CourseApplicationInput): string {
  return JSON.stringify([
    str(a.student_name), digitsOnly(a.phone), a.applicant ?? null, a.grade,
    items<RegularItem>(a.regular).map((r) => [r?.id || '', r?.name ?? '', r?.option ?? null, r?.time ?? null, r?.price ?? null]),
    items<SpecialItem>(a.special).map((x) => [x?.id || '', x?.name ?? '', x?.price ?? null]),
    !!a.running_mate, !!a.sibling, a.monthly_total ?? null, a.special_total ?? null, str(a.summary_text),
  ]);
}

/**
 * 같은 시즌·이름·연락처·신청자 역할의 가장 최근 활성(취소 아님) 신청이 10분 안이고 내용까지 모두 같을 때만 그 신청을 돌려준다.
 * 역할이 다르거나 내용이 하나라도 바뀌었으면 null → 호출 쪽이 새 원본으로 저장한다.
 */
export function findResubmission(rows: StoredSubmission[], data: CourseApplicationInput, now: Date = new Date()): StoredSubmission | null {
  const latest = rows
    .filter((r) => r.status !== '취소'
      && (r.season ?? COURSE_SEASON) === COURSE_SEASON
      && str(r.student_name) === str(data.student_name)
      && samePhone(r.phone, data.phone)
      && (r.applicant ?? null) === (data.applicant ?? null))
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())[0];
  if (!latest || !isWithinDedupeWindow(latest.created_at, now)) return null;
  return submissionFingerprint(latest) === submissionFingerprint(data) ? latest : null;
}

export function validateCourseApplication(input: unknown): ValidationResult {
  if (!isObj(input)) return { ok: false, errors: { body: '신청 내용을 읽을 수 없습니다.' } };
  const errors: Record<string, string> = {};

  // 사람 눈에 안 보이는 칸: 값이 있으면 저장하지 않는다 (호출 쪽에서 성공으로 답한다)
  const honeypot = typeof input.website === 'string' ? input.website.trim().length > 0 : input.website != null && input.website !== false;

  const student_name = str(input.student_name);
  if (student_name.length < 1 || student_name.length > 20) errors.student_name = '학생 이름은 1~20자로 적어 주세요.';

  const phone = str(input.phone);
  if (!/^[0-9-]{9,13}$/.test(phone)) errors.phone = '연락처는 숫자와 하이픈만 9~13자로 적어 주세요.';

  let applicant: CourseApplicationInput['applicant'] = null;
  if (input.applicant !== undefined && input.applicant !== null && input.applicant !== '') {
    if ((COURSE_APPLICANTS as readonly unknown[]).includes(input.applicant)) applicant = input.applicant as '학생' | '학부모';
    else errors.applicant = "신청자는 '학생' 또는 '학부모'여야 합니다.";
  }

  const grade = input.grade as CourseGrade;
  if (!(COURSE_GRADES as readonly unknown[]).includes(grade)) errors.grade = '학년은 예비고1, 예비고2, 예비고3 중 하나여야 합니다.';

  const regular: RegularItem[] = [];
  const rawRegular = input.regular ?? [];
  if (!Array.isArray(rawRegular) || rawRegular.length > MAX_ITEMS) errors.regular = '정규 수업 목록이 올바르지 않습니다.';
  else {
    for (const item of rawRegular) {
      const price = isObj(item) ? won(item.price) : undefined;
      const name = isObj(item) ? str(item.name) : '';
      if (!isObj(item) || !name || name.length > 60 || price === undefined) { errors.regular = '정규 수업 목록이 올바르지 않습니다.'; break; }
      regular.push({ id: str(item.id).slice(0, 40), name, option: optStr(item.option, 80), time: optStr(item.time, 160), price });
    }
  }

  const special: SpecialItem[] = [];
  const rawSpecial = input.special ?? [];
  if (!Array.isArray(rawSpecial) || rawSpecial.length > MAX_ITEMS) errors.special = '특강 목록이 올바르지 않습니다.';
  else {
    for (const item of rawSpecial) {
      const price = isObj(item) ? won(item.price) : undefined;
      const name = isObj(item) ? str(item.name) : '';
      if (!isObj(item) || !name || name.length > 60 || price === undefined) { errors.special = '특강 목록이 올바르지 않습니다.'; break; }
      special.push({ id: str(item.id).slice(0, 40), name, price });
    }
  }

  const bool = (key: 'running_mate' | 'sibling') => {
    const v = input[key];
    if (v === undefined || v === null) return false;
    if (typeof v !== 'boolean') { errors[key] = '참/거짓 값이어야 합니다.'; return false; }
    return v;
  };
  const running_mate = bool('running_mate');
  const sibling = bool('sibling');

  const monthly_total = won(input.monthly_total);
  if (monthly_total === undefined) errors.monthly_total = '한 달 수강료가 올바르지 않습니다.';
  const special_total = won(input.special_total);
  if (special_total === undefined) errors.special_total = '특강비 합계가 올바르지 않습니다.';

  const summary_text = str(input.summary_text);
  if (summary_text.length < 1 || summary_text.length > 4000) errors.summary_text = '신청 내용은 1~4000자여야 합니다.';

  if (Object.keys(errors).length) return { ok: false, errors };
  return {
    ok: true,
    honeypot,
    data: {
      student_name, phone, applicant, grade, regular, special, running_mate, sibling,
      monthly_total: monthly_total ?? null, special_total: special_total ?? null, summary_text,
    },
  };
}

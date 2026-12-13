// EXTERNAL-CONSULT-2027: 외부 학부모 상담 신청 입력 검사 (읽기·수정 없음, 저장 전 검사만).
// 계약: {name, school, phone, grade, subjects, time, website, guardian, consent, policy, requestId}
export const EXTERNAL_CONSULT_POLICY = 'mentor-external-consult-2027-v1';
export const EXTERNAL_CONSULT_MAX_BYTES = 4096;
export const EXTERNAL_CONSULT_SUBJECTS = ['수학', '영어', '국어', '과학', '물리', '화학', '아직 미정'] as const;
export const EXTERNAL_CONSULT_UNDECIDED = '아직 미정';
// 희망 시간(한국시간): 월~금 15:00~18:00, 30분 간격 35개. 실제 날짜·예약 확정이 아니라 희망 값이다.
export const EXTERNAL_CONSULT_DAYS = ['월요일', '화요일', '수요일', '목요일', '금요일'] as const;
export const EXTERNAL_CONSULT_HOURS = ['15:00', '15:30', '16:00', '16:30', '17:00', '17:30', '18:00'] as const;
export const EXTERNAL_CONSULT_SLOT_TIMES: readonly string[] =
  EXTERNAL_CONSULT_DAYS.flatMap((d) => EXTERNAL_CONSULT_HOURS.map((h) => `${d} ${h}`));
// 한시 호환: 예전 폼을 열어 둔 세션이 깨지지 않게 받는다. 새 사이트는 위 35개만 보여 준다.
export const EXTERNAL_CONSULT_LEGACY_TIMES = ['평일 오전', '평일 오후', '평일 저녁', '주말', '시간 조율 가능'] as const;
export const EXTERNAL_CONSULT_TIMES: readonly string[] = [...EXTERNAL_CONSULT_SLOT_TIMES, ...EXTERNAL_CONSULT_LEGACY_TIMES];
// 현재 학년 기준
export const EXTERNAL_CONSULT_GRADES = {
  m3: { school_level: '중', grade_year: 3 },
  h1: { school_level: '고', grade_year: 1 },
  h2: { school_level: '고', grade_year: 2 },
} as const;

const KEYS = ['name', 'school', 'phone', 'grade', 'subjects', 'time', 'website', 'guardian', 'consent', 'policy', 'requestId'];
const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
// deno-lint-ignore no-control-regex
const CONTROL = /[\u0000-\u001f\u007f<>]/;

export type ExternalConsultEntry = {
  request_id: string;
  name: string;
  school: string;
  phone: string;
  school_level: '중' | '고';
  grade_year: number;
  subjects: string[];
  time: string;
};

export type ExternalConsultResult =
  | { ok: true; honeypot: true }
  | { ok: true; honeypot: false; entry: ExternalConsultEntry }
  | { ok: false; fields: string[] };

/** 보호자 휴대전화: 숫자만 남기고 +82는 0으로 바꾼 뒤 01X 형식만 받는다. */
export function normalizeGuardianPhone(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > 30) return null;
  if (!/^[0-9+\-\s().]+$/.test(value)) return null;
  let digits = value.replace(/[^0-9]/g, '');
  if (value.trim().startsWith('+82') && digits.startsWith('82')) digits = `0${digits.slice(2).replace(/^0/, '')}`;
  return /^01[016789][0-9]{7,8}$/.test(digits) ? digits : null;
}

const text = (value: unknown, min: number, max: number): string | null => {
  if (typeof value !== 'string') return null;
  const t = value.trim().replace(/\s+/g, ' ');
  return t.length >= min && t.length <= max && !CONTROL.test(value) ? t : null;
};

export function validateExternalConsult(body: unknown): ExternalConsultResult {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return { ok: false, fields: ['body'] };
  const b = body as Record<string, unknown>;
  const unknown = Object.keys(b).filter((k) => !KEYS.includes(k));
  if (unknown.length) return { ok: false, fields: ['unknown_field'] };

  if (typeof b.website !== 'string') return { ok: false, fields: ['website'] };
  // 숨김 칸이 채워진 요청은 저장하지 않는다.
  if (b.website.trim() !== '') return { ok: true, honeypot: true };

  const fields: string[] = [];
  const name = text(b.name, 2, 30);
  if (!name) fields.push('name');
  const school = text(b.school, 2, 40);
  if (!school) fields.push('school');
  const phone = normalizeGuardianPhone(b.phone);
  if (!phone) fields.push('phone');
  const grade = typeof b.grade === 'string' && Object.prototype.hasOwnProperty.call(EXTERNAL_CONSULT_GRADES, b.grade)
    ? EXTERNAL_CONSULT_GRADES[b.grade as keyof typeof EXTERNAL_CONSULT_GRADES] : null;
  if (!grade) fields.push('grade');

  const allowed = EXTERNAL_CONSULT_SUBJECTS as readonly string[];
  const subjects = Array.isArray(b.subjects) ? b.subjects : null;
  const subjectsOk = !!subjects && subjects.length >= 1 && subjects.length <= allowed.length
    && subjects.every((s) => typeof s === 'string' && allowed.includes(s))
    && new Set(subjects).size === subjects.length
    && (!subjects.includes(EXTERNAL_CONSULT_UNDECIDED) || subjects.length === 1);
  if (!subjectsOk) fields.push('subjects');

  const timeOk = typeof b.time === 'string' && EXTERNAL_CONSULT_TIMES.includes(b.time);
  if (!timeOk) fields.push('time');
  if (b.guardian !== true) fields.push('guardian');
  if (b.consent !== true) fields.push('consent');
  if (b.policy !== EXTERNAL_CONSULT_POLICY) fields.push('policy');
  const requestIdOk = typeof b.requestId === 'string' && UUID_V4.test(b.requestId);
  if (!requestIdOk) fields.push('requestId');

  if (fields.length) return { ok: false, fields };
  return {
    ok: true, honeypot: false,
    entry: {
      request_id: (b.requestId as string).toLowerCase(),
      name: name!, school: school!, phone: phone!,
      school_level: grade!.school_level, grade_year: grade!.grade_year,
      subjects: subjects as string[], time: b.time as string,
    },
  };
}

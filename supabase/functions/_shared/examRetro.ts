// EXAM-RETRO-COUNSEL-V1 (요청 #42): 시험 회고 · 수업 피드백 · 1:1 상담 신청 · 성적 올리기의 공통 규칙.
// 학생 앱 화면과 서버(student-data)가 같은 검사를 쓰도록 순수 함수로만 둔다. (src/lib/examRetro.ts 가 다시 내보낸다)

/** 네 단계와 상담 신청이 열리는 과목. 과목을 늘릴 때 여기만 고친다. */
export const COUNSEL_SUBJECTS: readonly string[] = ['수학'];

export const baseSubject = (s: string) =>
  s.startsWith('수학') || /대수|기하|미적분|확률/.test(s) ? '수학'
    : s.includes('영어') ? '영어'
    : s.startsWith('국어') || /화법|문학|독서/.test(s) ? '국어'
    : s.startsWith('과학') || /물리|화학|생명|지구|통합과학/.test(s) ? '과학' : s;
export const isCounselSubject = (subject: string) => COUNSEL_SUBJECTS.includes(baseSubject(subject || ''));

/** 시험 결과 행의 회차를 상담 칸과 같은 형식(2-b)으로 맞춘다. 옛 형식(2학기 + final)도 받는다. */
export function cycleKeyOf(r: { exam_year: number | null; exam_period: string | null; exam_type: string | null }): { year: number; period: string } | null {
  if (!r.exam_year || !r.exam_period) return null;
  const p = r.exam_period;
  if (/^[12]-[ab]$/.test(p)) return { year: r.exam_year, period: p };
  const sem = p.startsWith('2') ? '2' : p.startsWith('1') ? '1' : null;
  const t = r.exam_type || '';
  const kind = t.includes('final') || t.includes('기말') ? 'b' : t.includes('mid') || t.includes('중간') ? 'a' : null;
  return sem && kind ? { year: r.exam_year, period: `${sem}-${kind}` } : null;
}

export const RETRO_OPTIONS = {
  goal: ['목표보다 잘 봤다', '목표와 비슷하다', '목표에 못 미쳤다', '목표를 정하지 않았다'],
  prep_start: ['4주 전부터', '3주 전', '2주 전', '1주 전', '며칠 전'],
  helpful: ['학교 프린트와 교과서', '학원 내신 자료', '기출 풀이', '오답 다시 풀기', '암기 반복', '모르는 것 질문', '학원 테스트'],
  regret: ['시작이 늦었다', '아는 문제를 실수했다', '시간이 모자랐다', '개념이 덜 잡혔다', '범위를 다 못 봤다', '긴장했다', '딱히 없다'],
} as const;
export const CLASS_FEEDBACK_OPTIONS = {
  pace: ['빨랐다', '적당했다', '느렸다'],
  homework: ['많았다', '적당했다', '적었다'],
  helpful: ['개념 설명', '문제 풀이', '학원 테스트', '질문 시간', '내신 자료', '시험 직전 특강'],
} as const;
export const COUNSEL_TOPICS = ['공부 방법', '다음 학기 계획', '과목 선택과 진로', '학원 수업과 반', '숙제와 생활 습관', '기타'] as const;

export const WORRY_MIN = 30, WORRY_MAX = 300, DIRECTION_MIN = 30, DIRECTION_MAX = 500, WISH_MAX = 200;
export const VAGUE_MESSAGE = '조금 더 구체적으로 적어 주세요';

export type Retro = { goal: string; prep_start: string; helpful: string[]; regret: string; worry: string };
export type ClassFeedback = { pace: string; homework: string; helpful: string[]; wish: string | null };

/** 고민·방향 글이 제대로 적혔는지. 길이가 모자라거나 같은 글자를 되풀이한 답은 받지 않는다. */
export function isMeaningfulText(text: unknown, min: number): boolean {
  if (typeof text !== 'string') return false;
  const t = text.trim();
  if (t.length < min) return false;
  const compact = t.replace(/[\s.,!?~…·\-_]/g, '');
  if (compact.length < Math.min(min, 10)) return false;
  if (new Set(compact).size < 8) return false;                       // "ㅋㅋㅋㅋ", "없음없음…"
  if (/^(.{1,6})\1{2,}.{0,5}$/.test(compact)) return false;           // 짧은 말을 세 번 넘게 되풀이
  const jamo = (compact.match(/[ㄱ-ㅎㅏ-ㅣ]/g) || []).length;          // 자음·모음만 친 답
  if (jamo / compact.length > 0.4) return false;
  return true;
}

const pick = (v: unknown, opts: readonly string[]) => (typeof v === 'string' && opts.includes(v) ? v : null);
const pickMany = (v: unknown, opts: readonly string[]) => (Array.isArray(v) ? opts.filter(o => v.includes(o)) : []);

export function validateRetro(raw: unknown): { ok: true; value: Retro } | { ok: false; error: string } {
  const r = (raw || {}) as Record<string, unknown>;
  const goal = pick(r.goal, RETRO_OPTIONS.goal), prep = pick(r.prep_start, RETRO_OPTIONS.prep_start), regret = pick(r.regret, RETRO_OPTIONS.regret);
  const helpful = pickMany(r.helpful, RETRO_OPTIONS.helpful);
  if (!goal) return { ok: false, error: '1단계: 목표와 비교한 결과를 골라 주세요' };
  if (!prep) return { ok: false, error: '1단계: 준비를 시작한 때를 골라 주세요' };
  if (helpful.length === 0) return { ok: false, error: '1단계: 도움이 된 공부를 하나 이상 골라 주세요' };
  if (!regret) return { ok: false, error: '1단계: 가장 아쉬운 것을 골라 주세요' };
  const worry = typeof r.worry === 'string' ? r.worry.trim().slice(0, WORRY_MAX) : '';
  if (!isMeaningfulText(worry, WORRY_MIN)) return { ok: false, error: `지금 가장 큰 고민: ${VAGUE_MESSAGE} (${WORRY_MIN}자 이상)` };
  return { ok: true, value: { goal, prep_start: prep, helpful, regret, worry } };
}

export function validateClassFeedback(raw: unknown): { ok: true; value: ClassFeedback } | { ok: false; error: string } {
  const r = (raw || {}) as Record<string, unknown>;
  const pace = pick(r.pace, CLASS_FEEDBACK_OPTIONS.pace), homework = pick(r.homework, CLASS_FEEDBACK_OPTIONS.homework);
  const helpful = pickMany(r.helpful, CLASS_FEEDBACK_OPTIONS.helpful);
  if (!pace) return { ok: false, error: '3단계: 수업 속도를 골라 주세요' };
  if (!homework) return { ok: false, error: '3단계: 숙제 양을 골라 주세요' };
  if (helpful.length === 0) return { ok: false, error: '3단계: 시험에 도움이 된 수업을 하나 이상 골라 주세요' };
  const wish = typeof r.wish === 'string' && r.wish.trim() ? r.wish.trim().slice(0, WISH_MAX) : null;
  return { ok: true, value: { pace, homework, helpful, wish } };
}

export function directionError(text: unknown): string | null {
  return isMeaningfulText(text, DIRECTION_MIN) ? null : `앞으로의 방향: ${VAGUE_MESSAGE} (${DIRECTION_MIN}자 이상)`;
}

/** 한국 시간 기준 오늘 날짜(YYYY-MM-DD) */
export function todayKst(now: Date = new Date()): string {
  return new Date(now.getTime() + 9 * 3600 * 1000).toISOString().slice(0, 10);
}
/** 상담 전날 자정까지만 학생이 바꾸거나 취소할 수 있다 */
export function canStudentChangeBooking(slotDate: string, today: string): boolean { return today < slotDate; }
/** 이미 지난 칸은 새로 신청할 수 없다 */
export function isSlotBookable(slotDate: string, startTime: string, now: Date = new Date()): boolean {
  const kst = new Date(now.getTime() + 9 * 3600 * 1000).toISOString();
  return `${slotDate}T${startTime.slice(0, 5)}` > kst.slice(0, 16);
}

/** 시작~끝 시각을 길이(분)만큼 잘라 칸을 만든다. 마지막 칸은 끝 시각을 넘지 않는다. */
export function buildSlotTimes(start: string, end: string, minutes: number): Array<{ start: string; end: string }> {
  const toMin = (s: string) => { const [h, m] = s.split(':').map(Number); return h * 60 + m; };
  const fmt = (n: number) => `${String(Math.floor(n / 60)).padStart(2, '0')}:${String(n % 60).padStart(2, '0')}`;
  const out: Array<{ start: string; end: string }> = [];
  if (!(minutes >= 5) || !/^\d{1,2}:\d{2}/.test(start) || !/^\d{1,2}:\d{2}/.test(end)) return out;
  for (let t = toMin(start); t + minutes <= toMin(end); t += minutes) out.push({ start: fmt(t), end: fmt(t + minutes) });
  return out;
}

// ── 성적 올리기 ────────────────────────────────────────────────────────────
export type GradeSystem = '9' | '5' | 'achv';
export type GradeRow = { school_year: number; semester: number; subject: string; credits: number | null; grade: string };
export const GRADE_SYSTEM_LABEL: Record<GradeSystem, string> = { '9': '9등급제', '5': '5등급제', achv: '성취도(A~E)' };
/** 고등학교 5등급제가 시작된 입학 연도. 원장 확인 뒤 다르면 이 값만 고친다. */
export const FIVE_GRADE_FROM_ENTRY_YEAR = 2025;
export const MAIN_SUBJECTS = ['국어', '수학', '영어', '사회', '과학', '한국사'] as const;

export function defaultGradeSystem(schoolLevel: string | null | undefined, gradeYear: number | null | undefined, calendarYear: number): GradeSystem {
  if (schoolLevel !== '고') return 'achv';
  const entryYear = calendarYear - (gradeYear || 1) + 1;
  return entryYear >= FIVE_GRADE_FROM_ENTRY_YEAR ? '5' : '9';
}
export function normalizeGrade(system: GradeSystem, raw: unknown): string | null {
  const s = String(raw ?? '').trim().toUpperCase().replace(/등급$/, '');
  if (system === 'achv') return /^[A-E]$/.test(s) ? s : null;
  const n = Number(s);
  return Number.isInteger(n) && n >= 1 && n <= (system === '9' ? 9 : 5) ? String(n) : null;
}
export function cleanGradeRows(system: GradeSystem, raw: unknown): GradeRow[] {
  if (!Array.isArray(raw)) return [];
  const out: GradeRow[] = [];
  for (const r of raw.slice(0, 120) as Array<Record<string, unknown>>) {
    const year = Number(r?.school_year), sem = Number(r?.semester);
    const subject = typeof r?.subject === 'string' ? r.subject.trim().slice(0, 40) : '';
    const grade = normalizeGrade(system, r?.grade);
    if (!Number.isInteger(year) || year < 1 || year > 3 || ![1, 2].includes(sem) || !subject || !grade) continue;
    const c = Number(r?.credits);
    out.push({ school_year: year, semester: sem, subject, credits: Number.isFinite(c) && c > 0 && c <= 20 ? c : null, grade });
  }
  return out;
}

const groupOf = (subject: string): '국어' | '수학' | '영어' | '사회' | '과학' | '한국사' | '기타' => {
  if (subject.includes('한국사')) return '한국사';
  const b = baseSubject(subject);
  if (b === '국어' || b === '수학' || b === '영어' || b === '과학') return b;
  if (/사회|역사|지리|윤리|정치|경제|세계사|동아시아/.test(subject)) return '사회';
  return '기타';
};
const round2 = (n: number) => Math.round(n * 100) / 100;
/** 단위수가 있으면 단위수 가중 평균, 없으면 단순 평균 */
function avg(rows: GradeRow[]): number | null {
  const nums = rows.map(r => ({ g: Number(r.grade), w: r.credits || 1 })).filter(x => Number.isFinite(x.g));
  if (!nums.length) return null;
  const w = nums.reduce((s, x) => s + x.w, 0);
  return round2(nums.reduce((s, x) => s + x.g * x.w, 0) / w);
}
export type GradeSummary = {
  terms: Array<{ label: string; average: number | null; count: number }>;
  overall: number | null; main: number | null; humanities: number | null; science: number | null;
  strong: string[]; weak: string[];
};
/** 등급제(9·5) 성적의 요약. 성취도(A~E)는 숫자 평균을 내지 않는다. */
export function summarizeGrades(system: GradeSystem, rows: GradeRow[]): GradeSummary {
  const empty: GradeSummary = { terms: [], overall: null, main: null, humanities: null, science: null, strong: [], weak: [] };
  if (system === 'achv' || rows.length === 0) {
    const keys = [...new Set(rows.map(r => `${r.school_year}-${r.semester}`))].sort();
    return { ...empty, terms: keys.map(k => ({ label: `${k.split('-')[0]}학년 ${k.split('-')[1]}학기`, average: null, count: rows.filter(r => `${r.school_year}-${r.semester}` === k).length })) };
  }
  const keys = [...new Set(rows.map(r => `${r.school_year}-${r.semester}`))].sort();
  const terms = keys.map(k => { const rs = rows.filter(r => `${r.school_year}-${r.semester}` === k); return { label: `${k.split('-')[0]}학년 ${k.split('-')[1]}학기`, average: avg(rs), count: rs.length }; });
  const inGroups = (gs: string[]) => rows.filter(r => gs.includes(groupOf(r.subject)));
  const byGroup = (['국어', '수학', '영어', '사회', '과학', '한국사'] as const)
    .map(g => ({ g, a: avg(inGroups([g])) })).filter((x): x is { g: typeof x.g; a: number } => x.a != null);
  const overall = avg(rows);
  const strong = overall == null ? [] : byGroup.filter(x => x.a <= overall - 0.5).sort((a, b) => a.a - b.a).map(x => x.g);
  const weak = overall == null ? [] : byGroup.filter(x => x.a >= overall + 0.5).sort((a, b) => b.a - a.a).map(x => x.g);
  return { terms, overall, main: avg(inGroups(['국어', '수학', '영어', '사회', '과학'])), humanities: avg(inGroups(['국어', '수학', '영어', '사회'])), science: avg(inGroups(['국어', '수학', '영어', '과학'])), strong, weak };
}

/** 목표 평균에 닿으려면 남은 학기에 받아야 하는 평균 등급. 학기별 비중은 같다고 본다. 1등급보다 좋아야 하면 null(닿을 수 없음). */
export function requiredAverage(current: number, doneTerms: number, leftTerms: number, target: number): number | null {
  if (leftTerms <= 0 || doneTerms <= 0) return null;
  const need = round2((target * (doneTerms + leftTerms) - current * doneTerms) / leftTerms);
  return need < 1 ? null : need;
}

/** 학생 홈 카드에 보여 줄 남은 일. 수학 돌아보기와 상담 신청을 한 줄로 알려 준다. */
export function homeCardStatus(input: { pendingCounselReviews: number; redoRequested: boolean; submittedAny: boolean; hasBooking: boolean; noTime: boolean; slotsOpen: boolean }): string | null {
  if (input.redoRequested) return '고민과 방향을 더 구체적으로 적어 주세요';
  if (input.pendingCounselReviews > 0) return '수학 돌아보기 3단계 남음';
  if (input.submittedAny && input.slotsOpen && !input.hasBooking && !input.noTime) return '상담 신청 전';
  return null;
}

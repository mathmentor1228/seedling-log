// 2027 학부모 신청 화면과 원장 편집 화면이 함께 쓰는 수업 선택·금액·전문 규칙.
import type { CourseGrade, RegularItem, SpecialItem } from './courseApplications';

export type CourseGradeId = 'g1' | 'g2' | 'g3';
export type SpecialPayment = 'january' | 'split';

export type RegularOption = {
  id: string;
  label: string;
  hours: number;
  price: number;
  time?: string;
};

export type RegularCourse = {
  id: string;
  name: string;
  grades: CourseGradeId[];
  hours: number;
  price: number;
  timeBy?: Partial<Record<CourseGradeId, string>>;
  optionsBy?: Partial<Record<CourseGradeId, RegularOption[]>>;
  course?: boolean;
};

export type SpecialCourse = {
  id: string;
  name: string;
  grades: CourseGradeId[];
  meta: string;
  price: number | null;
  priceNote?: string;
  requires?: string;
};

export type CourseSelection = {
  grade: CourseGradeId;
  regular: Record<string, boolean>;
  options: Record<string, string>;
  specials: Record<string, boolean>;
  specialPayment: SpecialPayment;
  sibling: boolean;
  runningMate: boolean;
  // 이전에 원장이 직접 입력한 항목은 선택 화면에 없더라도 사라지지 않게 보존한다.
  extraRegular: RegularItem[];
  extraSpecial: SpecialItem[];
};

export const COURSE_GRADE_IDS: Record<CourseGrade, CourseGradeId> = { 예비고1: 'g1', 예비고2: 'g2', 예비고3: 'g3' };
export const COURSE_GRADE_NAMES: Record<CourseGradeId, CourseGrade> = { g1: '예비고1', g2: '예비고2', g3: '예비고3' };


export const REGULAR_COURSES: Record<string, RegularCourse> = {
  math: {
    id: 'math', name: '수학', grades: ['g1', 'g2', 'g3'], hours: 6, price: 330000,
    optionsBy: {
      g2: [
        { id: 'm1', label: '대수', hours: 6, price: 330000 },
        { id: 'm2', label: '대수 + 기하', hours: 8, price: 450000 },
      ],
      g3: [
        { id: 'm1', label: '확률과 통계', hours: 6, price: 330000 },
        { id: 'm2', label: '확률과 통계 + 미적분Ⅱ', hours: 8, price: 450000 },
      ],
    },
  },
  eng: { id: 'eng', name: '영어', grades: ['g1', 'g2', 'g3'], hours: 5, price: 320000 },
  kor: {
    id: 'kor', name: '국어', grades: ['g1', 'g2', 'g3'], hours: 4, price: 280000,
    timeBy: {
      g1: '수 저녁 8시~10시, 토 오후 1시~3시',
      g2: '화 저녁 8시~10시, 목 오후 5시~7시',
      g3: '수 저녁 6시~8시, 토 오전 11시~오후 1시',
    },
  },
  sci: {
    id: 'sci', name: '과학', grades: ['g1'], hours: 4, price: 200000,
    timeBy: { g1: '수 저녁 6시~8시, 토 오후 3시~5시' },
  },
  tam: {
    id: 'tam', name: '탐구 (물리, 화학)', grades: ['g2'], hours: 4, price: 400000, course: true,
    optionsBy: {
      g2: [
        { id: 't1', label: '물리', hours: 4, price: 400000, time: '토 오후 1시~3시, 수 오후 2시~4시' },
        { id: 't2', label: '화학', hours: 4, price: 400000, time: '목 저녁 8시~10시, 화 오후 3시~5시' },
        { id: 't3', label: '물리 + 화학', hours: 8, price: 700000, time: '물리 토 오후 1시~3시, 수 오후 2시~4시 / 화학 목 저녁 8시~10시, 화 오후 3시~5시' },
      ],
    },
  },
};

export const SPECIAL_COURSES: Record<string, SpecialCourse> = {
  korWinter: {
    id: 'korWinter', requires: 'kor', name: '국어 평가원 기출 분석 특강', grades: ['g2', 'g3'],
    meta: '주 1회 2시간 강의 + 주 1회 1시간 개인 클리닉 · 총 6회', price: 150000, priceNote: '교재비 별도',
  },
  mathS: { id: 'mathS', name: '수학 겨울특강', grades: ['g1', 'g2', 'g3'], meta: '1회 2시간, 총 12회', price: 350000 },
  engS: { id: 'engS', requires: 'eng', name: '영어 기초문법 특강', grades: ['g1', 'g2', 'g3'], meta: '회당 2시간, 총 7회', price: 150000 },
  engTaste: { id: 'engTaste', requires: 'eng', name: '영어 고등 내신 맛보기', grades: ['g1'], meta: '주 1회 3시간, 총 7회', price: 200000 },
  engMock2: { id: 'engMock2', requires: 'eng', name: '영어 모의고사 특강', grades: ['g2'], meta: '주 1회 3시간 예정', price: 200000 },
  engMock3: { id: 'engMock3', requires: 'eng', name: '영어 모의고사 문제 풀이 특강', grades: ['g3'], meta: '주 1회 3시간 예정', price: 200000 },
};

export const SUBJECT_DISCOUNT: Record<number, number> = { 2: 50000, 3: 80000, 4: 100000 };
export const SIBLING_DISCOUNT = 10000;

export function makeCourseSelection(grade: CourseGradeId = 'g1'): CourseSelection {
  return {
    grade,
    regular: {},
    options: { math: 'm1', tam: 't1' },
    specials: {},
    specialPayment: 'january',
    sibling: false,
    runningMate: false,
    extraRegular: [],
    extraSpecial: [],
  };
}

export function regularOptions(course: RegularCourse, grade: CourseGradeId): RegularOption[] {
  return course.optionsBy?.[grade] || [];
}

export function canPickSpecial(selection: CourseSelection, special: SpecialCourse): boolean {
  return special.grades.includes(selection.grade) && (!special.requires || !!selection.regular[special.requires]);
}

export function setRegularSelected(selection: CourseSelection, id: string, checked: boolean): CourseSelection {
  const course = REGULAR_COURSES[id];
  if (!course || !course.grades.includes(selection.grade)) return selection;
  const regular = { ...selection.regular, [id]: checked };
  const specials = { ...selection.specials };
  if (!checked) {
    for (const special of Object.values(SPECIAL_COURSES)) {
      if (special.requires === id) specials[special.id] = false;
    }
  }
  return { ...selection, regular, specials };
}

export function setSpecialSelected(selection: CourseSelection, id: string, checked: boolean): CourseSelection {
  const special = SPECIAL_COURSES[id];
  if (!special || (checked && !canPickSpecial(selection, special))) return selection;
  return { ...selection, specials: { ...selection.specials, [id]: checked } };
}

export function setRegularOption(selection: CourseSelection, id: string, optionId: string): CourseSelection {
  const course = REGULAR_COURSES[id];
  if (!course || !regularOptions(course, selection.grade).some((o) => o.id === optionId)) return selection;
  return { ...selection, options: { ...selection.options, [id]: optionId } };
}

function catalogRegularItems(selection: CourseSelection): RegularItem[] {
  const items: RegularItem[] = [];
  for (const course of Object.values(REGULAR_COURSES)) {
    if (!selection.regular[course.id] || !course.grades.includes(selection.grade)) continue;
    const options = regularOptions(course, selection.grade);
    const option = options.find((o) => o.id === selection.options[course.id]) || options[0];
    const name = option
      ? course.id === 'math' ? `수학 (${option.label})` : `탐구 (${option.label})`
      : course.name;
    const hours = option?.hours ?? course.hours;
    items.push({
      id: course.id,
      name,
      option: course.course ? '겨울방학 과정' : `주 ${hours}시간`,
      time: course.timeBy?.[selection.grade] || option?.time || null,
      price: option?.price ?? course.price,
    });
  }
  return items;
}

function isWinterCourse(item: RegularItem): boolean {
  return item.option === '겨울방학 과정';
}

const won = (n: number) => `${n.toLocaleString('ko-KR')}원`;

export type CourseCalculation = {
  regular: RegularItem[];
  special: SpecialItem[];
  monthlyTotal: number;
  specialTotal: number;
  courseTotal: number;
  runningMate: boolean;
  runningEligible: boolean;
  subjectDiscount: number;
  siblingDiscount: number;
  january: number;
  february: number;
  hasPendingSpecialPrice: boolean;
};

export function calculateCourseSelection(selection: CourseSelection): CourseCalculation {
  const regular = [...catalogRegularItems(selection), ...selection.extraRegular];
  const special = [
    ...Object.values(SPECIAL_COURSES)
      .filter((s) => selection.specials[s.id] && canPickSpecial(selection, s))
      .map((s) => ({ id: s.id, name: s.name, price: s.price })),
    ...selection.extraSpecial,
  ];
  const monthlyItems = regular.filter((r) => !isWinterCourse(r));
  const courseItems = regular.filter(isWinterCourse);
  const gross = monthlyItems.reduce((sum, r) => sum + (r.price || 0), 0);
  const subjectDiscount = monthlyItems.length
    ? Math.min(gross, SUBJECT_DISCOUNT[Math.min(regular.length, 4)] || 0)
    : 0;
  const siblingDiscount = selection.sibling && monthlyItems.length ? SIBLING_DISCOUNT : 0;
  const monthlyTotal = Math.max(0, gross - subjectDiscount - siblingDiscount);
  const specialTotal = special.reduce((sum, s) => sum + (s.price || 0), 0);
  const runningEligible = special.length > 0 || regular.length >= 2;
  const january = selection.specialPayment === 'split' ? Math.ceil(specialTotal / 2) : specialTotal;
  return {
    regular,
    special,
    monthlyTotal,
    specialTotal,
    courseTotal: courseItems.reduce((sum, r) => sum + (r.price || 0), 0),
    runningMate: selection.runningMate && runningEligible,
    runningEligible,
    subjectDiscount,
    siblingDiscount,
    january,
    february: specialTotal - january,
    hasPendingSpecialPrice: special.some((s) => s.price === null),
  };
}

export function buildCourseSummary(selection: CourseSelection, studentName: string): string {
  const c = calculateCourseSelection(selection);
  const monthlyItems = c.regular.filter((r) => !isWinterCourse(r));
  const courseItems = c.regular.filter(isWinterCourse);
  const lines = ['[더멘토학원 2027 수업신청]', `학생: ${studentName.trim() || '(이름을 적어 주세요)'}`, `학년: ${COURSE_GRADE_NAMES[selection.grade]}`];
  if (monthlyItems.length) {
    lines.push('', '정규 수업');
    for (const r of monthlyItems) {
      const hours = r.option?.match(/주\s*\d+시간/)?.[0];
      lines.push(`- ${r.name}${hours ? ` ${hours}` : ''}${r.time ? ` (${r.time})` : ''}: ${won(r.price || 0)}`);
    }
    if (c.subjectDiscount) lines.push(`- ${c.regular.length}과목 수강 할인: -${won(c.subjectDiscount)}`);
    if (c.siblingDiscount) lines.push(`- 형제, 남매 할인: -${won(c.siblingDiscount)}`);
    lines.push(`정규 한 달 수강료: ${won(c.monthlyTotal)}`);
  }
  if (courseItems.length) {
    lines.push('', '탐구 겨울방학 과정 (17회 전체)');
    for (const r of courseItems) lines.push(`- ${r.name}${r.time ? ` (${r.time})` : ''}: ${won(r.price || 0)}`);
  }
  if (c.special.length) {
    lines.push('', '겨울방학 특강');
    for (const s of c.special) {
      const catalog = SPECIAL_COURSES[s.id];
      const meta = catalog?.meta ? ` (${catalog.meta})` : '';
      const price = s.price === null ? '신청 희망 (수강료 별도 안내)' : `${won(s.price)}${catalog?.priceNote ? ` (${catalog.priceNote})` : ''}`;
      lines.push(`- ${s.name}${meta}: ${price}`);
    }
    if (c.specialTotal) lines.push(`겨울 특강비 합계: ${won(c.specialTotal)}`);
    const paymentLabel = selection.specialPayment === 'split' ? '1·2월 나눠 내기' : '1월에 한 번에 내기';
    const amounts = c.specialTotal
      ? ` (1월 ${won(c.january)}${selection.specialPayment === 'split' ? ` / 2월 ${won(c.february)}` : ''})`
      : '';
    lines.push(`특강비 납부 방법: ${paymentLabel}${amounts}`);
    if (c.hasPendingSpecialPrice) lines.push('수강료 미정 특강 금액은 별도 안내');
  }
  if (c.runningMate) lines.push('', '겨울 러닝메이트(오전 개별 학습관리): 신청');
  return lines.join('\n');
}

function matchRegular(item: RegularItem, grade: CourseGradeId): { id: string; optionId?: string } | null {
  for (const course of Object.values(REGULAR_COURSES)) {
    if (!course.grades.includes(grade)) continue;
    const nameMatch = item.id === course.id
      || item.name === course.name
      || (course.id === 'math' && item.name.startsWith('수학 ('))
      || (course.id === 'tam' && item.name.startsWith('탐구 ('));
    if (!nameMatch) continue;
    const option = regularOptions(course, grade).find((o) => item.name.includes(`(${o.label})`) || item.option === o.label);
    return { id: course.id, optionId: option?.id };
  }
  return null;
}

export function selectionFromApplication(app: {
  grade: CourseGrade;
  regular: RegularItem[];
  special: SpecialItem[];
  running_mate: boolean;
  sibling: boolean;
  summary_text: string;
}): CourseSelection {
  const selection = makeCourseSelection(COURSE_GRADE_IDS[app.grade] || 'g1');
  for (const item of Array.isArray(app.regular) ? app.regular : []) {
    const match = matchRegular(item, selection.grade);
    if (!match) {
      selection.extraRegular.push(item);
      continue;
    }
    selection.regular[match.id] = true;
    if (match.optionId) selection.options[match.id] = match.optionId;
  }
  for (const item of Array.isArray(app.special) ? app.special : []) {
    const special = Object.values(SPECIAL_COURSES).find((s) => s.grades.includes(selection.grade) && (s.id === item.id || s.name === item.name));
    if (special && canPickSpecial(selection, special)) selection.specials[special.id] = true;
    else selection.extraSpecial.push(item);
  }
  selection.runningMate = !!app.running_mate;
  selection.sibling = !!app.sibling;
  const payment = /특강비\s*납부\s*방법\s*:\s*([^\n\r]*)/.exec(app.summary_text || '')?.[1] || '';
  selection.specialPayment = /나눠|분납/.test(payment) ? 'split' : 'january';
  return selection;
}

export function applicationFromSelection(selection: CourseSelection, studentName: string) {
  const c = calculateCourseSelection(selection);
  return {
    grade: COURSE_GRADE_NAMES[selection.grade],
    regular: c.regular,
    special: c.special,
    running_mate: c.runningMate,
    sibling: selection.sibling,
    monthly_total: c.monthlyTotal,
    special_total: c.specialTotal,
    summary_text: buildCourseSummary(selection, studentName),
  };
}

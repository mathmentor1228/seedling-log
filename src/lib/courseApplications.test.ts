import { describe, expect, it } from 'vitest';
import {
  applicationsToCsv, filterApplications, findResubmission, isWithinDedupeWindow, regularSubject,
  samePhone, sameStudentName, summarizeApplications, validateCourseApplication, type CourseApplication,
} from './courseApplications';

const valid = {
  student_name: '홍길동', phone: '010-1234-5678', applicant: '학부모', grade: '예비고2',
  regular: [{ id: 'math', name: '수학', option: '대수 + 기하', time: null, price: 450000 }],
  special: [{ id: 'korWinter', name: '국어 평가원 기출 분석 특강', price: null }],
  running_mate: true, sibling: false, monthly_total: 450000, special_total: 0,
  summary_text: '[더멘토학원 2027 수업신청]\n학생: 홍길동',
};

const app = (over: Partial<CourseApplication>): CourseApplication => ({
  id: 'a', created_at: '2026-12-12T05:00:00Z', season: '2027-winter', student_name: '홍길동', phone: '01012345678',
  applicant: null, grade: '예비고2', regular: [], special: [], running_mate: false, sibling: false,
  monthly_total: null, special_total: null, summary_text: 'x', status: '접수', admin_note: null, student_id: null, ...over,
});

describe('수강신청 접수 검사', () => {
  it('올바른 신청은 통과하고, 특강 금액 별도 안내(null)를 그대로 둔다', () => {
    const r = validateCourseApplication(valid);
    expect(r.ok).toBe(true);
    if (r.ok) { expect(r.honeypot).toBe(false); expect(r.data.special[0].price).toBeNull(); }
  });

  it('이름은 1~20자, 연락처는 숫자와 하이픈 9~13자, 학년은 예비고1~3만 받는다', () => {
    const r = validateCourseApplication({ ...valid, student_name: '가'.repeat(21), phone: '010 1234 5678', grade: '고1' });
    expect(r.ok).toBe(false);
    if (r.ok === false) expect(Object.keys((r as any).errors).sort()).toEqual(['grade', 'phone', 'student_name']);
    expect(validateCourseApplication({ ...valid, phone: '12345678' }).ok).toBe(false);
    expect(validateCourseApplication({ ...valid, phone: '01012345678901' }).ok).toBe(false);
    expect(validateCourseApplication({ ...valid, student_name: '   ' }).ok).toBe(false);
  });

  it('신청 내용 전문은 필수이고 4000자를 넘으면 거절한다', () => {
    expect(validateCourseApplication({ ...valid, summary_text: '' }).ok).toBe(false);
    expect(validateCourseApplication({ ...valid, summary_text: '가'.repeat(4001) }).ok).toBe(false);
    expect(validateCourseApplication({ ...valid, summary_text: '가'.repeat(4000) }).ok).toBe(true);
  });

  it("신청자는 '학생'·'학부모'만, 비워 둘 수 있다", () => {
    expect(validateCourseApplication({ ...valid, applicant: '선생님' }).ok).toBe(false);
    const r = validateCourseApplication({ ...valid, applicant: undefined });
    expect(r.ok && r.data.applicant).toBeNull();
  });

  it('숨김 칸(website)에 값이 있으면 표시해 저장하지 않게 한다', () => {
    const r = validateCourseApplication({ ...valid, website: 'http://spam' });
    expect(r.ok && r.honeypot).toBe(true);
  });
});

describe('10분 안 다시 접수 (원본은 덮어쓰지 않는다)', () => {
  const now = new Date('2026-12-12T05:10:00Z');
  const parsed = validateCourseApplication(valid);
  const data = parsed.ok ? parsed.data : (null as never);
  const stored = (over: Record<string, unknown> = {}) => ({ ...data, id: 'p1', created_at: '2026-12-12T05:05:00Z', status: '접수', season: '2027-winter', ...over }) as any;

  it('10분 안인지 판단한다', () => {
    expect(isWithinDedupeWindow('2026-12-12T05:00:00Z', now)).toBe(true);
    expect(isWithinDedupeWindow('2026-12-12T04:59:59Z', now)).toBe(false);
  });
  it('하이픈이 달라도 같은 연락처로 본다', () => {
    expect(samePhone('010-1234-5678', '01012345678')).toBe(true);
    expect(samePhone('010-1234-5678', '010-1234-5679')).toBe(false);
  });
  it('내용까지 완전히 같은 신청을 10분 안에 다시 보내면 앞 접수 번호를 돌려준다 (새 줄 없음)', () => {
    expect(findResubmission([stored()], data, now)?.id).toBe('p1');
    expect(findResubmission([stored({ phone: '01012345678' })], data, now)?.id).toBe('p1');
  });
  it('10분이 지났으면 같은 내용이어도 새 원본이다', () => {
    expect(findResubmission([stored({ created_at: '2026-12-12T04:59:00Z' })], data, now)).toBeNull();
  });
  it('신청자 역할이 다르면 새 원본이다 (학부모 신청 뒤 학생 신청)', () => {
    expect(findResubmission([stored()], { ...data, applicant: '학생' }, now)).toBeNull();
  });
  it('특강·납부 방법·옵션·할인·금액·학년 가운데 하나라도 바뀌면 새 원본이다', () => {
    const changes = [
      { special: [] },
      { summary_text: data.summary_text + '\n특강비 납부 방법: 분납' },
      { regular: [{ ...data.regular[0], option: '대수' }] },
      { sibling: true }, { running_mate: false }, { monthly_total: 440000 }, { special_total: 150000 }, { grade: '예비고3' as const },
    ];
    for (const c of changes) expect(findResubmission([stored()], { ...data, ...c }, now)).toBeNull();
  });
  it('취소한 신청은 같은 내용이어도 다시 쓰지 않는다', () => {
    expect(findResubmission([stored({ status: '취소' })], data, now)).toBeNull();
  });
  it('가장 최근 신청과 비교한다: A → B로 바꾼 뒤 다시 A를 보내면 새 원본이다', () => {
    const a = stored({ id: 'a', created_at: '2026-12-12T05:03:00Z' });
    const b = stored({ id: 'b', created_at: '2026-12-12T05:06:00Z', special: [] });
    expect(findResubmission([a, b], data, now)).toBeNull();
    expect(findResubmission([a, b], { ...data, special: [] }, now)?.id).toBe('b');
  });
  it('다른 시즌 신청은 다시 쓰지 않는다', () => {
    expect(findResubmission([stored({ season: '2026-winter' })], data, now)).toBeNull();
  });
});

describe('수강신청 현황 집계', () => {
  const apps = [
    app({ id: '1', regular: [{ id: 'math', name: '수학', option: '대수', time: null, price: 330000 }, { id: 'eng', name: '영어', option: null, time: null, price: 320000 }], running_mate: true }),
    app({ id: '2', student_name: '김하나', grade: '예비고3', regular: [{ id: 'kor', name: '국어', option: null, time: null, price: 280000 }], special: [{ id: 'korWinter', name: '국어 기출 특강', price: 150000 }] }),
    app({ id: '3', student_name: '홍 길동', status: '취소', regular: [{ id: 'math', name: '수학', option: null, time: null, price: 330000 }] }),
  ];

  it('취소는 빼고 학년별·과목별·특강별·러닝메이트 인원을 센다', () => {
    const s = summarizeApplications(apps);
    expect(s.total).toBe(2);
    expect(s.cancelled).toBe(1);
    expect(s.byGrade).toEqual({ 예비고2: 1, 예비고3: 1 });
    expect(s.bySubject).toEqual({ 수학: 1, 영어: 1, 국어: 1 });
    expect(s.bySpecial).toEqual({ '국어 기출 특강': 1 });
    expect(s.runningMate).toBe(1);
  });

  it('학년·과목·상태·이름으로 거른다', () => {
    expect(filterApplications(apps, { subject: '수학' }).map((a) => a.id)).toEqual(['1', '3']);
    expect(filterApplications(apps, { subject: '수학', status: '접수' }).map((a) => a.id)).toEqual(['1']);
    expect(filterApplications(apps, { subject: '특강' }).map((a) => a.id)).toEqual(['2']);
    expect(filterApplications(apps, { subject: '러닝메이트' }).map((a) => a.id)).toEqual(['1']);
    expect(filterApplications(apps, { grade: '예비고3', q: '하나' }).map((a) => a.id)).toEqual(['2']);
  });

  it('탐구는 id가 없어도 이름으로 알아본다', () => {
    expect(regularSubject({ id: '', name: '탐구 (물리, 화학)' })).toBe('탐구');
    expect(regularSubject({ id: 'sci', name: '과학' })).toBe('과학');
  });

  it('재원생 이름의 구분 꼬리를 떼고 같은 이름을 찾는다', () => {
    expect(sameStudentName('김민재', '김민재_H')).toBe(true);
    expect(sameStudentName('김민재', '김민서')).toBe(false);
  });

  it('내려받기 파일은 수식으로 시작하는 칸을 막고 따옴표를 감싼다', () => {
    const csv = applicationsToCsv([app({ student_name: '=1+1', admin_note: '확인 "완료", 통화' })], { formatDate: () => '12/12 14:00' });
    const line = csv.split('\r\n')[1];
    expect(line).toContain("'=1+1");
    expect(line).toContain('"확인 ""완료"", 통화"');
  });
});

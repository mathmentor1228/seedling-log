import { describe, expect, it } from 'vitest';
import { cleanSelfScore, isReviewable, summaryError, wrongPhotosError, requiredAverage, buildSlotTimes, canStudentChangeBooking, cycleKeyOf, defaultGradeSystem, directionError, homeCardStatus, isCounselSubject, isMeaningfulText, normalizeGrade, summarizeGrades, validateClassFeedback, validateRetro } from './examRetro';

const worry = '함수 단원에서 그래프를 그리는 문제가 나오면 어디서부터 시작해야 할지 몰라서 시간이 모자라요';
describe('시험 회고 제출 규칙', () => {
  it('고민과 방향은 30자 이상이어야 한다', () => {
    expect(isMeaningfulText('계산 실수를 줄이고 싶어요', 30)).toBe(false);
    expect(isMeaningfulText(worry, 30)).toBe(true);
    expect(directionError('매일 오답')).toContain('조금 더 구체적으로 적어 주세요');
  });
  it('같은 글자를 반복한 답은 받지 않는다', () => {
    expect(isMeaningfulText('ㅋ'.repeat(40), 30)).toBe(false);
    expect(isMeaningfulText('없음'.repeat(20), 30)).toBe(false);
    expect(isMeaningfulText('모르겠어요 '.repeat(8), 30)).toBe(false);
  });
  it('1단계는 다섯 문항을 모두 채워야 한다', () => {
    const full = { goal: '목표에 못 미쳤다', prep_start: '2주 전', helpful: ['기출 풀이'], regret: '시간이 모자랐다', worry };
    expect(validateRetro(full).ok).toBe(true);
    expect(validateRetro({ ...full, helpful: [] }).ok).toBe(false);
    expect(validateRetro({ ...full, goal: '아무 말' }).ok).toBe(false);
    expect(validateRetro({ ...full, worry: '없음' }).ok).toBe(false);
  });
  it('3단계는 바뀌었으면 하는 것만 선택이다', () => {
    expect(validateClassFeedback({ pace: '적당했다', homework: '많았다', helpful: ['문제 풀이'] }).ok).toBe(true);
    expect(validateClassFeedback({ pace: '적당했다', homework: '많았다', helpful: [] }).ok).toBe(false);
  });
  it('네 단계는 수학 과목 시험에만 열린다', () => {
    expect(isCounselSubject('수학-대수')).toBe(true);
    expect(isCounselSubject('기하')).toBe(true);
    expect(isCounselSubject('영어')).toBe(false);
  });
});

describe('상담 신청 규칙', () => {
  it('상담 전날 자정까지만 바꾸거나 취소할 수 있다', () => {
    expect(canStudentChangeBooking('2026-12-14', '2026-12-13')).toBe(true);
    expect(canStudentChangeBooking('2026-12-14', '2026-12-14')).toBe(false);
  });
  it('15분 간격으로 칸을 만들고 마지막 칸은 21:45~22:00이다', () => {
    const mon = buildSlotTimes('18:00', '22:00', 15), tue = buildSlotTimes('17:00', '22:00', 15);
    expect(mon).toHaveLength(16); expect(tue).toHaveLength(20);
    expect(mon[15]).toEqual({ start: '21:45', end: '22:00' });
  });
  it('옛 형식 회차도 같은 시험으로 묶는다', () => {
    expect(cycleKeyOf({ exam_year: 2026, exam_period: '2-b', exam_type: 'final' })).toEqual({ year: 2026, period: '2-b' });
    expect(cycleKeyOf({ exam_year: 2026, exam_period: '2학기', exam_type: 'final' })).toEqual({ year: 2026, period: '2-b' });
  });
  it('홈 카드는 남은 단계를 알려 준다', () => {
    const base = { pendingCounselReviews: 0, redoRequested: false, submittedAny: true, hasBooking: false, noTime: false, slotsOpen: true };
    expect(homeCardStatus({ ...base, pendingCounselReviews: 1, submittedAny: false })).toBe('수학 돌아보기 3단계 남음');
    expect(homeCardStatus(base)).toBe('상담 신청 전');
    expect(homeCardStatus({ ...base, hasBooking: true })).toBeNull();
    expect(homeCardStatus({ ...base, redoRequested: true })).toBe('고민과 방향을 더 구체적으로 적어 주세요');
  });
});

describe('성적 올리기', () => {
  it('학년별로 내신 체계를 나눈다', () => {
    expect(defaultGradeSystem('중', 3, 2026)).toBe('achv');
    expect(defaultGradeSystem('고', 1, 2026)).toBe('5');
    expect(defaultGradeSystem('고', 3, 2026)).toBe('9');
  });
  it('체계에 맞는 등급만 받는다', () => {
    expect(normalizeGrade('5', '6')).toBeNull();
    expect(normalizeGrade('9', '6등급')).toBe('6');
    expect(normalizeGrade('achv', 'b')).toBe('B');
  });
  it('목표 평균에 필요한 남은 학기 등급을 계산한다', () => {
    expect(requiredAverage(3, 2, 3, 2.5)).toBe(2.17);
    expect(requiredAverage(2.2, 1, 4, 1.2)).toBeNull();
  });
  it('단위수 가중 평균과 계열별 평균을 낸다', () => {
    const s = summarizeGrades('9', [
      { school_year: 1, semester: 1, subject: '국어', credits: 4, grade: '2' },
      { school_year: 1, semester: 1, subject: '수학', credits: 4, grade: '4' },
      { school_year: 1, semester: 1, subject: '영어', credits: 2, grade: '3' },
      { school_year: 1, semester: 1, subject: '통합과학', credits: 2, grade: '1' },
    ]);
    expect(s.overall).toBe(2.67);
    expect(s.humanities).toBe(3);
    expect(s.strong).toContain('과학');
    expect(s.weak).toContain('수학');
  });
});

describe('시험지 없이 돌아보기 (요청 #43)', () => {
  const summary = '함수 단원 그래프 문제에서 조건을 잘못 읽어서 두 문제를 틀렸고, 마지막 서술형은 시간이 모자라서 식만 세우고 끝까지 풀지 못했어요';
  it('점수도 시험지도 없어도 방법을 골라 시작하면 돌아보기가 열린다', () => {
    expect(isReviewable({ actual_score: null, source: 'sheet', hasOwnPaper: false, method: null })).toBe(false);
    expect(isReviewable({ actual_score: null, source: 'sheet', hasOwnPaper: false, method: 'summary' })).toBe(true);
    expect(isReviewable({ actual_score: null, source: 'sheet', hasOwnPaper: false, method: 'wrong_photos' })).toBe(true);
    expect(isReviewable({ actual_score: null, source: 'sheet', hasOwnPaper: true, method: null })).toBe(true);
  });
  it('총평은 50자 이상 500자 이하이고 반복한 글은 받지 않는다', () => {
    expect(summaryError(summary)).toBeNull();
    expect(summaryError(summary.slice(0, 49))).toContain('조금 더 구체적으로 적어 주세요');
    expect(summaryError('잘 모르겠어요 '.repeat(10))).toContain('조금 더 구체적으로 적어 주세요');
    expect(summaryError(summary.repeat(8))).toContain('500자 이하');
  });
  it('틀린 문제 사진은 한 장 이상, 사진마다 이유가 있어야 한다', () => {
    expect(wrongPhotosError([], false)).toContain('한 장 이상');
    expect(wrongPhotosError([], true)).toBeNull();
    expect(wrongPhotosError([{ reason: 'calc' }, { reason: null }], false)).toContain('1장의 틀린 이유');
    expect(wrongPhotosError([{ reason: 'calc' }], false)).toBeNull();
    expect(wrongPhotosError(Array.from({ length: 21 }, () => ({ reason: 'calc' })), false)).toContain('20장까지');
  });
  it('학생이 넣는 점수는 0~100만 받는다', () => {
    expect(cleanSelfScore('86.5')).toBe(86.5);
    expect(cleanSelfScore('')).toBeNull();
    expect(cleanSelfScore(101)).toBeNull();
    expect(cleanSelfScore(-1)).toBeNull();
  });
});

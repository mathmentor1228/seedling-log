import { describe, expect, it } from 'vitest';
import { contactForStudent } from './courseApplicationEditor';
import {
  applicationFromSelection, calculateCourseSelection, makeCourseSelection,
  selectionFromApplication, setRegularSelected, setSpecialSelected,
} from './courseSelection';

describe('2027 수강신청 선택 규칙', () => {
  it('학부모 화면과 같은 과목·형제 할인과 특강 분납을 계산한다', () => {
    let selection = makeCourseSelection('g2');
    selection = setRegularSelected(selection, 'math', true);
    selection = { ...selection, options: { ...selection.options, math: 'm2' } };
    selection = setRegularSelected(selection, 'eng', true);
    selection = setRegularSelected(selection, 'kor', true);
    selection = setSpecialSelected(selection, 'korWinter', true);
    selection = { ...selection, sibling: true, runningMate: true, specialPayment: 'split' };
    const c = calculateCourseSelection(selection);
    expect(c.monthlyTotal).toBe(960000);
    expect(c.specialTotal).toBe(150000);
    expect(c.january).toBe(75000);
    expect(c.february).toBe(75000);
    expect(c.runningMate).toBe(true);
    const built = applicationFromSelection(selection, '가상학생');
    expect(built.summary_text).toContain('3과목 수강 할인: -80,000원');
    expect(built.summary_text).toContain('형제, 남매 할인: -10,000원');
    expect(built.summary_text).toContain('특강비 납부 방법: 1·2월 나눠 내기 (1월 75,000원 / 2월 75,000원)');
  });

  it('필수 정규 수업 없는 특강은 선택할 수 없고 정규 해제 시 함께 해제한다', () => {
    let selection = makeCourseSelection('g2');
    selection = setSpecialSelected(selection, 'korWinter', true);
    expect(selection.specials.korWinter).toBeFalsy();
    selection = setRegularSelected(selection, 'kor', true);
    selection = setSpecialSelected(selection, 'korWinter', true);
    expect(selection.specials.korWinter).toBe(true);
    selection = setRegularSelected(selection, 'kor', false);
    expect(selection.specials.korWinter).toBe(false);
  });

  it('기존 학부모 신청의 수학 옵션·특강·납부 방법을 선택 상태로 복원한다', () => {
    const selection = selectionFromApplication({
      grade: '예비고2',
      regular: [
        { id: '', name: '수학 (대수 + 기하)', option: '주 8시간', time: null, price: 450000 },
        { id: '', name: '국어', option: '주 4시간', time: null, price: 280000 },
      ],
      special: [{ id: '', name: '국어 평가원 기출 분석 특강', price: 150000 }],
      running_mate: true,
      sibling: false,
      summary_text: '[더멘토학원 2027 수업신청]\n특강비 납부 방법: 1·2월 나눠 내기',
    });
    expect(selection.regular.math).toBe(true);
    expect(selection.options.math).toBe('m2');
    expect(selection.specials.korWinter).toBe(true);
    expect(selection.specialPayment).toBe('split');
    expect(selection.runningMate).toBe(true);
  });

  it('재원생의 신청자 구분과 연락처를 함께 가져온다', () => {
    const student = { parent_phone: '010-1111-2222', student_phone: '010-3333-4444', phone: '010-5555-6666' };
    expect(contactForStudent(student, 'parent')).toEqual({ phone: '010-1111-2222', applicant: '학부모' });
    expect(contactForStudent(student, 'student')).toEqual({ phone: '010-3333-4444', applicant: '학생' });
    expect(contactForStudent({ parent_phone: null, student_phone: null, phone: '010-5555-6666' }, 'student').phone).toBe('010-5555-6666');
  });

  it('선택 목록에 없는 기존 직접 입력 항목은 보존한다', () => {
    const selection = selectionFromApplication({
      grade: '예비고1',
      regular: [{ id: 'custom', name: '개별 맞춤 수업', option: null, time: null, price: 100000 }],
      special: [{ id: 'custom-special', name: '개별 맞춤 특강', price: null }],
      running_mate: false,
      sibling: false,
      summary_text: '기존 신청',
    });
    expect(selection.extraRegular[0].name).toBe('개별 맞춤 수업');
    expect(selection.extraSpecial[0].name).toBe('개별 맞춤 특강');
    expect(calculateCourseSelection(selection).monthlyTotal).toBe(100000);
  });
});

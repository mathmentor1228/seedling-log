import { describe, expect, it } from 'vitest';
import { filterApplications, summarizeApplications, type CourseApplication } from './courseApplications';
import { diffApplications, parentConfirmMessage, resolveApplications, specialPaymentMethod } from './courseGroups';
import { buildRoster } from './courseRoster';

const math = { id: 'math', name: '수학', option: '대수 + 기하', time: null, price: 450000 };
const korWinter = { id: 'korWinter', name: '국어 평가원 기출 분석 특강', price: 150000 };
const mathWinter = { id: 'mathWinter', name: '수학 겨울특강', price: 200000 };
const text = (pay: string) => `[더멘토학원 2027 수업신청]\n학생: 가상학생\n특강비 납부 방법: ${pay}\n`;

// 모두 가상 입력이다 (실제 신청·학생 아님)
const app = (over: Partial<CourseApplication>): CourseApplication => ({
  id: 'x', created_at: '2026-12-12T05:00:00Z', season: '2027-winter', student_name: '가상학생', phone: '010-0000-0001',
  applicant: '학부모', grade: '예비고2', regular: [math], special: [korWinter], running_mate: false, sibling: false,
  monthly_total: 450000, special_total: 150000, summary_text: text('일시납'), status: '접수', admin_note: null, student_id: null, ...over,
});

const parent = app({ id: 'p', student_id: 's1' });
const studentChanged = app({
  id: 'c', student_id: 's1', applicant: '학생', phone: '010-0000-0002', created_at: '2026-12-12T06:00:00Z',
  special: [mathWinter], special_total: 200000, summary_text: text('분납'),
});

describe('같은 학생 신청 묶기', () => {
  it('학부모 신청 뒤 학생이 다른 특강·분납으로 신청해도 두 원본을 보존하고 학부모 신청을 기준으로 둔다', () => {
    const all = [studentChanged, parent];
    const r = resolveApplications(all);
    expect(all).toHaveLength(2); // 원본은 그대로
    expect(r.basis.map((a) => a.id)).toEqual(['p']);
    expect(r.info.get('p')).toMatchObject({ role: 'basis', groupSize: 2, needsIdentityCheck: false });
    expect(r.info.get('c')).toMatchObject({ role: 'superseded', basisId: 'p', diff: null });
    expect(r.superseded).toBe(1);
    // 차이는 학부모 기준 행에만
    const diff = r.info.get('p')!.diff!;
    expect(diff.items.map((d) => d.label)).toEqual(['특강', '특강비 납부 방법']);
    expect(diff.message).toBe('수강신청 내용 중 특강, 특강비 납부 방법이 달라 확인드립니다. 현재 학부모님 신청을 기준으로 두었습니다. 그대로 진행할지, 수정할 항목이 있는지 알려주세요.');
    expect(diff.message).not.toMatch(/010|가상학생/); // 연락처·이름 없음
    // 집계·명단은 학부모 신청만
    expect(summarizeApplications(r.basis)).toMatchObject({ total: 1, bySpecial: { '국어 평가원 기출 분석 특강': 1 } });
    expect(buildRoster(all)[0].classes.map((c) => c.name)).not.toContain('수학 겨울특강');
  });

  it('학부모와 학생 내용이 같으면 확인 문구가 없다', () => {
    const same = app({ id: 'c', student_id: 's1', applicant: '학생', phone: '010-0000-0002', created_at: '2026-12-12T06:00:00Z' });
    const r = resolveApplications([parent, same]);
    expect(r.basis.map((a) => a.id)).toEqual(['p']);
    expect(r.info.get('p')!.diff).toBeNull();
    expect(r.info.get('c')!.diff).toBeNull();
  });

  it('이름만 같고 재원생으로 확인되지 않았으면 합치지 않고 동일인 확인 필요로 표시한다', () => {
    const a = app({ id: 'a' });
    const b = app({ id: 'b', phone: '010-9999-9999', applicant: '학생', created_at: '2026-12-12T06:00:00Z' });
    const samePhoneToo = app({ id: 'd', applicant: '학생', created_at: '2026-12-12T07:00:00Z' });
    const r = resolveApplications([a, b, samePhoneToo]);
    expect(r.basis.map((x) => x.id).sort()).toEqual(['a', 'b', 'd']);
    expect([...r.info.values()].every((i) => i.needsIdentityCheck && i.role === 'basis' && !i.diff)).toBe(true);
    expect(summarizeApplications(r.basis).total).toBe(3);
  });

  it('이름이 같아도 서로 다른 재원생에 연결돼 있으면 따로 세고 확인 표시도 없다', () => {
    const r = resolveApplications([app({ id: 'a', student_id: 's1' }), app({ id: 'b', student_id: 's2', applicant: '학생' })]);
    expect(r.basis).toHaveLength(2);
    expect([...r.info.values()].some((i) => i.needsIdentityCheck || i.diff)).toBe(false);
  });

  it('한 건만 재원생에 연결했으면 아직 합치지 않고 두 건 모두 확인 필요다', () => {
    const r = resolveApplications([parent, app({ id: 'u', applicant: '학생' })]);
    expect(r.basis).toHaveLength(2);
    expect(r.info.get('p')!.needsIdentityCheck).toBe(true);
    expect(r.info.get('u')!.needsIdentityCheck).toBe(true);
  });

  it('취소된 학부모 신청은 기준이 될 수 없고, 남은 학생 신청이 기준이 된다', () => {
    const r = resolveApplications([{ ...parent, status: '취소' }, studentChanged]);
    expect(r.basis.map((a) => a.id)).toEqual(['c']);
    expect(r.cancelled).toBe(1);
    expect(r.info.get('p')!.role).toBe('cancelled');
    expect(r.info.get('c')).toMatchObject({ role: 'basis', diff: null });
  });

  it('서로 다른 시즌은 같은 재원생이어도 합치지 않는다', () => {
    const r = resolveApplications([parent, { ...studentChanged, season: '2028-winter' }]);
    expect(r.basis.map((a) => a.id).sort()).toEqual(['c', 'p']);
    expect(r.info.get('p')!.diff).toBeNull();
    expect(r.info.get('p')!.needsIdentityCheck).toBe(false);
  });

  it('학부모 신청이 여러 건이면 가장 최근 학부모 신청, 학부모 신청이 없으면 가장 최근 신청이 기준이다', () => {
    const newerParent = app({ id: 'p2', student_id: 's1', created_at: '2026-12-12T05:30:00Z', sibling: true });
    expect(resolveApplications([parent, newerParent, studentChanged]).basis.map((a) => a.id)).toEqual(['p2']);
    const olderStudent = app({ id: 'c0', student_id: 's1', applicant: '학생', created_at: '2026-12-12T04:00:00Z' });
    expect(resolveApplications([olderStudent, studentChanged]).basis.map((a) => a.id)).toEqual(['c']);
  });

  it('기준 신청은 학년 거르기 전에 고른다: 학생 신청만 그 학년이어도 명단에 끼어들지 않는다', () => {
    const studentOtherGrade = { ...studentChanged, grade: '예비고3' as const };
    const basis = resolveApplications([parent, studentOtherGrade]).basis;
    expect(filterApplications(basis, { grade: '예비고3' })).toHaveLength(0);
    expect(filterApplications(basis, { grade: '예비고2' }).map((a) => a.id)).toEqual(['p']);
    expect(resolveApplications([parent, studentOtherGrade]).info.get('p')!.diff!.items[0].label).toBe('학년');
  });
});

describe('학부모·학생 신청 비교', () => {
  it('학년·정규 옵션·특강·러닝메이트·형제 할인·납부 방법을 비교하고 순서 차이는 무시한다', () => {
    const p = app({ special: [korWinter, mathWinter] });
    expect(diffApplications(p, app({ special: [mathWinter, korWinter] }))).toEqual([]);
    const s = app({ grade: '예비고3', regular: [{ ...math, option: '대수' }], running_mate: true, sibling: true });
    expect(diffApplications(p, s).map((d) => d.label)).toEqual(['학년', '정규 과목·옵션', '특강', '러닝메이트', '형제·남매 할인']);
  });
  it("전문의 '특강비 납부 방법:' 줄을 읽는다", () => {
    expect(specialPaymentMethod(text('2회 분납'))).toBe('2회 분납');
    expect(specialPaymentMethod('납부 방법 없음')).toBe('');
  });
  it('문구의 조사를 맞춘다', () => {
    expect(parentConfirmMessage(['러닝메이트'])).toContain('러닝메이트가 달라');
    expect(parentConfirmMessage(['학년', '특강'])).toContain('학년, 특강이 달라');
  });
});

import { describe, expect, it } from 'vitest';
import type { CourseApplication } from './courseApplications';
import {
  buildRoster, homonymNames, isHomonym, mathSubjectCount, rosterApplications, rosterCopyText, rosterToCsv,
  shortSpecialName, studentRosterRows,
} from './courseRoster';

const reg = (name: string, time: string | null = null) => ({ id: '', name, option: '주 6시간', time, price: 330000 });
const app = (over: Partial<CourseApplication>): CourseApplication => ({
  id: 'a', created_at: '2026-12-12T05:00:00Z', season: '2027-winter', student_name: '홍길동', phone: '010-1234-5678',
  applicant: '학생', grade: '예비고2', regular: [], special: [], running_mate: false, sibling: false,
  monthly_total: null, special_total: null, summary_text: 'x', status: '접수', admin_note: null, student_id: null, ...over,
});

const three = [
  app({ id: '1', student_name: '나은', phone: '010-1111-1111', regular: [reg('수학 (대수 + 기하)'), reg('국어', '화 저녁 8시~10시')], special: [{ id: '', name: '국어 평가원 기출 분석 특강', price: 150000 }], running_mate: true, status: '확인' }),
  app({ id: '2', student_name: '가람', phone: '010-2222-2222', regular: [reg('수학 (대수)'), reg('국어', '화 저녁 8시~10시'), reg('탐구 (물리)', '토 오후 1시~3시')] }),
  app({ id: '3', student_name: '다솜', phone: '010-3333-3333', grade: '예비고3', regular: [reg('국어'), reg('영어')] }),
];

describe('수업별 명단', () => {
  it('학년 안에서 수업 이름으로 묶고, 정규(수학·영어·국어·과학·탐구)·특강·러닝메이트 순으로 놓는다', () => {
    const r = buildRoster(three);
    expect(r.map((g) => g.grade)).toEqual(['예비고2', '예비고3']);
    expect(r[0].classes.map((c) => c.name)).toEqual(['수학 (대수 + 기하)', '수학 (대수)', '국어', '탐구 (물리)', '국어 평가원 기출 분석 특강', '겨울 러닝메이트']);
    expect(r[1].classes.map((c) => c.name)).toEqual(['영어', '국어']);
    const kor = r[0].classes.find((c) => c.name === '국어')!;
    expect(kor.students.map((s) => s.student_name)).toEqual(['가람', '나은']); // 가나다순
    expect(kor.time).toBe('화 저녁 8시~10시');
    expect(rosterCopyText(kor)).toBe('국어 (2명): 가람, 나은');
  });

  it("'취소'한 신청은 명단에서 뺀다", () => {
    const r = buildRoster(three.map((a) => (a.id === '2' ? { ...a, status: '취소' as const } : a)));
    expect(r[0].classes.map((c) => c.name)).not.toContain('탐구 (물리)');
    expect(r[0].classes.find((c) => c.name === '국어')!.students.map((s) => s.student_name)).toEqual(['나은']);
  });

  it('같은 이름·연락처로 다시 신청했으면 가장 늦게 접수한 신청만 넣는다 (하이픈 유무 무시)', () => {
    const again = app({ id: '9', student_name: '가람', phone: '01022222222', created_at: '2026-12-12T05:11:00Z', regular: [reg('영어')] });
    const kept = rosterApplications([...three, again]);
    expect(kept.filter((a) => a.student_name === '가람').map((a) => a.id)).toEqual(['9']);
    const g2 = buildRoster([...three, again])[0];
    expect(g2.classes.map((c) => c.name)).not.toContain('수학 (대수)');
    expect(g2.classes.find((c) => c.name === '영어')!.students).toHaveLength(1);
  });

  it('이름은 같고 연락처가 다르면 둘 다 넣고 동명이인으로 표시한다', () => {
    const other = app({ id: '8', student_name: '가람', phone: '010-9999-9999', regular: [reg('국어')] });
    const kept = rosterApplications([...three, other]);
    expect(kept.filter((a) => a.student_name === '가람')).toHaveLength(2);
    const homonyms = homonymNames(kept);
    expect(isHomonym(other, homonyms)).toBe(true);
    expect(isHomonym(three[0], homonyms)).toBe(false);
  });

  it('수학은 학년별로 1과목·2과목 신청 인원을 센다', () => {
    expect(mathSubjectCount('수학 (대수 + 기하)')).toBe(2);
    expect(mathSubjectCount('수학 (확률과 통계)')).toBe(1);
    expect(mathSubjectCount('수학')).toBe(1);
    const r = buildRoster(three);
    expect(r[0].math).toEqual({ one: 1, two: 1 });
    expect(r[1].math).toEqual({ one: 0, two: 0 });
  });

  it('명단 엑셀은 한 아이가 세 수업을 신청했으면 세 줄이다', () => {
    const csv = rosterToCsv(buildRoster([three[1]]), () => '2026-12-12 14:00');
    const lines = csv.replace('\uFEFF', '').split('\r\n');
    expect(lines[0]).toBe('학년,수업,시간,이름,연락처,신청자,상태,접수 시각');
    expect(lines).toHaveLength(4);
    // 하이픈 없이 온 번호도 엑셀에서 앞자리 0이 떨어지지 않게 하이픈을 넣는다
    expect(rosterToCsv(buildRoster([{ ...three[2], phone: '01033333333' }]), () => 'x')).toContain('010-3333-3333');
    expect(lines[3]).toBe('예비고2,탐구 (물리),토 오후 1시~3시,가람,010-2222-2222,학생,접수,2026-12-12 14:00');
  });

  it('아이별 표는 칸마다 수업 이름을 짧게 적는다', () => {
    const rows = studentRosterRows(three);
    expect(rows.map((r) => r.app.student_name)).toEqual(['가람', '나은', '다솜']);
    expect(rows[1]).toMatchObject({ math: '대수+기하', kor: '국어', eng: '', sci: '', special: '국어 기출', runningMate: true });
    expect(rows[0].sci).toBe('물리');
    expect(shortSpecialName('수학 겨울특강')).toBe('수학');
  });
});

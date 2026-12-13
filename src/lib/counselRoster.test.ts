import { describe, expect, it } from 'vitest';
import { isCounselRosterStudent } from './counselRoster';

const student = { school_level: '고등', grade_year: 1, school: '가상고등학교', grade: '1', enrollment_status: '재학' };
describe('현재 고1·고2 상담명단', () => {
  it.each([1, 2])('현재 고%d 재원생은 포함', grade_year => {
    expect(isCounselRosterStudent({ ...student, grade_year })).toBe(true);
  });
  it('고3은 제외', () => expect(isCounselRosterStudent({ ...student, grade_year: 3 })).toBe(false));
  it.each(['초등', '중등'])('%s 학생은 제외', school_level => {
    expect(isCounselRosterStudent({ ...student, school_level })).toBe(false);
  });
  it.each(['휴학', '퇴원'])('%s 학생은 제외', enrollment_status => {
    expect(isCounselRosterStudent({ ...student, enrollment_status })).toBe(false);
  });
  it('재등원 고2는 포함', () => expect(isCounselRosterStudent({ ...student, grade_year: 2, enrollment_status: '재등원' })).toBe(true));
  it('구조화된 현재 학년이 표시용 학년보다 우선', () => expect(isCounselRosterStudent({ ...student, grade_year: 3, grade: '고2' })).toBe(false));
  it('구조화된 학년이 없으면 기존 학교·학년 표시 사용', () => expect(isCounselRosterStudent({ ...student, school_level: null, grade_year: null, grade: '2학년' })).toBe(true));
  it('불명확한 학년은 제외', () => expect(isCounselRosterStudent({ ...student, grade_year: null, grade: null })).toBe(false));
});
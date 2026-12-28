import { describe, expect, it } from 'vitest';
import { summaryApplications, summarizeApplications, type CourseApplication } from './courseApplications';
import { resolveApplications } from './courseGroups';

const app = (id: string, patch: Partial<CourseApplication> = {}): CourseApplication => ({
  id, created_at: '2026-12-28T01:00:00Z', season: '2027-winter', student_name: '가상학생', phone: '01012345678',
  applicant: '학부모', grade: '예비고2', regular: [], special: [], running_mate: false, sibling: false,
  monthly_total: null, special_total: null, summary_text: '가상 신청', status: '접수', admin_note: null, student_id: null, ...patch,
});
const rows = [
  app('parent', { student_id: 's1', regular: [{ id: 'math', name: '수학', price: 330000, option: null, time: null }], special: [{ id: 'winter', name: '수학 겨울특강', price: 150000 }], running_mate: true }),
  app('student', { student_id: 's1', applicant: '학생', regular: [{ id: 'eng', name: '영어', price: 330000, option: null, time: null }] }),
  app('other', { grade: '예비고1' }), app('cancelled', { status: '취소' }),
];
describe('숫자 박스 학생 목록', () => {
  const basis = resolveApplications(rows).basis;
  const summary = summarizeApplications(basis);
  it('전체 박스는 취소·중복 원본을 빼고 집계 숫자와 같은 신청을 보여준다', () => {
    expect(summaryApplications(basis, 'all').map(a => a.id).sort()).toEqual(['other', 'parent']);
    expect(summaryApplications(basis, 'all')).toHaveLength(summary.total);
  });
  it('학년 박스는 그 학년만 보여준다', () => {
    expect(summaryApplications(basis, 'grade:예비고1').map(a => a.id)).toEqual(['other']);
    expect(summaryApplications(basis, 'grade:예비고2')).toHaveLength(summary.byGrade['예비고2']);
  });
  it('과목 박스는 집계 기준 학부모 신청의 과목만 사용한다', () => {
    expect(summaryApplications(basis, 'subject:수학').map(a => a.id)).toEqual(['parent']);
    expect(summaryApplications(basis, 'subject:영어')).toEqual([]);
  });
  it('특강 박스는 해당 특강 이름으로 정확히 거른다', () => {
    expect(summaryApplications(basis, 'special:수학 겨울특강').map(a => a.id)).toEqual(['parent']);
    expect(summaryApplications(basis, 'special:수학')).toEqual([]);
  });
  it('러닝메이트 박스는 신청자만 보여준다', () => {
    expect(summaryApplications(basis, 'running').map(a => a.id)).toEqual(['parent']);
    expect(summaryApplications(basis, 'running')).toHaveLength(summary.runningMate);
  });
});
import { describe, it, expect } from 'vitest';
import { applicationContent, validateAdminApplication } from './courseApplicationEditor';
import { type CourseApplication, type CourseApplicationInput } from './courseApplications';
const valid: CourseApplicationInput = { student_name:'가상학생',phone:'010-0000-0000',applicant:null,grade:'예비고1',regular:[{id:'math',name:'수학',option:'기하',time:'월 17:00',price:100000}],special:[],running_mate:false,sibling:false,monthly_total:100000,special_total:null,summary_text:'가상 신청 내용' };
describe('원장 신청 편집', () => {
  it('이름·학년·시간·금액의 수정 입력을 반영한다', () => {
    const edited = { ...valid,student_name:'가상변경',grade:'예비고2' as const, regular:[{...valid.regular[0],time:'금 18:30',price:220000}],monthly_total:220000 };
    expect(validateAdminApplication(edited)).toEqual(edited);
  });
  it('저장 내용에 원본·연결·상태 등 관리 필드를 포함하지 않는다', () => {
    const a = {...valid,id:'fake',created_at:'2026-12-24',season:'2027-winter',status:'확인',student_id:'fake-student',admin_note:'기존 메모', original_submission: {...valid},added_by_admin:false} as unknown as CourseApplication;
    const content = applicationContent(a);
    expect(content).toEqual(valid);
    expect(Object.keys(content)).not.toContain('original_submission');
    expect(a.admin_note).toBe('기존 메모');
  });
  it('잘못된 금액과 필수 정보 누락은 저장 전에 차단한다', () => {
    expect(() => validateAdminApplication({...valid,monthly_total:-1})).toThrow('한 달 수강료');
    expect(() => validateAdminApplication({...valid,student_name:''})).toThrow('학생 이름');
    expect(() => validateAdminApplication({...valid,summary_text:''})).toThrow('신청 내용');
  });
  it('금액과 전문을 임의로 계산하거나 바꾸지 않는다', () => {
    const data = {...valid,monthly_total:330000,special:[{id:'',name:'가상 특강',price:50000}],special_total:40000,sibling:true};
    expect(validateAdminApplication(data)).toEqual(data);
  });
});

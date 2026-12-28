import { describe, expect, it } from 'vitest';
import { netStudyMinutes, proofCountError, belowFiveHours, taskState, runningmateState, seoulDate, weekStart } from './runningmate';
describe('러닝메이트 기본 운영 규칙',()=>{
 it('스톱워치 시간과 분이 모두 있어야 하원 가능',()=>{expect(netStudyMinutes('','20')).toBeNull();expect(netStudyMinutes('5','')).toBeNull();expect(netStudyMinutes('5','20')).toBe(320);});
 it('분은 0~59, 하루 최대 24시간',()=>{expect(netStudyMinutes('2','60')).toBeNull();expect(netStudyMinutes('-1','0')).toBeNull();expect(netStudyMinutes('1.5','0')).toBeNull();expect(netStudyMinutes('24','0')).toBe(1440);expect(netStudyMinutes('24','1')).toBeNull();});
 it('5시간 미만은 표시만 하고 시간 입력은 허용',()=>{expect(netStudyMinutes('4','59')).toBe(299);expect(belowFiveHours(299)).toBe(true);expect(belowFiveHours(300)).toBe(false);expect(belowFiveHours(null)).toBe(false);});
 it('필수 사진은 1~3장',()=>{expect(proofCountError(0,true)).not.toBeNull();expect(proofCountError(1,true)).toBeNull();expect(proofCountError(3,true)).toBeNull();expect(proofCountError(4,true)).not.toBeNull();});
 it('사진 선택 과제는 사진 없이 제출 가능',()=>{expect(proofCountError(0,false)).toBeNull();expect(proofCountError(4,false)).not.toBeNull();});
 it('제출과 교사 통과를 구분한다',()=>{expect(taskState('submitted')).toBe('제출 완료');expect(taskState('passed')).toBe('통과');expect(taskState('redo')).toBe('다시 하기');});
 it('등원 전, 공부 중, 하원 상태 표시',()=>{expect(runningmateState('scheduled')).toBe('등원 전');expect(runningmateState('in_progress')).toBe('공부 중');expect(runningmateState('completed')).toBe('하원');});
 it('한국 날짜와 월요일 주간 범위',()=>{expect(seoulDate(new Date('2026-12-28T18:00:00Z'))).toBe('2026-12-29');expect(weekStart('2026-12-29')).toBe('2026-12-28');expect(weekStart('2027-01-03')).toBe('2026-12-28');});
});

import {describe,it,expect} from 'vitest';
import {activeDays,splitLectures,planDeadlineOpen,canLeave,photoKindsError,previewItem,blankPlanItem} from './runningmatePlanner';
describe('주간 플래너 운영 규칙',()=>{
 it('7강은 정상 주 2·2·1·1·1, 강 번호가 이어진다',()=>{expect(splitLectures(1,7,activeDays('2027-01-04',[])).map(x=>[x.count,x.from,x.to])).toEqual([[2,1,2],[2,3,4],[1,5,5],[1,6,6],[1,7,7]]);});
 it('설 휴무 주 7강은 2·2·2·1',()=>{const days=activeDays('2027-02-01',['2027-02-05']);expect(days).toHaveLength(4);expect(splitLectures(1,7,days).map(x=>[x.count,x.from,x.to])).toEqual([[2,1,2],[2,3,4],[2,5,6],[1,7,7]]);});
 it('3강/4일은 0인 날 과제를 만들지 않는다',()=>{expect(splitLectures(3,3,['a','b','c','d']).map(x=>x.date)).toEqual(['a','b','c']);});
 it('기간 밖·주말·휴무 제외 후 총 38일',()=>{const off=['2027-02-05','2027-02-08'];const weeks=['2027-01-04','2027-01-11','2027-01-18','2027-01-25','2027-02-01','2027-02-08','2027-02-15','2027-02-22'];expect(weeks.flatMap(w=>activeDays(w,off))).toHaveLength(38);expect(activeDays('2027-03-01',off)).toEqual([]);});
 it('전주 금요일 한국 18시까지 제출, 첫 주 예외',()=>{expect(planDeadlineOpen('2027-01-11',new Date('2027-01-08T09:00:00Z'))).toBe(true);expect(planDeadlineOpen('2027-01-11',new Date('2027-01-08T09:00:01Z'))).toBe(false);expect(planDeadlineOpen('2027-01-04',new Date('2027-01-04T03:00:00Z'))).toBe(true);expect(planDeadlineOpen('2027-01-04',new Date('2027-01-05T03:00:00Z'))).toBe(true);});
 it('필기와 캡처 각각 1~3장, 한 종류만은 제출 불가',()=>{expect(photoKindsError(['note','capture'],[{kind:'note'}])).not.toBeNull();expect(photoKindsError(['note','capture'],[{kind:'note'},{kind:'capture'}])).toBeNull();expect(photoKindsError(['note','capture'],Array(4).fill({kind:'capture'}))).not.toBeNull();});
 it('모두 통과 또는 직원 예외 확인만 하원 가능',()=>{expect(canLeave([{status:'submitted'}],null)).toBe(false);expect(canLeave([{status:'passed'}],null)).toBe(true);expect(canLeave([{status:'todo'}],'confirmed')).toBe(true);});
 it('선생님 휴무일 항목은 제외 안내, 과목별 독립 분할',()=>{expect(previewItem({...blankPlanItem('teacher'),weekday:5},'2027-02-01',['2027-02-05'])[0].skipped).toBe(true);expect(previewItem({...blankPlanItem('student'),total_units:3},'2027-01-04',[])).toHaveLength(3);});
});

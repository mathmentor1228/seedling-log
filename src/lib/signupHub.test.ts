import { describe, expect, it } from 'vitest';
import { autoMatchStudent, dateLabel, directAddCheck, roomSpan, seatsLeft, shiftDate, signupTimeError, timeOptions, todayKst } from './signupHub';

const roster = [{ id: 'a', name: '가상학생_M' }, { id: 'b', name: '가상둘' }, { id: 'c', name: '가상둘_H' }];

describe('신청·임시 배정 규칙', () => {
  it('신청 시간은 30분 간격에 제한하지 않는다', () => {
    expect(signupTimeError('17:10', '18:45')).toBeNull();
    expect(signupTimeError('17:10', '')).toBeNull();
  });

  it('잘못된 시간이나 시작보다 이른 종료 시간은 저장하지 않는다', () => {
    expect(signupTimeError('', '18:00')).not.toBeNull();
    expect(signupTimeError('25:00', '')).not.toBeNull();
    expect(signupTimeError('17:00', '17:00')).not.toBeNull();
    expect(signupTimeError('18:00', '17:00')).not.toBeNull();
  });

  it('정원이 찬 시간대에는 직접 추가도 막는다', () => {
    const slot = { capacity: 2, entries: [{ student_id: 'x', student_name: '하나' }, { student_id: null, student_name: '둘' }] };
    expect(seatsLeft(slot)).toBe(0);
    expect(directAddCheck(slot, { id: 'a', name: '가상학생_M' })).toEqual({ ok: false, reason: 'full' });
  });

  it('자리가 남으면 직접 추가할 수 있다', () => {
    const slot = { capacity: 2, entries: [{ student_id: 'x', student_name: '하나' }] };
    expect(directAddCheck(slot, { id: 'a', name: '가상학생_M' })).toEqual({ ok: true });
  });

  it('같은 시간대에 이미 있는 학생은 다시 넣지 않는다 (연결 전 이름 신청 포함)', () => {
    const linked = { capacity: 5, entries: [{ student_id: 'a', student_name: '가상학생' }] };
    expect(directAddCheck(linked, { id: 'a', name: '가상학생_M' })).toEqual({ ok: false, reason: 'duplicate' });
    const byName = { capacity: 5, entries: [{ student_id: null, student_name: '가상학생' }] };
    expect(directAddCheck(byName, { id: 'a', name: '가상학생_M' })).toEqual({ ok: false, reason: 'duplicate' });
  });

  it('이름이 한 명과만 맞을 때만 재원생으로 자동 연결한다', () => {
    expect(autoMatchStudent('가상학생', roster)).toBe('a');
    expect(autoMatchStudent('가상둘', roster)).toBeNull();
    expect(autoMatchStudent('없는이름', roster)).toBeNull();
  });

  it('강의실 임시 배정은 끝이 시작보다 늦고 30분 단위여야 한다', () => {
    expect(roomSpan('17:00', '18:30')).toBe(3);
    expect(roomSpan('17:00', '17:00')).toBeNull();
    expect(roomSpan('18:00', '17:00')).toBeNull();
    expect(roomSpan('17:00', '17:20')).toBeNull();
  });

  it('날짜 이동·표시는 달과 요일을 넘겨도 맞다', () => {
    expect(shiftDate('2026-12-31', 1)).toBe('2027-01-01');
    expect(shiftDate('2026-03-01', -1)).toBe('2026-02-28');
    expect(dateLabel('2026-12-25')).toBe('12월 25일 (금)');
    expect(todayKst(new Date('2026-12-22T15:30:00Z'))).toBe('2026-12-23');
    expect(timeOptions('09:00', '10:00')).toEqual(['09:00', '09:30', '10:00']);
  });
});

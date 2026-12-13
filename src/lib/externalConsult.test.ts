// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { validateExternalConsult, normalizeGuardianPhone, EXTERNAL_CONSULT_SLOT_TIMES, EXTERNAL_CONSULT_LEGACY_TIMES } from '../../supabase/functions/external-consult-apply/validate';
import { EXTERNAL_CONSULT_ORIGIN, handleExternalConsult } from '../../supabase/functions/external-consult-apply/handler';

// 모두 가상 입력이다. 실제 주소로 보내지 않는다.
const valid = {
  name: '가상보호자녀', school: '가상고등학교', phone: '010-0000-1234', grade: 'h1',
  subjects: ['수학', '영어'], time: '평일 저녁', website: '', guardian: true, consent: true,
  policy: 'mentor-external-consult-2027-v1', requestId: '3f2b8c1e-9a4d-4e6f-8b7a-1c2d3e4f5a6b',
};
const post = (body: unknown, headers: Record<string, string> = {}) =>
  new Request('http://local.test/external-consult-apply', {
    method: 'POST',
    headers: { origin: EXTERNAL_CONSULT_ORIGIN, 'content-type': 'application/json', ...headers },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
const deps = (...args: [open?: string | undefined, errorCode?: string | null]) => {
  const open = args.length ? args[0] : 'true';
  const submit = vi.fn(async (_entry: unknown) => ({ errorCode: args[1] ?? null }));
  return { open, submit };
};

describe('외부 상담 신청 입력 검사', () => {
  it('올바른 신청은 학년을 현재 학년으로 옮기고 연락처를 숫자로 정리한다', () => {
    const r = validateExternalConsult(valid);
    expect(r).toEqual({ ok: true, honeypot: false, entry: {
      request_id: valid.requestId, name: '가상보호자녀', school: '가상고등학교', phone: '01000001234',
      school_level: '고', grade_year: 1, subjects: ['수학', '영어'], time: '평일 저녁',
    } });
    expect(validateExternalConsult({ ...valid, grade: 'm3' })).toMatchObject({ entry: { school_level: '중', grade_year: 3 } });
    expect(validateExternalConsult({ ...valid, grade: 'h2' })).toMatchObject({ entry: { school_level: '고', grade_year: 2 } });
  });

  it('과목은 허용 목록만, 중복 없이, 아직 미정은 단독으로만 받는다', () => {
    const bad = (subjects: unknown) => validateExternalConsult({ ...valid, subjects });
    expect(bad([])).toEqual({ ok: false, fields: ['subjects'] });
    expect(bad(['수학', '수학'])).toEqual({ ok: false, fields: ['subjects'] });
    expect(bad(['아직 미정', '수학'])).toEqual({ ok: false, fields: ['subjects'] });
    expect(bad(['사회'])).toEqual({ ok: false, fields: ['subjects'] });
    expect(bad('수학')).toEqual({ ok: false, fields: ['subjects'] });
    expect(bad(['아직 미정'])).toMatchObject({ ok: true });
  });

  it('보호자·동의·정책·요청 번호·시간·학년이 맞지 않으면 거절한다', () => {
    const r = validateExternalConsult({ ...valid, guardian: 'true', consent: false, policy: 'v0', requestId: 'abc', time: '새벽', grade: 'h3' });
    expect(r).toEqual({ ok: false, fields: ['grade', 'time', 'guardian', 'consent', 'policy', 'requestId'] });
    // UUID v1은 받지 않는다
    expect(validateExternalConsult({ ...valid, requestId: '3f2b8c1e-9a4d-1e6f-8b7a-1c2d3e4f5a6b' })).toEqual({ ok: false, fields: ['requestId'] });
  });

  it('희망 시간은 월~금 15:00~18:00 30분 간격 35개와 예전 5개만 받는다', () => {
    const at = (time: unknown) => validateExternalConsult({ ...valid, time });
    expect(EXTERNAL_CONSULT_SLOT_TIMES).toHaveLength(35);
    expect(new Set(EXTERNAL_CONSULT_SLOT_TIMES).size).toBe(35);
    expect(at('월요일 15:00')).toMatchObject({ ok: true, entry: { time: '월요일 15:00' } });
    expect(at('금요일 18:00')).toMatchObject({ ok: true, entry: { time: '금요일 18:00' } });
    for (const time of EXTERNAL_CONSULT_SLOT_TIMES) expect(at(time)).toMatchObject({ ok: true, entry: { time } });
    // 주말·시간 밖·간격 밖·모양이 다른 값은 거절
    for (const time of ['토요일 15:00', '일요일 16:00', '월요일 14:30', '금요일 18:30', '월요일 15:15', '월요일 15시', '월 15:00', '월요일  15:00', ' 월요일 15:00', '월요일 15:00 ', 15, null]) {
      expect(at(time)).toEqual({ ok: false, fields: ['time'] });
    }
    // 예전 폼을 열어 둔 세션의 값은 그대로 받는다
    expect(EXTERNAL_CONSULT_LEGACY_TIMES).toEqual(['평일 오전', '평일 오후', '평일 저녁', '주말', '시간 조율 가능']);
    for (const time of EXTERNAL_CONSULT_LEGACY_TIMES) expect(at(time)).toMatchObject({ ok: true, entry: { time } });
  });

  it('이름·학교 길이와 연락처 형식을 검사하고, 모르는 칸은 거절한다', () => {
    expect(validateExternalConsult({ ...valid, name: '가', school: 'x'.repeat(41), phone: '02-123-4567' }))
      .toEqual({ ok: false, fields: ['name', 'school', 'phone'] });
    expect(validateExternalConsult({ ...valid, name: '<script>' })).toEqual({ ok: false, fields: ['name'] });
    expect(validateExternalConsult({ ...valid, token: 'x' })).toEqual({ ok: false, fields: ['unknown_field'] });
    expect(normalizeGuardianPhone('+82 10-0000-1234')).toBe('01000001234');
    expect(normalizeGuardianPhone('01000001234')).toBe('01000001234');
    expect(normalizeGuardianPhone('010-0000-12')).toBeNull();
    expect(normalizeGuardianPhone('010-0000-1234 ext')).toBeNull();
  });

  it('숨김 칸이 채워지면 저장 대상이 아니다', () => {
    expect(validateExternalConsult({ ...valid, website: 'http://spam' })).toEqual({ ok: true, honeypot: true });
    expect(validateExternalConsult({ ...valid, website: undefined })).toEqual({ ok: false, fields: ['website'] });
  });
});

describe('외부 상담 신청 요청 처리', () => {
  it('스위치가 꺼져 있으면 내용을 저장하지 않고 닫는다 (값이 없거나 true가 아닐 때)', async () => {
    for (const open of [undefined, '', 'false', 'TRUE', '1']) {
      const d = deps(open);
      const res = await handleExternalConsult(post(valid), d);
      expect(res.status).toBe(503);
      expect(await res.json()).toEqual({ ok: false, error: 'closed' });
      expect(d.submit).not.toHaveBeenCalled();
    }
  });

  it('성공은 201 {ok:true}만 돌려주고 개인정보·번호를 담지 않는다', async () => {
    const d = deps();
    const res = await handleExternalConsult(post(valid), d);
    expect(res.status).toBe(201);
    const textBody = await res.text();
    expect(textBody).toBe('{"ok":true}');
    expect(res.headers.get('access-control-allow-origin')).toBe(EXTERNAL_CONSULT_ORIGIN);
    expect(d.submit).toHaveBeenCalledTimes(1);
    expect(d.submit.mock.calls[0][0]).toMatchObject({ request_id: valid.requestId, phone: '01000001234' });
  });

  it('허용하지 않은 주소·주소 없음·다른 방식은 거절한다', async () => {
    const d = deps();
    expect((await handleExternalConsult(post(valid, { origin: 'https://seedling-log.lovable.app' }), d)).status).toBe(403);
    const noOrigin = new Request('http://local.test/x', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(valid) });
    expect((await handleExternalConsult(noOrigin, d)).status).toBe(403);
    const get = new Request('http://local.test/x', { method: 'GET', headers: { origin: EXTERNAL_CONSULT_ORIGIN } });
    expect((await handleExternalConsult(get, d)).status).toBe(405);
    const options = new Request('http://local.test/x', { method: 'OPTIONS', headers: { origin: EXTERNAL_CONSULT_ORIGIN } });
    const pre = await handleExternalConsult(options, d);
    expect(pre.status).toBe(204);
    expect(pre.headers.get('access-control-allow-methods')).toBe('POST, OPTIONS');
    expect(d.submit).not.toHaveBeenCalled();
  });

  it('4096바이트를 넘거나 JSON이 아니면 거절한다', async () => {
    const d = deps();
    const big = await handleExternalConsult(post({ ...valid, school: '가'.repeat(1400) }), d);
    expect(big.status).toBe(413);
    expect((await handleExternalConsult(post('{not json'), d)).status).toBe(400);
    expect((await handleExternalConsult(post(valid, { 'content-type': 'text/plain' }), d)).status).toBe(415);
    expect(d.submit).not.toHaveBeenCalled();
  });

  it('잘못된 값은 칸 이름만 돌려주고, 숨김 칸 요청은 저장 없이 성공처럼 답한다', async () => {
    const d = deps();
    const bad = await handleExternalConsult(post({ ...valid, phone: '010-9999-0000x', name: '가' }), d);
    expect(bad.status).toBe(400);
    const badText = await bad.text();
    expect(JSON.parse(badText)).toEqual({ ok: false, error: 'invalid', fields: ['name', 'phone'] });
    expect(badText).not.toContain('9999');
    const pot = await handleExternalConsult(post({ ...valid, website: 'x' }), d);
    expect(pot.status).toBe(201);
    expect(d.submit).not.toHaveBeenCalled();
  });

  it('DB가 거절하면(삭제 예약 없음 등) 개인정보 없이 닫힘·일시 오류로 답한다', async () => {
    const gate = await handleExternalConsult(post(valid), deps('true', 'XCG01'));
    expect(gate.status).toBe(503);
    expect(await gate.json()).toEqual({ ok: false, error: 'closed' });
    const other = await handleExternalConsult(post(valid), deps('true', '23514'));
    expect(await other.json()).toEqual({ ok: false, error: 'unavailable' });
    const thrown = await handleExternalConsult(post(valid), { open: 'true', submit: async () => { throw new Error('010-0000-1234'); } });
    expect(await thrown.text()).toBe('{"ok":false,"error":"unavailable"}');
  });
});

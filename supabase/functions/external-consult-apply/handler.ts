// EXTERNAL-CONSULT-2027: 요청 처리 순서를 한곳에 둔다 (index.ts는 환경값과 DB 호출만 넘긴다).
// 응답과 로그에는 이름·연락처·토큰·행 번호를 넣지 않는다.
import { EXTERNAL_CONSULT_MAX_BYTES, validateExternalConsult, type ExternalConsultEntry } from './validate.ts';

export const EXTERNAL_CONSULT_ORIGIN = 'https://thementor-2027-courses.mathmentor1228.chatgpt.site';

export type ExternalConsultDeps = {
  /** MENTOR_EXTERNAL_CONSULT_OPEN 값. 정확히 'true'일 때만 접수한다. */
  open: string | undefined;
  /** 저장. 실패하면 오류 코드만 돌려준다. */
  submit: (entry: ExternalConsultEntry) => Promise<{ errorCode: string | null }>;
  log?: (event: string, code?: string) => void;
};

const cors: Record<string, string> = {
  'Access-Control-Allow-Origin': EXTERNAL_CONSULT_ORIGIN,
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'content-type',
  'Access-Control-Max-Age': '600',
  Vary: 'Origin',
};

const json = (body: unknown, status: number) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });

async function readLimited(req: Request, max: number): Promise<string | null> {
  const declared = Number(req.headers.get('content-length') || '0');
  if (declared > max) return null;
  if (!req.body) return '';
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > max) { await reader.cancel(); return null; }
    chunks.push(value);
  }
  const all = new Uint8Array(total);
  let at = 0;
  for (const c of chunks) { all.set(c, at); at += c.byteLength; }
  return new TextDecoder().decode(all);
}

export async function handleExternalConsult(req: Request, deps: ExternalConsultDeps): Promise<Response> {
  const log = deps.log ?? (() => {});
  const originOk = req.headers.get('origin') === EXTERNAL_CONSULT_ORIGIN;
  if (req.method === 'OPTIONS') return new Response(null, { status: originOk ? 204 : 403, headers: cors });
  if (req.method !== 'POST') return json({ ok: false, error: 'method_not_allowed' }, 405);
  if (!originOk) return json({ ok: false, error: 'forbidden_origin' }, 403);
  // 종료 스위치: 켜지지 않았으면 내용을 읽지 않고 닫는다.
  if (deps.open !== 'true') return json({ ok: false, error: 'closed' }, 503);
  if (!(req.headers.get('content-type') || '').toLowerCase().startsWith('application/json')) {
    return json({ ok: false, error: 'unsupported_media_type' }, 415);
  }

  let raw: string | null;
  try { raw = await readLimited(req, EXTERNAL_CONSULT_MAX_BYTES); } catch { return json({ ok: false, error: 'invalid_body' }, 400); }
  if (raw === null) return json({ ok: false, error: 'too_large' }, 413);
  let body: unknown;
  try { body = JSON.parse(raw); } catch { return json({ ok: false, error: 'invalid_json' }, 400); }

  const parsed = validateExternalConsult(body);
  if ('fields' in parsed) return json({ ok: false, error: 'invalid', fields: parsed.fields }, 400);
  if (!('entry' in parsed)) return json({ ok: true }, 201); // 숨김 칸 요청

  try {
    const { errorCode } = await deps.submit(parsed.entry);
    if (errorCode) {
      log('external-consult-apply submit failed', errorCode);
      // XCG01: 30일 삭제 예약이 켜져 있지 않아 DB가 접수를 거절했다.
      return json({ ok: false, error: errorCode === 'XCG01' ? 'closed' : 'unavailable' }, 503);
    }
  } catch {
    log('external-consult-apply submit threw');
    return json({ ok: false, error: 'unavailable' }, 503);
  }
  return json({ ok: true }, 201);
}

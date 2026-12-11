// EXAM-RETRO-NO-PAPER-V1 (요청 #43): 시험지가 없는 학생의 돌아보기 — 방법 고르기, 틀린 문제 사진 올리기·지우기.
// 호출 전에 student-data 가 학생 세션을 확인한다. 여기서는 항상 그 학생 자신의 시험 기록만 읽고 쓴다.
import { REVIEW_METHODS, WRONG_PHOTO_MAX, baseSubject, isCounselSubject, type ReviewMethod } from '../_shared/examRetro.ts';
import type { Out } from './examCounsel.ts';

// deno-lint-ignore no-explicit-any
type Db = any;
const ok = (body: Record<string, unknown>): Out => ({ status: 200, body });
const fail = (status: number, error: string): Out => ({ status, body: { error } });
const BUCKET = 'exam-results';
const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'];
const MAX_BYTES = 12 * 1024 * 1024;

/** 과목과 시험만 골라 시작할 때: 같은 시험 결과 행을 찾고, 없으면 새로 만든다 (성적 시트 동기화와 같은 형식 YYYY / S-a|b / midterm|final) */
export async function findOrCreateResult(db: Db, studentId: string, pick: { subject: unknown; exam_year: unknown; semester: unknown; exam_kind: unknown }): Promise<{ id: string } | { error: string; status: number }> {
  const subj = String(pick.subject), year = Number(pick.exam_year), sem = String(pick.semester), kind = String(pick.exam_kind);
  if (!['수학', '영어', '국어', '과학'].includes(subj) || !Number.isInteger(year) || year < 2020 || year > 2100 || !['1', '2'].includes(sem) || !['a', 'b'].includes(kind)) {
    return { error: '과목과 시험을 다시 골라 주세요', status: 400 };
  }
  const period = `${sem}-${kind}`, examType = kind === 'a' ? 'midterm' : 'final';
  const { data: cands } = await db.from('student_exam_results').select('id, subject, exam_period')
    .eq('student_id', studentId).eq('exam_year', year).eq('exam_type', examType).in('exam_period', [period, `${sem}학기`]);
  const list = ((cands || []) as Array<{ id: string; subject: string; exam_period: string }>).filter(c => baseSubject(c.subject) === subj);
  const hit = list.find(c => c.subject === subj && c.exam_period === period) || list.find(c => c.exam_period === period) || list[0];
  if (hit) return { id: hit.id };
  const { data: st } = await db.from('students').select('school, grade').eq('id', studentId).maybeSingle();
  const { data: ins, error } = await db.from('student_exam_results').insert({
    student_id: studentId, school_name: st?.school || '', subject: subj, exam_type: examType,
    exam_year: year, exam_period: period, grade_at_exam: st?.grade || null, source: 'student_upload',
  }).select('id').single();
  if (error || !ins) { console.error('[findOrCreateResult]', error?.message); return { error: '저장하지 못했어요. 다시 시도해 주세요', status: 500 }; }
  return { id: ins.id as string };
}

/** 자기 시험 결과인지, 아직 공개 전인지 확인하고 결과 행과 분석 행을 돌려준다 */
async function ownResult(db: Db, studentId: string, resultId: string) {
  const { data: res } = await db.from('student_exam_results').select('id, student_id, subject, exam_year, exam_period').eq('id', resultId).maybeSingle();
  if (!res || res.student_id !== studentId) return { error: fail(403, 'Forbidden') };
  const { data: an } = await db.from('exam_student_analyses').select('id, status, student_review_method, student_submitted_at').eq('result_id', resultId).maybeSingle();
  if (an?.status === 'published') return { error: fail(400, '이미 공개된 시험이라 고칠 수 없어요.') };
  return { res, an };
}

async function removePhotos(db: Db, resultId: string, studentId: string, onlyId?: string) {
  let q = db.from('exam_wrong_item_photos').select('id, file_path').eq('result_id', resultId).eq('student_id', studentId);
  if (onlyId) q = q.eq('id', onlyId);
  const { data } = await q;
  const rows = (data || []) as Array<{ id: string; file_path: string }>;
  if (!rows.length) return 0;
  const { error } = await db.from('exam_wrong_item_photos').delete().in('id', rows.map(r => r.id));
  if (error) throw error;
  await db.storage.from(BUCKET).remove(rows.map(r => r.file_path));
  return rows.length;
}

/** 학생 화면에 내려줄 틀린 문제 사진 (서명된 주소 포함) */
export async function wrongPhotosFor(db: Db, resultIds: string[]) {
  if (!resultIds.length) return [] as Array<{ id: string; result_id: string; url: string | null; item_number: number | null; reason: string | null; memo: string | null }>;
  const { data } = await db.from('exam_wrong_item_photos').select('id, result_id, file_path, item_number, reason, memo').in('result_id', resultIds).order('created_at');
  return await Promise.all(((data || []) as Array<{ id: string; result_id: string; file_path: string; item_number: number | null; reason: string | null; memo: string | null }>).map(async p => {
    let url: string | null = null;
    try { const { data: s } = await db.storage.from(BUCKET).createSignedUrl(p.file_path, 3600); url = s?.signedUrl || null; } catch { /* 서명 실패는 사진 없음으로 */ }
    return { id: p.id, result_id: p.result_id, url, item_number: p.item_number, reason: p.reason, memo: p.memo };
  }));
}

/** 시험지를 올리면 방법이 '시험지'로 바뀐다. 앞서 적은 총평과 사진은 그대로 둔다. */
export async function switchToPaperOnUpload(db: Db, resultId: string) {
  await db.from('exam_student_analyses').update({ student_review_method: 'paper' }).eq('result_id', resultId).in('student_review_method', ['wrong_photos', 'summary']);
}

export async function handleExamNoPaper(action: string, db: Db, studentId: string, params: Record<string, unknown>): Promise<Out> {
  switch (action) {
    case 'start_exam_review': {
      const method = String(params.method || '') as ReviewMethod;
      if (!REVIEW_METHODS.includes(method)) return fail(400, '돌아보기 방법을 골라 주세요');
      let resultId = typeof params.result_id === 'string' ? params.result_id : '';
      const fromPicker = !resultId;
      if (!resultId) {
        const found = await findOrCreateResult(db, studentId, params as never);
        if ('error' in found) return fail(found.status, found.error);
        resultId = found.id;
      }
      const own = await ownResult(db, studentId, resultId);
      if ('error' in own) return own.error!;
      const { res, an } = own;
      if (method !== 'paper' && !isCounselSubject(res.subject)) return fail(400, '틀린 문제 사진과 총평은 지금 수학 시험에서만 쓸 수 있어요');
      const current = (an?.student_review_method || null) as ReviewMethod | null;
      // 과목과 시험만 골라 들어왔는데 이미 시작했거나 제출한 시험이면 적은 내용을 건드리지 않고 그대로 연다 (방법은 돌아보기 안에서 바꾼다)
      if (fromPicker && an && (current || an.student_submitted_at)) return ok({ success: true, result_id: resultId, method: current || 'paper', existing: true });
      const patch: Record<string, unknown> = { result_id: resultId, student_id: studentId, subject: res.subject, exam_year: res.exam_year, exam_period: res.exam_period, student_review_method: method };
      // 시험지 쪽으로 바꿀 때는 아무것도 지우지 않는다. 다른 방법으로 바꾸면 앞서 넣은 2단계 내용을 지운다(화면에서 먼저 묻는다).
      if (method !== 'paper' && current !== method) {
        if (method !== 'wrong_photos') await removePhotos(db, resultId, studentId);
        if (method !== 'summary') { patch.student_summary = null; patch.student_summary_reasons = []; patch.student_reported_wrong_count = null; }
        const { error: delErr } = await db.from('exam_result_items').delete().eq('result_id', resultId).eq('source', 'student');
        if (delErr) throw delErr;
      }
      const { error } = await db.from('exam_student_analyses').upsert(patch, { onConflict: 'result_id' });
      if (error) throw error;
      return ok({ success: true, result_id: resultId, method });
    }

    case 'upload_wrong_item_photo': {
      const resultId = String(params.result_id || ''), contentType = String(params.content_type || '');
      if (!resultId || !params.content) return fail(400, 'Missing result_id/content');
      if (!PHOTO_TYPES.includes(contentType)) return fail(400, '사진만 올릴 수 있어요');
      const own = await ownResult(db, studentId, resultId);
      if ('error' in own) return own.error!;
      if (!isCounselSubject(own.res.subject)) return fail(400, '틀린 문제 사진은 지금 수학 시험에서만 쓸 수 있어요');
      const { count } = await db.from('exam_wrong_item_photos').select('id', { count: 'exact', head: true }).eq('result_id', resultId);
      if ((count || 0) >= WRONG_PHOTO_MAX) return fail(400, `틀린 문제 사진은 ${WRONG_PHOTO_MAX}장까지예요`);
      let bytes: Uint8Array;
      try {
        const raw = String(params.content); const b64 = raw.includes(',') ? raw.split(',').pop()! : raw;
        const bin = atob(b64); bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      } catch { return fail(400, '사진을 읽지 못했어요. 다시 시도해 주세요'); }
      if (bytes.length > MAX_BYTES) return fail(413, 'FILE_TOO_LARGE');
      const ext = String(params.ext || 'jpg').replace(/[^a-zA-Z0-9]/g, '').slice(0, 8) || 'jpg';
      const path = `manual/${resultId}/wrong/${Date.now()}-${crypto.randomUUID().slice(0, 8)}.${ext}`;
      const { error: upErr } = await db.storage.from(BUCKET).upload(path, bytes, { contentType, upsert: false });
      if (upErr) { console.error('[upload_wrong_item_photo]', upErr.message); return fail(500, '올리지 못했어요. 다시 시도해 주세요'); }
      const { data: ins, error: insErr } = await db.from('exam_wrong_item_photos').insert({ result_id: resultId, student_id: studentId, file_path: path }).select('id').single();
      if (insErr || !ins) { console.error('[upload_wrong_item_photo] insert', insErr?.message); await db.storage.from(BUCKET).remove([path]); return fail(500, '저장하지 못했어요. 다시 시도해 주세요'); }
      return ok({ success: true, id: ins.id });
    }

    case 'delete_wrong_item_photo': {
      const photoId = String(params.photo_id || '');
      if (!photoId) return fail(400, 'Missing photo_id');
      const { data: ph } = await db.from('exam_wrong_item_photos').select('id, result_id, student_id').eq('id', photoId).maybeSingle();
      if (!ph || ph.student_id !== studentId) return fail(404, '없는 사진이에요');
      const own = await ownResult(db, studentId, ph.result_id);
      if ('error' in own) return own.error!;
      await removePhotos(db, ph.result_id, studentId, photoId);
      return ok({ success: true });
    }
  }
  return fail(400, 'Unknown action');
}

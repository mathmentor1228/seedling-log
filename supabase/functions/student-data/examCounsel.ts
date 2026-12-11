// EXAM-RETRO-COUNSEL-V1 (요청 #42): 학생 앱의 상담 신청 · 성적 올리기 액션.
// 호출 전에 student-data 가 학생 세션을 확인한다. 여기서는 항상 그 학생 자신의 기록만 읽고 쓴다.
import {
  COUNSEL_TOPICS, canStudentChangeBooking, cleanGradeRows, cycleKeyOf, defaultGradeSystem, isCounselSubject, isReviewable, isSlotBookable, todayKst,
  type GradeSystem,
} from '../_shared/examRetro.ts';

// deno-lint-ignore no-explicit-any
type Db = any;
export type Out = { status: number; body: Record<string, unknown> };
const ok = (body: Record<string, unknown>): Out => ({ status: 200, body });
const fail = (status: number, error: string): Out => ({ status, body: { error } });

/** 상담 칸이 열려 있는 가장 최근 회차 */
async function currentCycle(db: Db): Promise<{ year: number; period: string } | null> {
  const { data } = await db.from('exam_counsel_slots').select('exam_year, exam_period, slot_date').order('slot_date', { ascending: false }).limit(1);
  const s = (data || [])[0];
  return s ? { year: s.exam_year, period: s.exam_period } : null;
}

/** 그 회차의 대상 과목(수학) 시험 결과와 제출 여부 */
async function cycleReviews(db: Db, studentId: string, cycle: { year: number; period: string }) {
  const { data: results } = await db.from('student_exam_results').select('id, subject, exam_year, exam_period, exam_type, actual_score, source').eq('student_id', studentId).eq('exam_year', cycle.year);
  const inCycle = ((results || []) as Array<{ id: string; subject: string; exam_year: number; exam_period: string; exam_type: string; actual_score: number | null; source: string | null }>)
    .filter(r => isCounselSubject(r.subject) && cycleKeyOf(r)?.period === cycle.period);
  // 돌아보기 목록과 같은 기준: 점수가 있거나 학생이 시험지를 올린 시험만 돌아볼 수 있다
  const { data: papers } = inCycle.length ? await db.from('student_exam_result_pdfs').select('result_id').in('result_id', inCycle.map(r => r.id)).eq('source', 'student') : { data: [] };
  const own = new Set(((papers || []) as Array<{ result_id: string }>).map(p => p.result_id));
  // EXAM-RETRO-NO-PAPER-V1: 시험지 없이 방법(틀린 문제 사진·총평)을 골라 시작한 시험도 돌아볼 수 있다
  const { data: started } = inCycle.length ? await db.from('exam_student_analyses').select('result_id, student_review_method').in('result_id', inCycle.map(r => r.id)).not('student_review_method', 'is', null) : { data: [] };
  const methodBy = new Map(((started || []) as Array<{ result_id: string; student_review_method: string }>).map(a => [a.result_id, a.student_review_method]));
  const rows = inCycle.filter(r => isReviewable({ actual_score: r.actual_score, source: r.source, hasOwnPaper: own.has(r.id), method: methodBy.get(r.id) }));
  const needsPaper = inCycle.length > 0 && rows.length === 0;
  if (!rows.length) return { rows, submitted: false, pending: 0, redo: false, needsPaper };
  const { data: ans } = await db.from('exam_student_analyses').select('result_id, student_submitted_at, retro_redo_requested_at, status, student_retro').in('result_id', rows.map(r => r.id));
  const by = new Map(((ans || []) as Array<{ result_id: string; student_submitted_at: string | null; retro_redo_requested_at: string | null; status: string; student_retro: unknown }>).map(a => [a.result_id, a]));
  // 제출 = 회고(1단계)까지 적어서 낸 것. 회고 없이 낸 옛 제출은 상담 신청을 열지 않는다.
  const done = (id: string) => !!by.get(id)?.student_submitted_at && !!by.get(id)?.student_retro;
  const submitted = rows.some(r => done(r.id));
  const pending = rows.filter(r => !done(r.id) && by.get(r.id)?.status !== 'published').length;
  const redo = rows.some(r => !!by.get(r.id)?.retro_redo_requested_at && !by.get(r.id)?.student_submitted_at);
  return { rows, submitted, pending, redo, needsPaper };
}

async function activeBooking(db: Db, studentId: string, cycle: { year: number; period: string }) {
  const { data } = await db.from('exam_counsel_bookings')
    .select('id, slot_id, topics, topic_note, exam_counsel_slots!inner(id, slot_date, start_time, end_time, exam_year, exam_period)')
    .eq('student_id', studentId).is('cancelled_at', null)
    .eq('exam_counsel_slots.exam_year', cycle.year).eq('exam_counsel_slots.exam_period', cycle.period);
  const b = (data || [])[0];
  if (!b) return null;
  const s = b.exam_counsel_slots;
  return { id: b.id as string, slot_id: b.slot_id as string, topics: (b.topics || []) as string[], topic_note: (b.topic_note || null) as string | null, date: s.slot_date as string, start: String(s.start_time).slice(0, 5), end: String(s.end_time).slice(0, 5) };
}

/** 홈 카드와 돌아보기 화면이 같이 쓰는 상담 상태 */
export async function counselState(db: Db, studentId: string) {
  const cycle = await currentCycle(db);
  if (!cycle) return { cycle: null, eligible: false, needs_paper: false, submitted: false, pending: 0, redo: false, booking: null, no_time: null, slots_open: false };
  const today = todayKst();
  const [rev, booking, nt, openSlots] = await Promise.all([
    cycleReviews(db, studentId, cycle), activeBooking(db, studentId, cycle),
    db.from('exam_counsel_no_time').select('note').eq('student_id', studentId).eq('exam_year', cycle.year).eq('exam_period', cycle.period).maybeSingle(),
    db.from('exam_counsel_slots').select('id', { count: 'exact', head: true }).eq('exam_year', cycle.year).eq('exam_period', cycle.period).eq('is_open', true).gte('slot_date', today),
  ]);
  return {
    cycle, eligible: rev.rows.length > 0, needs_paper: rev.needsPaper, submitted: rev.submitted, pending: rev.pending, redo: rev.redo,
    booking: booking ? { ...booking, can_change: canStudentChangeBooking(booking.date, today) } : null,
    no_time: (nt.data?.note as string | undefined) ?? null, slots_open: (openSlots.count || 0) > 0,
  };
}

const cleanTopics = (raw: unknown) => (Array.isArray(raw) ? COUNSEL_TOPICS.filter(t => raw.includes(t)) : []);
const cleanNote = (raw: unknown, max: number) => (typeof raw === 'string' && raw.trim() ? raw.trim().slice(0, max) : null);

export async function handleExamCounsel(action: string, db: Db, studentId: string, params: Record<string, unknown>): Promise<Out> {
  switch (action) {
    case 'exam_counsel_slots': {
      const state = await counselState(db, studentId);
      if (!state.cycle) return ok({ ...state, slots: [] });
      // 회고를 제출하기 전에는 시간표를 내려주지 않는다
      if (!state.submitted) return ok({ ...state, slots: [] });
      const { data: slots } = await db.from('exam_counsel_slots').select('id, slot_date, start_time, end_time, is_open')
        .eq('exam_year', state.cycle.year).eq('exam_period', state.cycle.period).order('slot_date').order('start_time');
      const list = (slots || []) as Array<{ id: string; slot_date: string; start_time: string; end_time: string; is_open: boolean }>;
      const { data: taken } = list.length ? await db.from('exam_counsel_bookings').select('slot_id').in('slot_id', list.map(s => s.id)).is('cancelled_at', null) : { data: [] };
      const takenSet = new Set(((taken || []) as Array<{ slot_id: string }>).map(t => t.slot_id));
      // 다른 학생 이름은 내보내지 않는다. 칸 상태 셋 중 하나만.
      const out = list.filter(s => s.is_open || s.id === state.booking?.slot_id).map(s => ({
        id: s.id, date: s.slot_date, start: String(s.start_time).slice(0, 5), end: String(s.end_time).slice(0, 5),
        state: s.id === state.booking?.slot_id ? 'mine' : takenSet.has(s.id) || !isSlotBookable(s.slot_date, String(s.start_time)) ? 'full' : 'open',
      }));
      return ok({ ...state, slots: out });
    }

    case 'book_exam_counsel': {
      const slotId = String(params.slot_id || '');
      if (!slotId) return fail(400, '시간을 골라 주세요');
      const { data: slot } = await db.from('exam_counsel_slots').select('id, exam_year, exam_period, slot_date, start_time, is_open').eq('id', slotId).maybeSingle();
      if (!slot) return fail(404, '없는 시간이에요. 다시 골라 주세요');
      const cycle = { year: slot.exam_year as number, period: slot.exam_period as string };
      const rev = await cycleReviews(db, studentId, cycle);
      if (!rev.submitted) return fail(400, '회고를 제출하면 상담 시간을 고를 수 있어요');
      const topics = cleanTopics(params.topics), topicNote = cleanNote(params.topic_note, 200);
      const today = todayKst();
      const cur = await activeBooking(db, studentId, cycle);
      if (cur && cur.slot_id === slotId) {
        const { error } = await db.from('exam_counsel_bookings').update({ topics, topic_note: topicNote }).eq('id', cur.id);
        if (error) throw error;
        return ok({ success: true, changed: false });
      }
      if (cur && !canStudentChangeBooking(cur.date, today)) return fail(400, '상담 전날까지만 시간을 바꿀 수 있어요. 선생님께 말해 주세요');
      if (!slot.is_open || !isSlotBookable(slot.slot_date, String(slot.start_time))) return fail(409, '방금 마감됐어요. 다른 시간을 골라 주세요.');
      const { data: ins, error: insErr } = await db.from('exam_counsel_bookings')
        .insert({ slot_id: slotId, student_id: studentId, subject: rev.rows[0]?.subject ?? null, topics: topics.length ? topics : cur?.topics ?? [], topic_note: topicNote ?? cur?.topic_note ?? null })
        .select('id').single();
      // 한 칸에 한 명: 동시에 누르면 유일 인덱스가 뒤에 온 신청을 막는다
      if (insErr) { if ((insErr as { code?: string }).code === '23505') return fail(409, '방금 마감됐어요. 다른 시간을 골라 주세요.'); throw insErr; }
      // 한 학생은 한 회차에 한 번만: 새 칸이 잡힌 뒤에 이전 신청을 정리한다
      const { data: mine } = await db.from('exam_counsel_bookings').select('id, exam_counsel_slots!inner(exam_year, exam_period)')
        .eq('student_id', studentId).is('cancelled_at', null).neq('id', ins.id)
        .eq('exam_counsel_slots.exam_year', cycle.year).eq('exam_counsel_slots.exam_period', cycle.period);
      const old = ((mine || []) as Array<{ id: string }>).map(m => m.id);
      if (old.length) await db.from('exam_counsel_bookings').update({ cancelled_at: new Date().toISOString() }).in('id', old);
      await db.from('exam_counsel_no_time').delete().eq('student_id', studentId).eq('exam_year', cycle.year).eq('exam_period', cycle.period);
      return ok({ success: true, changed: !!cur });
    }

    case 'cancel_exam_counsel': {
      const cycle = await currentCycle(db);
      const cur = cycle ? await activeBooking(db, studentId, cycle) : null;
      if (!cur) return fail(404, '신청한 상담이 없어요');
      if (!canStudentChangeBooking(cur.date, todayKst())) return fail(400, '상담 전날까지만 취소할 수 있어요. 선생님께 말해 주세요');
      const { error } = await db.from('exam_counsel_bookings').update({ cancelled_at: new Date().toISOString() }).eq('id', cur.id).eq('student_id', studentId);
      if (error) throw error;
      return ok({ success: true });
    }

    case 'exam_counsel_no_time': {
      const cycle = await currentCycle(db);
      if (!cycle) return fail(400, '열려 있는 상담 시간표가 없어요');
      const rev = await cycleReviews(db, studentId, cycle);
      if (!rev.submitted) return fail(400, '회고를 제출하면 상담 시간을 고를 수 있어요');
      const note = cleanNote(params.note, 200);
      if (!note || note.length < 2) return fail(400, '가능한 요일과 시간을 한 줄로 적어 주세요');
      const { error } = await db.from('exam_counsel_no_time')
        .upsert({ student_id: studentId, exam_year: cycle.year, exam_period: cycle.period, note, updated_at: new Date().toISOString() }, { onConflict: 'student_id,exam_year,exam_period' });
      if (error) throw error;
      return ok({ success: true });
    }

    // 성적 올리기: 학생은 자기가 넣은 등급만 보고 고친다. 입시 상담 메모와 성적표 파일은 내려주지 않는다.
    case 'school_grades': {
      const [{ data: st }, { data: grades }, { data: prof }, { count: uploads }] = await Promise.all([
        db.from('students').select('school_level, grade_year').eq('id', studentId).maybeSingle(),
        db.from('student_school_grades').select('school_year, semester, subject, credits, grade, grade_system, source').eq('student_id', studentId).order('school_year').order('semester').order('created_at'),
        db.from('student_admission_profiles').select('desired_track').eq('student_id', studentId).maybeSingle(),
        db.from('student_grade_uploads').select('id', { count: 'exact', head: true }).eq('student_id', studentId),
      ]);
      const rows = (grades || []) as Array<{ grade_system: GradeSystem }>;
      return ok({
        grades: rows, desired_track: prof?.desired_track ?? null, upload_count: uploads || 0,
        grade_system: rows[0]?.grade_system ?? defaultGradeSystem(st?.school_level, st?.grade_year, Number(todayKst().slice(0, 4))),
        school_level: st?.school_level ?? null, grade_year: st?.grade_year ?? null,
      });
    }

    case 'save_school_grades': {
      const system = String(params.grade_system || '') as GradeSystem;
      if (!['9', '5', 'achv'].includes(system)) return fail(400, '등급 체계를 골라 주세요');
      const rows = cleanGradeRows(system, params.rows);
      const source = params.source === 'photo' ? 'photo' : 'manual';
      const track = cleanNote(params.desired_track, 100);
      if (Array.isArray(params.rows) && params.rows.length > 0 && rows.length === 0) return fail(400, '과목과 등급을 다시 확인해 주세요');
      const now = new Date().toISOString();
      const { error: delErr } = await db.from('student_school_grades').delete().eq('student_id', studentId);
      if (delErr) throw delErr;
      if (rows.length) {
        const { error } = await db.from('student_school_grades').insert(rows.map(r => ({ ...r, student_id: studentId, grade_system: system, source, confirmed_at: now })));
        if (error) throw error;
      }
      const { error: pErr } = await db.from('student_admission_profiles').upsert({ student_id: studentId, desired_track: track, updated_at: now }, { onConflict: 'student_id' });
      if (pErr) throw pErr;
      return ok({ success: true, count: rows.length });
    }
  }
  return fail(400, 'Unknown action');
}

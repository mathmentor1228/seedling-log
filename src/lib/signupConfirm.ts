// CLASS-SIGNUP-V2: 선착순 시간대 확정 → 신청 학생의 그 날짜 수업일지(임시저장) 생성. 두 화면이 같은 규칙을 쓴다.
import { supabase } from '@/integrations/supabase/client';
import { safeUpsertLessonRecord } from '@/lib/lessonRecordUpsert';

const db = supabase as any;
const hhmm = (t?: string | null) => (t ? t.slice(0, 5) : '');

export interface ConfirmEvent { title: string; subject: string | null; teacher_id: string | null }
export interface ConfirmSlot { id: string; slot_date: string; start_time: string; note: string | null }
export interface ConfirmEntry { id: string; student_name: string; memo: string | null; confirmed_at: string | null }

export type ConfirmResult =
  | { ok: true; count: number }
  | { ok: false; reason: 'none' | 'unmatched' | 'no_teacher'; names?: string[] };

export async function confirmSignupSlot(
  ev: ConfirmEvent, slot: ConfirmSlot, entries: ConfirmEntry[],
  matches: Record<string, string>, fallbackTeacherId: string | null,
): Promise<ConfirmResult> {
  const targets = entries.filter(en => !en.confirmed_at);
  if (targets.length === 0) return { ok: false, reason: 'none' };
  const unmatched = targets.filter(en => !matches[en.id]);
  if (unmatched.length > 0) return { ok: false, reason: 'unmatched', names: unmatched.map(u => u.student_name) };
  const tId = ev.teacher_id || fallbackTeacherId;
  if (!tId) return { ok: false, reason: 'no_teacher' };

  let count = 0;
  for (const en of targets) {
    const studentId = matches[en.id];
    const res = await safeUpsertLessonRecord({
      student_id: studentId,
      teacher_id: tId,
      subject: (ev.subject || '수학') as any,
      lesson_date: slot.slot_date,
      lesson_range: ev.title,
      homework_status: 'none_assigned',
      lesson_types: ['선착순수강신청'],
      submitted: false,
      // SIGNUP-ATT-V1: 대시보드 출결 슬롯에서 시간을 파싱할 수 있도록 표준 표기 포함
      notes: [`[선착순 수강신청] ${ev.title} [신청 시간: ${hhmm(slot.start_time)}]`, slot.note, en.memo].filter(Boolean).join(' · '),
    } as any);
    if (res.error) { console.error(res.error); continue; }
    await db.from('signup_entries').update({
      student_id: studentId, confirmed_at: new Date().toISOString(), lesson_record_id: res.id || null,
    }).eq('id', en.id);
    count++;
  }
  await db.from('signup_slots').update({ confirmed_at: new Date().toISOString() }).eq('id', slot.id);
  return { ok: true, count };
}

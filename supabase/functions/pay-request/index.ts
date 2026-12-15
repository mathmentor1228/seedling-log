// TUITION-DDAY-NOTICE-V1 (#41): 알림톡 '링크 결제 요청' 버튼이 여는 공개 페이지용 (로그인 없음).
// 임의 코드로만 찾고, 학생 이름·청구월·남은 금액만 돌려준다. 결제 링크 발송은 직원이 한다.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { z } from 'npm:zod@3.23.8';
import { remainingAmount } from '../_shared/tuitionDday.ts';

const BodySchema = z.object({ action: z.enum(['get', 'create']), token: z.string().uuid() }).strict();
function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ ok: false, error: 'method_not_allowed' }, 405);
  try {
    const parsed = BodySchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return json({ ok: false, error: 'invalid' }, 400);
    const { action, token } = parsed.data;
    const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });

    const { data: reminder, error } = await admin.from('tuition_reminders')
      .select('id, student_id, billing_month, students(name)')
      .eq('request_token', token).eq('kind', 'dday').eq('status', 'sent').maybeSingle();
    if (error) return json({ ok: false, error: 'unavailable' }, 500);
    if (!reminder) return json({ ok: false, error: 'invalid' }, 404);

    const [bills, payments, existing] = await Promise.all([
      admin.from('billing_schedules').select('student_id, billing_month, due_date, status, final_amount')
        .eq('student_id', reminder.student_id).eq('billing_month', reminder.billing_month),
      admin.from('payment_records').select('student_id, amount, billing_month, canceled_at, billing_schedules(billing_month)')
        .eq('student_id', reminder.student_id).is('canceled_at', null).limit(1000),
      admin.from('tuition_link_requests').select('id').eq('reminder_id', reminder.id).maybeSingle(),
    ]);
    if (bills.error || payments.error || existing.error) return json({ ok: false, error: 'unavailable' }, 500);
    // deno-lint-ignore no-explicit-any
    const amount = Math.max(0, remainingAmount(bills.data as any, payments.data as any, reminder.student_id, reminder.billing_month));
    // deno-lint-ignore no-explicit-any
    const info = { student_name: (reminder as any).students?.name ?? '', billing_month: reminder.billing_month, amount };

    if (action === 'get') return json({ ok: true, ...info, requested: !!existing.data });
    if (existing.data) return json({ ok: true, ...info, requested: true, already: true });
    if (amount <= 0) return json({ ok: true, ...info, requested: false, paid: true });
    const ins = await admin.from('tuition_link_requests').insert({
      reminder_id: reminder.id, student_id: reminder.student_id, billing_month: reminder.billing_month, amount,
    });
    if (ins.error && ins.error.code !== '23505') return json({ ok: false, error: 'unavailable' }, 500);
    return json({ ok: true, ...info, requested: true, already: !!ins.error });
  } catch {
    return json({ ok: false, error: 'unavailable' }, 500);
  }
});

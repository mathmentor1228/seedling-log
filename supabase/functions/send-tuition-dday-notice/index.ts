// TUITION-DDAY-NOTICE-V1 (#41): 납부일 하루 전 수강료 안내 알림톡.
// 예약 실행(매일 10:00 KST)은 자동 발송 스위치가 켜져 있을 때만 보낸다. 원장은 미리보기·양식 관리·수동 실행을 할 수 있다.
// 로그에는 이름·전화번호를 남기지 않는다.
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2';
import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { z } from 'npm:zod@3.23.8';
import { authenticateCronRequest } from '../_shared/cron-auth.ts';
import {
  addDays, ddayVariables, pickDdayTargets, seoulDate, DDAY_BILL_STATUSES, TUITION_DDAY_TEMPLATE_NAME,
  type DdayTarget,
} from '../_shared/tuitionDday.ts';

const SITE = 'https://seedling-log.lovable.app';
const BodySchema = z.object({
  source: z.string().max(20).optional(),
  action: z.enum(['run', 'preview', 'template_status', 'template_categories', 'register_template']).optional(),
  category_code: z.string().max(20).optional(),
}).strict();

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
}
async function solapiAuth(apiKey: string, apiSecret: string) {
  const date = new Date().toISOString();
  const salt = crypto.randomUUID().replace(/-/g, '');
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', enc.encode(apiSecret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(date + salt));
  const signature = [...new Uint8Array(sig)].map(b => b.toString(16).padStart(2, '0')).join('');
  return `HMAC-SHA256 apiKey=${apiKey}, date=${date}, salt=${salt}, signature=${signature}`;
}
async function pages<T>(query: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>): Promise<T[]> {
  const rows: T[] = [];
  for (let start = 0; ;) {
    const { data, error } = await query(start, start + 499);
    if (error) throw new Error(error.message);
    rows.push(...(data ?? []));
    if (!data?.length) return rows;
    start += data.length;
  }
}

async function collectTargets(admin: SupabaseClient, tomorrow: string): Promise<DdayTarget[]> {
  const due = await pages<any>((a, b) => admin.from('billing_schedules')
    .select('id, student_id, billing_month, due_date, status, final_amount')
    .eq('due_date', tomorrow).in('status', DDAY_BILL_STATUSES).order('id').range(a, b));
  if (!due.length) return [];
  const ids = [...new Set(due.map(b => b.student_id))];
  const months = [...new Set(due.map(b => b.billing_month))];
  const [bills, payments, students, reminders, exclusions] = await Promise.all([
    pages<any>((a, b) => admin.from('billing_schedules').select('id, student_id, billing_month, due_date, status, final_amount')
      .in('student_id', ids).in('billing_month', months).order('id').range(a, b)),
    pages<any>((a, b) => admin.from('payment_records').select('id, student_id, amount, billing_month, canceled_at, billing_schedules(billing_month)')
      .in('student_id', ids).is('canceled_at', null).order('id').range(a, b)),
    pages<any>((a, b) => admin.from('students').select('id, name, parent_phone, enrollment_status').in('id', ids).order('id').range(a, b)),
    pages<any>((a, b) => admin.from('tuition_reminders').select('id, student_id, billing_month, status')
      .eq('kind', 'dday').in('student_id', ids).in('billing_month', months).order('id').range(a, b)),
    pages<any>((a, b) => admin.from('tuition_dday_exclusions').select('student_id')
      .in('student_id', ids).order('student_id').range(a, b)),
  ]);
  return pickDdayTargets({ tomorrow, bills, payments, students, reminders, excludedStudentIds: exclusions.map(e => e.student_id) });
}

async function findTemplate(apiKey: string, apiSecret: string, pfId: string): Promise<string | null> {
  const fixed = Deno.env.get('SOLAPI_TEMPLATE_TUITION_DDAY');
  if (fixed) return fixed;
  try {
    const r = await fetch('https://api.solapi.com/kakao/v2/templates?limit=100', { headers: { Authorization: await solapiAuth(apiKey, apiSecret) } });
    if (!r.ok) return null;
    const d = await r.json();
    const hit = (d?.templateList ?? []).find((t: { name?: string; status?: string; channelId?: string }) =>
      t.name === TUITION_DDAY_TEMPLATE_NAME && t.status === 'APPROVED' && (!t.channelId || t.channelId === pfId));
    return hit?.templateId ?? null;
  } catch { return null; }
}

/** 한 학생·청구월에 한 줄만 두고, 보내기 전에 '보내는 중'으로 먼저 잡아 중복 발송을 막는다. */
async function claim(admin: SupabaseClient, t: DdayTarget, status: 'sending' | 'skipped', error: string | null) {
  const token = crypto.randomUUID();
  const ins = await admin.from('tuition_reminders').insert({
    student_id: t.student_id, billing_month: t.billing_month, stage: 0, kind: 'dday', channel: '알림톡',
    status, error, request_token: token, due_date: t.due_date,
  }).select('id, request_token').single();
  if (!ins.error) return ins.data;
  if (ins.error.code !== '23505') throw new Error(`claim_failed:${ins.error.code}`);
  const upd = await admin.from('tuition_reminders').update({ status, error, due_date: t.due_date, sent_at: new Date().toISOString() })
    .eq('student_id', t.student_id).eq('billing_month', t.billing_month).eq('stage', 0).eq('kind', 'dday')
    .in('status', ['failed', 'skipped']).select('id, request_token').maybeSingle();
  if (upd.error) throw new Error(`claim_failed:${upd.error.code}`);
  return upd.data; // null: 이미 보냈거나 다른 실행이 보내는 중
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);
  try {
    const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
    const parsed = BodySchema.safeParse(await req.json().catch(() => ({})));
    if (!parsed.success) return json({ error: 'invalid_request', detail: parsed.error.flatten().fieldErrors }, 400);
    const body = parsed.data;

    let caller: 'cron' | 'admin' | null = null;
    if (authenticateCronRequest(req) === null) caller = 'cron';
    else {
      const bearer = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
      const { data: { user } } = bearer ? await admin.auth.getUser(bearer) : { data: { user: null } };
      if (user) {
        const { data: roles } = await admin.from('user_roles').select('role').eq('user_id', user.id);
        if ((roles ?? []).some((r: { role: string }) => r.role === 'admin')) caller = 'admin';
      }
    }
    if (!caller) return json({ error: 'unauthorized' }, 401);
    const action = caller === 'cron' ? 'run' : (body.action ?? 'preview');

    const apiKey = Deno.env.get('SOLAPI_API_KEY');
    const apiSecret = Deno.env.get('SOLAPI_API_SECRET');
    const pfId = Deno.env.get('SOLAPI_PFID');
    const sender = Deno.env.get('SOLAPI_SENDER');
    if (!apiKey || !apiSecret || !pfId || !sender) return json({ error: 'solapi_not_configured' }, 500);

    // 원장 전용 양식 관리
    if (action === 'template_status' || action === 'template_categories' || action === 'register_template') {
      const base = 'https://api.solapi.com/kakao/v2/templates';
      if (action === 'template_categories') {
        const r = await fetch(`${base}/categories`, { headers: { Authorization: await solapiAuth(apiKey, apiSecret) } });
        return json({ status: r.status, data: await r.json().catch(() => null) });
      }
      if (action === 'template_status') {
        const r = await fetch(`${base}?limit=100`, { headers: { Authorization: await solapiAuth(apiKey, apiSecret) } });
        const d = await r.json().catch(() => null);
        const list = (d?.templateList ?? []).filter((t: { name?: string }) => t.name === TUITION_DDAY_TEMPLATE_NAME)
          .map((t: { name: string; templateId: string; status: string; dateUpdated?: string }) => ({ name: t.name, templateId: t.templateId, status: t.status, dateUpdated: t.dateUpdated }));
        return json({ status: r.status, templates: list });
      }
      const content = [
        '[더멘토학원] 수강료 납부 안내', '',
        '안녕하세요, #{학생명} 학부모님.',
        '#{청구월}월 수강료 납부일이 내일(#{납부일})입니다.', '',
        '수강료: #{금액}원', '',
        '이미 납부하셨다면 이 안내는 넘기셔도 됩니다.', '',
        '귀한 아이 믿고 맡겨주셔서 감사합니다.',
      ].join('\n');
      const link = (name: string, url: string) => ({ buttonType: 'WL', buttonName: name, linkMo: url, linkPc: url });
      const createRes = await fetch(base, {
        method: 'POST',
        headers: { Authorization: await solapiAuth(apiKey, apiSecret), 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: TUITION_DDAY_TEMPLATE_NAME, content, categoryCode: body.category_code ?? '', channelId: pfId,
          messageType: 'BA', emphasizeType: 'NONE',
          buttons: [
            link('현금 입금 안내', `${SITE}/pay-info?d=#{결제정보}`),
            link('링크 결제 요청', `${SITE}/pay-request?t=#{요청코드}`),
          ],
        }),
      });
      const created = await createRes.json().catch(() => null);
      if (!createRes.ok || !created?.templateId) return json({ step: 'create', status: createRes.status, data: created }, 502);
      const inspRes = await fetch(`${base}/${created.templateId}/inspection`, { method: 'PUT', headers: { Authorization: await solapiAuth(apiKey, apiSecret) } });
      return json({ templateId: created.templateId, inspection_status: inspRes.status, inspection: await inspRes.json().catch(() => null) });
    }

    const { data: profile, error: profileError } = await admin.from('academy_profile').select('tuition_dday_notice_enabled').eq('id', 1).maybeSingle();
    if (profileError) return json({ error: 'settings_load_failed' }, 500);
    const enabled = profile?.tuition_dday_notice_enabled === true;
    const tomorrow = addDays(seoulDate(), 1);

    if (action === 'preview') {
      const [targets, templateId] = await Promise.all([collectTargets(admin, tomorrow), findTemplate(apiKey, apiSecret, pfId)]);
      return json({
        ok: true, enabled, template_ready: !!templateId, tomorrow,
        targets: targets.map(t => ({ student_name: t.student_name, billing_month: t.billing_month, amount: t.remaining, skip: t.skip ?? null })),
      });
    }

    // action === 'run'
    if (!enabled) return json({ ok: true, skipped: 'disabled', sent: 0 });
    const templateId = await findTemplate(apiKey, apiSecret, pfId);
    if (!templateId) { console.error('tuition_dday template_not_ready'); return json({ ok: false, error: 'template_not_ready', sent: 0 }); }

    const targets = await collectTargets(admin, tomorrow);
    let sent = 0, failed = 0, skipped = 0;
    for (const t of targets) {
      try {
        if (t.skip) { await claim(admin, t, 'skipped', t.skip); skipped++; continue; }
        const row = await claim(admin, t, 'sending', null);
        if (!row) continue;
        let ok = false, result: string | null = null, error: string | null = null;
        try {
          const res = await fetch('https://api.solapi.com/messages/v4/send-many/detail', {
            method: 'POST',
            headers: { Authorization: await solapiAuth(apiKey, apiSecret), 'Content-Type': 'application/json' },
            body: JSON.stringify({ messages: [{ to: t.phone, from: sender, kakaoOptions: { pfId, templateId, disableSms: true, variables: ddayVariables(t, row.request_token) } }] }),
          });
          const data = await res.json().catch(() => null);
          const fail = (data?.failedMessageList ?? [])[0];
          if (!res.ok) error = `HTTP ${res.status} ${data?.errorCode ?? ''} ${data?.errorMessage ?? ''}`.trim();
          else if (fail) error = `${fail.statusCode ?? ''} ${fail.statusMessage ?? ''}`.trim() || 'send_failed';
          else { ok = true; result = data?.groupInfo?.groupId ?? data?.groupInfo?._id ?? 'accepted'; }
        } catch (e) { error = `network: ${String(e).slice(0, 120)}`; }
        await admin.from('tuition_reminders').update({
          status: ok ? 'sent' : 'failed', result, error: error ? error.slice(0, 300) : null, sent_at: new Date().toISOString(),
        }).eq('id', row.id);
        if (ok) sent++; else { failed++; console.error('tuition_dday send_failed', error?.slice(0, 120)); }
      } catch (e) { failed++; console.error('tuition_dday target_error', String(e).slice(0, 120)); }
    }
    return json({ ok: true, tomorrow, sent, failed, skipped });
  } catch (e) {
    console.error('tuition_dday internal', String(e).slice(0, 200));
    return json({ error: 'internal' }, 500);
  }
});

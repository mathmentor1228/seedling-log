// EXTERNAL-CONSULT-2027: 외부 학부모 상담 신청 수신 전용 (POST·OPTIONS만, 읽기·목록·수정·알림 없음).
// MENTOR_EXTERNAL_CONSULT_OPEN이 'true'가 아니면 아무것도 받지 않는다.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { handleExternalConsult } from './handler.ts';

Deno.serve((req) => handleExternalConsult(req, {
  open: Deno.env.get('MENTOR_EXTERNAL_CONSULT_OPEN'),
  submit: async (entry) => {
    const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
      auth: { persistSession: false },
    });
    const { error } = await supabase.rpc('submit_external_consult_2027', { entry });
    // 오류 메시지에는 입력값이 섞일 수 있어 코드만 넘긴다.
    return { errorCode: error ? (error.code || 'unknown') : null };
  },
  log: (event, code) => console.error(event, code ?? ''),
}));

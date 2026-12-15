// TUITION-DDAY-NOTICE-V1 (#41): 알림톡 '링크 결제 요청' 버튼이 여는 공개 페이지. /pay-request?t=<요청코드>
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useMutation, useQuery } from '@tanstack/react-query';
import { CheckCircle2, CreditCard, Loader2 } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';

interface PayRequestInfo { ok: boolean; student_name: string; billing_month: string; amount: number; requested: boolean; already?: boolean; paid?: boolean }

async function call(action: 'get' | 'create', token: string): Promise<PayRequestInfo> {
  const { data, error } = await supabase.functions.invoke('pay-request', { body: { action, token } });
  if (error || !data?.ok) throw new Error('invalid');
  return data as PayRequestInfo;
}

export default function PayRequest() {
  const [params] = useSearchParams();
  const token = params.get('t') || '';
  const valid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(token);
  const [done, setDone] = useState<PayRequestInfo | null>(null);
  const info = useQuery({ queryKey: ['pay-request', token], queryFn: () => call('get', token), enabled: valid, retry: false });
  const request = useMutation({ mutationFn: () => call('create', token), onSuccess: setDone });

  const data = done ?? info.data;
  const month = data ? `${Number(data.billing_month.slice(5, 7))}월` : '';
  const message = done
    ? done.paid ? '이미 납부가 확인되었습니다. 감사합니다.' : done.already ? '이미 접수되었습니다.' : '요청이 접수되었습니다. 결제 링크를 문자로 보내 드리겠습니다.'
    : data?.requested ? '이미 접수되었습니다.' : data && data.amount <= 0 ? '이미 납부가 확인되었습니다. 감사합니다.' : '';

  return (
    <div className="min-h-screen bg-muted/30 flex items-start justify-center p-4 pt-10">
      <div className="w-full max-w-sm space-y-4">
        <div className="text-center space-y-1">
          <div className="mx-auto w-10 h-10 rounded-full bg-yellow-400/20 flex items-center justify-center">
            <CreditCard className="w-5 h-5 text-yellow-600" />
          </div>
          <h1 className="text-lg font-bold text-foreground">수강료 링크 결제 요청</h1>
        </div>
        {!valid || info.isError ? (
          <p role="alert" className="bg-background rounded-xl border p-6 text-center text-sm text-foreground">유효하지 않은 링크입니다.</p>
        ) : !data ? (
          <div className="flex justify-center py-10"><Loader2 className="w-5 h-5 animate-spin text-muted-foreground" /></div>
        ) : (
          <>
            <dl className="bg-background rounded-xl border shadow-sm divide-y text-sm">
              <div className="flex justify-between p-4"><dt className="text-muted-foreground">학생</dt><dd className="font-semibold text-foreground">{data.student_name}</dd></div>
              <div className="flex justify-between p-4"><dt className="text-muted-foreground">청구월</dt><dd className="font-semibold text-foreground">{month}분</dd></div>
              <div className="flex justify-between p-4"><dt className="text-muted-foreground">금액</dt><dd className="font-semibold text-foreground">{data.amount.toLocaleString()}원</dd></div>
            </dl>
            {message ? (
              <p role="status" className="flex items-center justify-center gap-2 rounded-xl bg-green-100 p-4 text-sm font-medium text-green-800">
                <CheckCircle2 className="w-4 h-4 shrink-0" />{message}
              </p>
            ) : (
              <button
                type="button"
                disabled={request.isPending}
                onClick={() => request.mutate()}
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-yellow-400 px-4 py-3 text-sm font-semibold text-yellow-950 hover:bg-yellow-500 disabled:opacity-60"
              >
                {request.isPending && <Loader2 className="w-4 h-4 animate-spin" />}결제 링크 요청하기
              </button>
            )}
            {request.isError && <p role="alert" className="text-center text-sm text-red-600">요청을 접수하지 못했습니다. 잠시 후 다시 눌러 주세요.</p>}
            <p className="text-xs text-muted-foreground text-center leading-relaxed">요청하시면 학원에서 카드 결제 링크를 문자로 보내 드립니다.</p>
          </>
        )}
      </div>
    </div>
  );
}

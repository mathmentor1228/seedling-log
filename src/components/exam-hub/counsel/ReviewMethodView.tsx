// EXAM-RETRO-NO-PAPER-V1 (요청 #43 C): 아이가 고른 돌아보기 방법과 그 방법으로 낸 것 — 틀린 문제 사진(번호·이유) 또는 총평.
//   상담 준비 한 장과 학생 분석 패널이 같이 쓴다. 학부모 화면에는 내보내지 않는다.
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Badge } from '@/components/ui/badge';
import { X } from 'lucide-react';
import { REVIEW_METHOD_LABEL, reviewMethodOf, type ReviewMethod } from '@/lib/examRetro';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any;
export type ReviewMethodFields = {
  student_review_method?: string | null; student_summary?: string | null; student_summary_reasons?: string[] | null;
  student_reported_wrong_count?: number | null; student_self_score?: number | null;
};
type Photo = { id: string; file_path: string; item_number: number | null; reason: string | null; memo: string | null; url: string | null };

const CHIP: Record<ReviewMethod, string> = { paper: 'border-emerald-500 text-emerald-600', wrong_photos: 'border-sky-500 text-sky-600', summary: 'border-amber-500 text-amber-600' };
export function ReviewMethodChip({ method }: { method: string | null | undefined }) {
  if (!method) return null;
  const m = reviewMethodOf(method);
  return <Badge variant="outline" className={CHIP[m]}>{REVIEW_METHOD_LABEL[m]}</Badge>;
}

export function ReviewMethodView({ resultId, analysis, tagLabel, hasActualScore }: { resultId: string; analysis: ReviewMethodFields | null; tagLabel: (code: string) => string; hasActualScore: boolean }) {
  const [zoom, setZoom] = useState<Photo | null>(null);
  const q = useQuery({
    queryKey: ['exam-wrong-item-photos', resultId],
    queryFn: async () => {
      const { data, error } = await db.from('exam_wrong_item_photos').select('id, file_path, item_number, reason, memo').eq('result_id', resultId).order('created_at');
      if (error) throw error;
      return await Promise.all(((data || []) as Omit<Photo, 'url'>[]).map(async p => {
        const { data: s } = await supabase.storage.from('exam-results').createSignedUrl(p.file_path, 3600);
        return { ...p, url: s?.signedUrl || null } as Photo;
      }));
    },
  });
  const photos = q.data || [];
  const method = analysis?.student_review_method || null;
  const summary = analysis?.student_summary || null;
  const selfScore = !hasActualScore ? analysis?.student_self_score ?? null : null;
  if (!method && !summary && photos.length === 0 && selfScore == null) return null;

  return (
    <div className="space-y-2 rounded-md border p-2.5 text-sm" aria-label="돌아보기 방법">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-semibold text-muted-foreground">돌아보기 방법</span>
        <ReviewMethodChip method={method || 'paper'} />
        {selfScore != null && <span className="text-xs">학생이 넣은 점수 <b>{selfScore}점</b> <span className="text-muted-foreground">(통계·학부모 화면에는 쓰지 않음)</span></span>}
      </div>
      {q.isError && <p className="text-xs text-destructive">틀린 문제 사진을 불러오지 못했습니다.</p>}
      {photos.length > 0 && (
        <div>
          <p className="mb-1 text-xs text-muted-foreground">틀린 문제 사진 {photos.length}장 · 누르면 크게 보입니다</p>
          <div className="flex flex-wrap gap-2">
            {photos.map((p, i) => (
              <button key={p.id} type="button" onClick={() => p.url && setZoom(p)} className="w-28 rounded-md border p-1 text-left hover:bg-muted" aria-label={`틀린 문제 사진 ${i + 1} 크게 보기`}>
                {p.url ? <img src={p.url} alt={`틀린 문제 사진 ${i + 1}`} className="h-24 w-full rounded object-cover" loading="lazy" /> : <span className="flex h-24 items-center justify-center text-[10px] text-muted-foreground">열 수 없음</span>}
                <span className="mt-1 block truncate text-[11px]">{p.item_number != null && <b className="mr-1 text-red-600">{p.item_number}번</b>}{p.reason ? tagLabel(p.reason) : '이유 없음'}</span>
                {p.memo && <span className="block truncate text-[10px] text-muted-foreground">{p.memo}</span>}
              </button>
            ))}
          </div>
        </div>
      )}
      {method === 'wrong_photos' && !q.isLoading && photos.length === 0 && <p className="text-xs text-muted-foreground">올린 사진이 없습니다{analysis?.student_reported_wrong_count === 0 && ' ("틀린 문제 없음"으로 제출)'}.</p>}
      {summary && (
        <div className="rounded-md bg-muted/50 p-2">
          <p className="text-xs text-muted-foreground">이번 시험 총평 (학생이 씀)</p>
          <p className="whitespace-pre-wrap">{summary}</p>
          <p className="mt-1 text-xs text-muted-foreground">
            주로 틀린 이유: {(analysis?.student_summary_reasons || []).map(tagLabel).join(', ') || '고르지 않음'}
            {method === 'summary' && analysis?.student_reported_wrong_count != null && ` · 틀린 문항 약 ${analysis.student_reported_wrong_count}개`}
          </p>
        </div>
      )}
      {zoom?.url && (
        <div role="dialog" aria-label="틀린 문제 사진 크게 보기" className="fixed inset-0 z-[60] flex items-center justify-center bg-black/80 p-4" onClick={() => setZoom(null)}>
          <button type="button" className="absolute right-4 top-4 rounded-full bg-white/10 p-2 text-white" aria-label="닫기" onClick={() => setZoom(null)}><X className="h-5 w-5" /></button>
          <img src={zoom.url} alt="틀린 문제 사진" className="max-h-full max-w-full rounded-lg object-contain" />
        </div>
      )}
    </div>
  );
}

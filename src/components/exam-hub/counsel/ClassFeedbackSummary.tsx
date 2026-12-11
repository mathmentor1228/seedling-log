// EXAM-RETRO-COUNSEL-V1 (요청 #42 B): 수업 피드백 모아 보기 — 담당 선생님·과목별 응답 수. 이름은 서버에서부터 빠져서 온다.
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { CLASS_FEEDBACK_OPTIONS, type ClassFeedback } from '@/lib/examRetro';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any;
type Row = { teacher_id: string | null; teacher_name: string; base_subject: string; answers: ClassFeedback };

function Counts({ label, options, values }: { label: string; options: readonly string[]; values: string[] }) {
  return (
    <div className="text-xs"><p className="mb-1 text-muted-foreground">{label}</p>
      <div className="flex flex-wrap gap-1.5">{options.map(o => { const n = values.filter(v => v === o).length; return <span key={o} className={n ? 'rounded-full border px-2 py-0.5' : 'rounded-full border px-2 py-0.5 opacity-40'}>{o} <b className="tabular-nums">{n}</b></span>; })}</div>
    </div>
  );
}

export function ClassFeedbackSummary({ year, period, isAdmin }: { year: number; period: string; isAdmin: boolean }) {
  const q = useQuery({
    queryKey: ['exam-class-feedback-summary', year, period],
    queryFn: async () => { const { data, error } = await db.rpc('exam_class_feedback_summary', { p_year: year, p_period: period }); if (error) throw error; return (data || []) as Row[]; },
  });
  const groups = new Map<string, Row[]>();
  for (const r of q.data || []) { const k = `${r.teacher_name} · ${r.base_subject}`; groups.set(k, [...(groups.get(k) || []), r]); }
  return (
    <Card>
      <CardHeader className="pb-3"><CardTitle className="text-base">수업 피드백 모아 보기 <span className="ml-2 text-xs font-normal text-muted-foreground">{isAdmin ? '담당 선생님·과목별 집계' : '내 담당 학생의 답을 이름 없이 모은 것'}</span></CardTitle></CardHeader>
      <CardContent className="space-y-4">
        {q.isLoading ? <Skeleton className="h-20 rounded-lg" /> : q.isError ? <p className="text-sm text-destructive">집계를 불러오지 못했습니다.</p>
          : groups.size === 0 ? <p className="text-sm text-muted-foreground">아직 제출된 수업 피드백이 없습니다.</p>
          : [...groups.entries()].map(([k, rows]) => (
            <div key={k} className="space-y-2 rounded-lg border p-3">
              <p className="text-sm font-semibold">{k} <span className="text-xs font-normal text-muted-foreground">응답 {rows.length}명</span></p>
              <Counts label="수업 속도" options={CLASS_FEEDBACK_OPTIONS.pace} values={rows.map(r => r.answers.pace)} />
              <Counts label="숙제 양" options={CLASS_FEEDBACK_OPTIONS.homework} values={rows.map(r => r.answers.homework)} />
              <Counts label="시험에 도움이 된 수업" options={CLASS_FEEDBACK_OPTIONS.helpful} values={rows.flatMap(r => r.answers.helpful || [])} />
              {rows.some(r => r.answers.wish) && <div className="text-xs"><p className="mb-1 text-muted-foreground">다음 학기에 바뀌었으면 하는 것</p><ul className="list-disc space-y-0.5 pl-4">{rows.filter(r => r.answers.wish).map((r, i) => <li key={i}>{r.answers.wish}</li>)}</ul></div>}
            </div>))}
      </CardContent>
    </Card>
  );
}

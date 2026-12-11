// EXAM-RETRO-COUNSEL-V1 (요청 #42 D): 원장이 넣는 입결 기준표(CSV). 입시 상담 메모의 "대학 범위"는 이 표에 있는 줄만 근거로 쓴다.
import { useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Upload } from 'lucide-react';
import { toast } from 'sonner';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any;
const HEADER = 'year,university,major_track,admission_type,grade_system,cut_low,cut_high,source_note';

export function parseReferenceCsv(text: string) {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  const rows: Array<Record<string, unknown>> = []; const bad: number[] = [];
  lines.forEach((line, i) => {
    const c = line.split(',').map(x => x.trim());
    if (i === 0 && !/^\d{4}$/.test(c[0])) return;               // 제목 줄
    const year = Number(c[0]), sys = c[4] === '5' ? '5' : c[4] === '9' || !c[4] ? '9' : null;
    const low = c[5] ? Number(c[5]) : null, high = c[6] ? Number(c[6]) : null;
    if (!Number.isInteger(year) || !c[1] || !sys || (low != null && !Number.isFinite(low)) || (high != null && !Number.isFinite(high))) { bad.push(i + 1); return; }
    rows.push({ year, university: c[1], major_track: c[2] || null, admission_type: c[3] || null, grade_system: sys, cut_low: low, cut_high: high, source_note: c.slice(7).join(',') || null });
  });
  return { rows, bad };
}

export function AdmissionReferencePanel() {
  const qc = useQueryClient();
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const q = useQuery({ queryKey: ['admission-reference-count'], queryFn: async () => { const { count, error } = await db.from('admission_reference').select('id', { count: 'exact', head: true }); if (error) throw error; return count || 0; } });

  async function upload(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    const { rows, bad } = parseReferenceCsv(await file.text());
    if (rows.length === 0) { toast.error('읽을 수 있는 줄이 없습니다. 첫 줄 형식을 확인해 주세요.'); setBusy(false); return; }
    const { error } = await db.from('admission_reference').insert(rows);
    setBusy(false); if (fileRef.current) fileRef.current.value = '';
    if (error) { toast.error(error.message); return; }
    toast.success(`기준표 ${rows.length}줄을 넣었습니다${bad.length ? ` · 못 읽은 줄 ${bad.join(', ')}` : ''}`);
    qc.invalidateQueries({ queryKey: ['admission-reference-count'] });
  }
  async function clearAll() {
    if (!confirm('입결 기준표를 모두 지울까요?')) return;
    const { error } = await db.from('admission_reference').delete().gte('year', 0);
    if (error) { toast.error(error.message); return; }
    toast.success('기준표를 비웠습니다'); qc.invalidateQueries({ queryKey: ['admission-reference-count'] });
  }

  return (
    <Card>
      <CardHeader className="pb-3"><CardTitle className="text-base">입결 기준표 <span className="ml-2 text-xs font-normal text-muted-foreground">{q.isError ? '불러오지 못함' : `${q.data ?? 0}줄`} · 원장만 봅니다</span></CardTitle></CardHeader>
      <CardContent className="space-y-2 text-xs text-muted-foreground">
        <p>CSV 첫 줄: <code className="rounded bg-muted px-1 py-0.5">{HEADER}</code></p>
        <p>예: <code className="rounded bg-muted px-1 py-0.5">2026,수도권 주요 대학,인문,학생부교과,9,1.8,2.6,2026 입결 자료집</code> · grade_system 은 9 또는 5</p>
        <p>기준표가 없으면 입시 상담 메모의 대학 범위 칸은 비워 둡니다.</p>
        <input ref={fileRef} type="file" accept=".csv,text/csv" className="hidden" onChange={e => void upload(e.target.files?.[0])} />
        <div className="flex gap-2">
          <Button size="sm" variant="outline" disabled={busy} onClick={() => fileRef.current?.click()}><Upload className="mr-1 h-3.5 w-3.5" />CSV 올리기</Button>
          {(q.data ?? 0) > 0 && <Button size="sm" variant="ghost" className="text-destructive" onClick={clearAll}>모두 지우기</Button>}
        </div>
      </CardContent>
    </Card>
  );
}

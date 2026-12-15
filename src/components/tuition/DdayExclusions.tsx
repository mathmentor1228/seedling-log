import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

const KEY = ['tuition-dday', 'exclusions'];
export function DdayExclusions({ onChange }: { onChange: () => void }) {
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const excluded = useQuery({
    queryKey: KEY,
    queryFn: async () => {
      const rows: { student_id: string; students: { name: string; school: string | null; grade: string | null } | null }[] = [];
      for (;;) {
        const { data, error } = await supabase.from('tuition_dday_exclusions')
          .select('student_id, students(name, school, grade)').order('student_id').range(rows.length, rows.length + 199);
        if (error) throw error;
        if (!data?.length) return rows;
        rows.push(...data);
      }
    },
  });
  const students = useQuery({
    queryKey: ['tuition-dday', 'student-search', search.trim()],
    enabled: !!search.trim(),
    queryFn: async () => {
      const term = search.trim().replace(/[\\%_]/g, '\\$&');
      const { data, error } = await supabase.from('students').select('id, name, school, grade')
        .ilike('name', `%${term}%`).order('name').order('id').limit(20);
      if (error) throw error;
      return data ?? [];
    },
  });
  const change = useMutation({
    mutationFn: async ({ id, remove }: { id: string; remove: boolean }) => {
      const result = remove
        ? await supabase.from('tuition_dday_exclusions').delete().eq('student_id', id).select('student_id')
        : await supabase.from('tuition_dday_exclusions').insert({ student_id: id }).select('student_id');
      if (result.error || !result.data?.length) throw new Error('save_failed');
      return remove;
    },
    onSuccess: async remove => {
      onChange();
      await qc.invalidateQueries({ queryKey: KEY });
      toast.success(remove ? '하루 전 안내 제외를 해제했습니다' : '해제할 때까지 매달 하루 전 안내에서 제외합니다');
    },
    onError: () => toast.error('제외 설정을 저장하지 못했습니다. 다시 확인해 주세요'),
  });
  const ids = new Set((excluded.data ?? []).map(r => r.student_id));
  return <section aria-label="결제선생 청구 학생 안내 제외" className="border-t px-4 py-3 space-y-3">
    <p className="text-sm font-medium">결제선생 청구 학생 안내 제외</p>
    <p className="text-xs text-muted-foreground">학생을 지정하면 해제할 때까지 매달 하루 전 납부 안내에서 제외합니다. 청구·수납과 기한이 지난 미납 안내는 바뀌지 않습니다.</p>
    <Input aria-label="안내 제외 학생 이름 검색" placeholder="학생 이름 검색" value={search} onChange={e => setSearch(e.target.value)} />
    {excluded.isError && <p role="alert">제외 목록을 불러오지 못했습니다</p>}
    {students.isError && <p role="alert">학생을 검색하지 못했습니다</p>}
    {(excluded.isLoading || students.isFetching) && <p className="text-xs">불러오는 중…</p>}
    {!!search.trim() && !students.isFetching && !students.isError && <div className="space-y-1">
      {!students.data?.length && <p className="text-xs">검색 결과가 없습니다</p>}
      {students.data?.map(s => <div key={s.id} className="flex items-center gap-2 text-sm">
        <span className="flex-1">{s.name} · {s.school || '학교 미입력'} · {s.grade || '학년 미입력'}</span>
        <Button size="sm" variant="outline" disabled={excluded.isLoading || excluded.isError || change.isPending || ids.has(s.id)} onClick={() => change.mutate({ id: s.id, remove: false })}>{ids.has(s.id) ? '제외 중' : '계속 제외'}</Button>
      </div>)}
      <p className="text-xs text-muted-foreground">검색 결과는 최대 20명입니다. 같은 이름은 학교·학년으로 확인해 주세요.</p>
    </div>}
    {!excluded.isLoading && !excluded.isError && <div>
      <p className="text-sm">계속 제외 중 {excluded.data?.length ?? 0}명</p>
      {excluded.data?.map(r => <div key={r.student_id} className="mt-1 flex items-center gap-2 text-sm">
        <span className="flex-1">{r.students?.name || '학생'} · {r.students?.school || '학교 미입력'} · {r.students?.grade || '학년 미입력'}</span>
        <Button size="sm" variant="ghost" disabled={change.isPending} onClick={() => change.mutate({ id: r.student_id, remove: true })}>제외 해제</Button>
      </div>)}
    </div>}
  </section>;
}
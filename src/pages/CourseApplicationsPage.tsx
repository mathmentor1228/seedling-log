// COURSE-APPLY-V1: 웹으로 접수된 수강신청을 원장이 학년·과목별로 모아 본다.
import { Fragment, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { format } from 'date-fns';
import { toast } from 'sonner';
import { ChevronDown, ChevronRight, Download, RefreshCw, Search } from 'lucide-react';
import { ProtectedRoute } from '@/components/ProtectedRoute';
import { supabase } from '@/integrations/supabase/client';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { CourseApplicationDetail as Detail, type StudentRow } from '@/components/courseApplications/CourseApplicationDetail';
import { CourseApplicationEditor } from '@/components/courseApplications/CourseApplicationEditor';
import { CourseRosterView } from '@/components/courseApplications/CourseRosterView';
import { NEW_COURSE_APPLICATIONS_KEY } from '@/hooks/useNewCourseApplications';
import {
  COURSE_GRADES, COURSE_STATUSES, REGULAR_SUBJECTS, SUBJECT_FILTERS, applicationsToCsv,
  filterApplications, regularLabel, summarizeApplications, summaryApplications, summarySelectionLabel,
  COURSE_SEASON, type CourseApplication, type CourseApplicationInput, type CourseStatus,
} from '@/lib/courseApplications';
import { resolveApplications } from '@/lib/courseGroups';
import { buildRoster, rosterToCsv, studentRosterRows } from '@/lib/courseRoster';


const LIST_KEY = ['course-applications', 'list'] as const;
const ALL = 'all';
const won = (n: number | null | undefined) => (n === null || n === undefined ? '-' : `${n.toLocaleString('ko-KR')}원`);
const when = (iso: string) => format(new Date(iso), 'M/d HH:mm');
const list = <T,>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);

const STATUS_STYLE: Record<CourseStatus, string> = {
  접수: 'bg-primary/15 text-primary border-primary/30',
  확인: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  취소: 'bg-muted text-muted-foreground border-border',
};

function downloadCsv(csv: string, filename: string) {
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

function Stat({ label, value, selected, onClick }: { label: string; value: number; selected: boolean; onClick: () => void }) {
  return (
    <button type="button" aria-label={`${label} ${value}명 학생 보기`} aria-pressed={selected} onClick={onClick}
      className={`rounded-md border px-3 py-2 text-left transition-colors hover:border-primary hover:bg-primary/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${selected ? 'border-primary bg-primary/10' : 'border-border bg-card/60'}`}>
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="text-lg font-semibold tabular-nums">{value}<span className="ml-0.5 text-xs font-normal text-muted-foreground">명</span></div>
    </button>
  );
}

function CourseApplications() {
  const queryClient = useQueryClient();
  const [params, setParams] = useSearchParams();
  const [editor, setEditor] = useState<{ app: CourseApplication | null } | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const filters = { grade: params.get('grade') || '', subject: params.get('subject') || '', status: params.get('status') || '', q: params.get('q') || '' };
  const setFilter = (key: string, value: string) => setParams((prev) => {
    const next = new URLSearchParams(prev);
    if (value && value !== ALL) next.set(key, value); else next.delete(key);
    return next;
  }, { replace: true });

  const apps = useQuery({
    queryKey: LIST_KEY,
    queryFn: async () => {
      const rows: CourseApplication[] = [];
      for (let offset = 0; ; ) {
        const { data, error } = await supabase.from('course_applications').select('*').order('created_at', { ascending: false }).order('id').range(offset, offset + 499);
        if (error) throw error;
        if (!data?.length) return rows;
        rows.push(...data as unknown as CourseApplication[]); offset += data.length;
      }
    },
  });
  const students = useQuery({
    queryKey: ['course-applications', 'students'],
    queryFn: async () => {
      const { data, error } = await supabase.from('students').select('id, name, school, grade, enrollment_status, parent_name, parent_phone, student_phone, phone').order('name').limit(3000);
      if (error) throw error;
      // 재원생을 먼저 보여 준다
      return ((data || []) as StudentRow[]).sort((a, b) => Number(b.enrollment_status === '재학') - Number(a.enrollment_status === '재학'));
    },
  });

  const patch = useMutation({
    mutationFn: async ({ id, patch: p }: { id: string; patch: Partial<CourseApplication>; done: string }) => {
      const { error } = await supabase.from('course_applications').update(p as any).eq('id', id);
      if (error) throw error;
    },
    onSuccess: (_d, v) => {
      toast.success(v.done);
      queryClient.invalidateQueries({ queryKey: LIST_KEY });
      queryClient.invalidateQueries({ queryKey: NEW_COURSE_APPLICATIONS_KEY });
    },
    onError: (e: any) => toast.error(`저장하지 못했어요: ${e.message || e}`),
  });

  const saveContent = useMutation({
    mutationFn: async ({ app, data }: { app: CourseApplication | null; data: CourseApplicationInput }) => {
      if (app) {
        const { data: saved, error } = await supabase.from('course_applications').update(data as any).eq('id', app.id)
          .eq('student_name', app.student_name).eq('phone', app.phone).eq('grade', app.grade)
          .eq('summary_text', app.summary_text).eq('regular', JSON.stringify(app.regular)).eq('special', JSON.stringify(app.special))
          .eq('running_mate', app.running_mate).eq('sibling', app.sibling)
          .filter('applicant', app.applicant === null ? 'is' : 'eq', app.applicant ?? 'null')
          .filter('monthly_total', app.monthly_total === null ? 'is' : 'eq', app.monthly_total ?? 'null')
          .filter('special_total', app.special_total === null ? 'is' : 'eq', app.special_total ?? 'null')
          .select('id').single();
        if (error || !saved) throw new Error('저장하지 못했어요. 다른 변경이 있었을 수 있으니 새로고침 후 다시 확인해 주세요.');
      } else {
        const { error } = await supabase.from('course_applications').insert({ ...data, season: COURSE_SEASON, added_by_admin: true } as any).select('id').single();
        if (error) throw error;
      }
    },
    onSuccess: (_d, v) => {
      toast.success(v.app ? '신청 내용을 수정했어요. 최초 원본은 보존됩니다.' : '새 신청서를 추가했어요');
      setEditor(null);
      queryClient.invalidateQueries({ queryKey: LIST_KEY });
      queryClient.invalidateQueries({ queryKey: NEW_COURSE_APPLICATIONS_KEY });
    },
  });

  const all = apps.data || [];
  // 기준 신청은 학년 거르기 전에, 전체 신청에서 고른다
  const resolved = useMemo(() => resolveApplications(all), [all]);
  const summary = useMemo(() => summarizeApplications(resolved.basis), [resolved]);
  const checkCount = useMemo(() => [...resolved.info.values()].filter((i) => i.needsIdentityCheck).length, [resolved]);
  const selection = params.get('summary') || '';
  const selectedSource = useMemo(() => selection ? summaryApplications(resolved.basis, selection) : all, [all, resolved, selection]);
  const rows = useMemo(() => filterApplications(selectedSource, filters), [selectedSource, filters.grade, filters.subject, filters.status, filters.q]);
  const selectSummary = (value: string) => {
    setOpenId(null);
    setParams((prev) => {
      const next = new URLSearchParams(prev);
      for (const key of ['grade', 'subject', 'status', 'q', 'view']) next.delete(key);
      next.set('summary', value);
      return next;
    }, { replace: true });
  };
  const view = params.get('view') === 'roster' ? 'roster' : 'list';
  // 수업별 명단: 기준 신청에 학년 거르기와 이름 검색만 같이 쓴다
  const rosterSource = useMemo(() => filterApplications(selection ? selectedSource : resolved.basis, { grade: filters.grade, q: filters.q }), [resolved, selectedSource, selection, filters.grade, filters.q]);
  const rosterGrades = useMemo(() => buildRoster(rosterSource), [rosterSource]);
  const rosterRows = useMemo(() => studentRosterRows(rosterSource), [rosterSource]);
  const stamp = () => format(new Date(), 'yyyyMMdd_HHmm');
  const studentName = (id: string | null) => (students.data || []).find((s) => s.id === id)?.name || '';

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-semibold">수강신청 현황</h1>
          <p className="text-sm text-muted-foreground">2027 신청서를 확인하고, 내용을 수정하거나 새 신청서를 직접 추가할 수 있어요.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" onClick={() => setEditor({ app: null })}>새 신청서 추가</Button>
          <Button variant="outline" size="sm" className="gap-1.5" onClick={() => { apps.refetch(); queryClient.invalidateQueries({ queryKey: NEW_COURSE_APPLICATIONS_KEY }); }}>
            <RefreshCw className="h-4 w-4" />새로고침
          </Button>
          {view === 'roster' ? (
            <Button size="sm" className="gap-1.5" disabled={!rosterGrades.length}
              onClick={() => downloadCsv(rosterToCsv(rosterGrades, (iso) => format(new Date(iso), 'yyyy-MM-dd HH:mm')), `수강신청_수업별명단_${stamp()}.csv`)}>
              <Download className="h-4 w-4" />명단 엑셀로 내려받기
            </Button>
          ) : (
            <Button size="sm" className="gap-1.5" disabled={!rows.length}
              onClick={() => downloadCsv(applicationsToCsv(rows, { formatDate: (iso) => format(new Date(iso), 'yyyy-MM-dd HH:mm'), studentName }), `수강신청_${stamp()}.csv`)}>
              <Download className="h-4 w-4" />엑셀로 내려받기
            </Button>
          )}
        </div>
      </div>

      <Card>
        <CardContent className="space-y-3 p-4">
          <div className="space-y-0.5 text-xs text-muted-foreground" data-testid="course-summary-note">
            <div>취소한 신청 {resolved.cancelled}건은 아래 숫자에서 뺐어요.</div>
            <div>같은 재원생으로 연결된 신청은 학부모 신청(없으면 가장 늦은 신청) 한 건만 셌어요.{resolved.superseded > 0 && ` 집계에서 빠진 원본 ${resolved.superseded}건은 목록에 그대로 있어요.`}</div>
            {checkCount > 0 && <div className="text-amber-300">이름이 같은데 같은 학생인지 확인되지 않은 신청이 {checkCount}건 있어요. 합치지 않고 각각 셌어요.</div>}
          </div>
          <p className="text-xs text-muted-foreground">숫자 박스를 누르면 해당 학생들의 신청 정보를 아래에서 볼 수 있어요.</p>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Stat label="전체" value={summary.total} selected={selection === 'all'} onClick={() => selectSummary('all')} />
            {COURSE_GRADES.map((g) => <Stat key={g} label={g} value={summary.byGrade[g] || 0} selected={selection === `grade:${g}`} onClick={() => selectSummary(`grade:${g}`)} />)}
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
            {REGULAR_SUBJECTS.map((s) => <Stat key={s} label={s} value={summary.bySubject[s] || 0} selected={selection === `subject:${s}`} onClick={() => selectSummary(`subject:${s}`)} />)}
            <Stat label="러닝메이트" value={summary.runningMate} selected={selection === 'running'} onClick={() => selectSummary('running')} />
          </div>
          {Object.keys(summary.bySpecial).length > 0 && (
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {Object.entries(summary.bySpecial).map(([name, n]) => <Stat key={name} label={`특강 · ${name}`} value={n} selected={selection === `special:${name}`} onClick={() => selectSummary(`special:${name}`)} />)}
            </div>
          )}
        </CardContent>
      </Card>

      <div role="tablist" aria-label="보기 전환" className="inline-flex rounded-md border border-border bg-card/60 p-1">
        {([['list', '신청서'], ['roster', '수업별 명단']] as const).map(([key, label]) => (
          <button key={key} type="button" role="tab" aria-selected={view === key}
            onClick={() => { setOpenId(null); setFilter('view', key === 'roster' ? 'roster' : ''); }}
            className={`rounded px-3 py-1.5 text-sm transition-colors ${view === key ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground'}`}>
            {label}
          </button>
        ))}
      </div>

      {selection && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-primary/30 bg-primary/5 px-3 py-2" role="status">
          <div className="text-sm"><strong>{summarySelectionLabel(selection)} 학생 목록</strong> · 집계 기준 {selectedSource.length}명<span className="ml-2 text-muted-foreground">학생 행을 누르면 자세한 신청 내용을 볼 수 있어요.</span></div>
          <Button variant="outline" size="sm" onClick={() => { setOpenId(null); setFilter('summary', ''); }}>전체 신청서로 돌아가기</Button>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input value={filters.q} onChange={(e) => setFilter('q', e.target.value)} placeholder="이름 검색" aria-label="이름 검색" className="w-44 pl-8" />
        </div>
        {([['grade', '학년', COURSE_GRADES], ['subject', '과목', SUBJECT_FILTERS], ['status', '상태', COURSE_STATUSES]] as const).filter(([key]) => view === 'list' || key === 'grade').map(([key, label, options]) => (
          <Select key={key} value={filters[key] || ALL} onValueChange={(v) => setFilter(key, v)}>
            <SelectTrigger className="w-32" aria-label={`${label} 거르기`}><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>{label} 전체</SelectItem>
              {options.map((o) => <SelectItem key={o} value={o}>{o}</SelectItem>)}
            </SelectContent>
          </Select>
        ))}
        <span className="text-sm text-muted-foreground">{view === 'roster' ? `${rosterRows.length}명` : `${rows.length}건`}</span>
      </div>

      {(view === 'list' || apps.isLoading || apps.isError) && (
      <Card>
        <CardContent className="p-0">
          {apps.isLoading ? (
            <div className="space-y-2 p-4">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-10 w-full" />)}</div>
          ) : apps.isError ? (
            <div className="p-6 text-sm text-destructive">신청 목록을 불러오지 못했어요. 새로고침을 눌러 주세요.</div>
          ) : view === 'roster' ? null : rows.length === 0 ? (
            <div className="p-8 text-center text-sm text-muted-foreground">{all.length ? '조건에 맞는 신청이 없어요.' : '아직 접수된 신청이 없어요.'}</div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-8" />
                  <TableHead>접수 시각</TableHead><TableHead>학년</TableHead><TableHead>이름</TableHead><TableHead>연락처</TableHead>
                  <TableHead>정규 과목</TableHead><TableHead>특강</TableHead><TableHead className="whitespace-nowrap">러닝메이트</TableHead>
                  <TableHead className="whitespace-nowrap text-right">한 달 수강료</TableHead><TableHead>상태</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((app) => {
                  const open = openId === app.id;
                  const info = resolved.info.get(app.id);
                  return (
                    <Fragment key={app.id}>
                      <TableRow className="cursor-pointer" onClick={() => setOpenId(open ? null : app.id)} data-testid={`course-app-${app.id}`}>
                        <TableCell>
                          <button type="button" aria-expanded={open} aria-label={`${app.student_name} 신청 내용 ${open ? '접기' : '펼치기'}`} className="text-muted-foreground">
                            {open ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                          </button>
                        </TableCell>
                        <TableCell className="whitespace-nowrap tabular-nums">{when(app.created_at)}</TableCell>
                        <TableCell className="whitespace-nowrap">{app.grade}</TableCell>
                        <TableCell className="font-medium">
                          <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1">
                          <span className="whitespace-nowrap">{app.student_name}</span>
                          {app.added_by_admin && <Badge variant="outline">원장 직접 추가</Badge>}
                          {app.original_submission && <Badge variant="outline">원장 수정</Badge>}
                          {app.applicant && <span className="text-xs font-normal text-muted-foreground">{app.applicant}</span>}
                          {app.student_id && <Badge variant="outline" className="whitespace-nowrap">재원생</Badge>}
                          {info?.needsIdentityCheck && <Badge variant="outline" className="whitespace-nowrap border-amber-500/40 text-amber-300">동일인 확인 필요</Badge>}
                          {info?.role === 'basis' && info.groupSize > 1 && <Badge variant="outline" className="whitespace-nowrap border-primary/40 text-primary">집계 기준</Badge>}
                          {info?.role === 'superseded' && <Badge variant="outline" className="whitespace-nowrap text-muted-foreground">원본 보존 · 집계 제외</Badge>}
                          {info?.diff && <Badge variant="outline" className="whitespace-nowrap border-amber-500/40 text-amber-300">학생 신청과 다름</Badge>}
                          </div>
                        </TableCell>
                        <TableCell className="whitespace-nowrap tabular-nums">{app.phone}</TableCell>
                        <TableCell>{list<any>(app.regular).map(regularLabel).join(', ') || '-'}</TableCell>
                        <TableCell>{list<any>(app.special).map((s) => s.name).join(', ') || '-'}</TableCell>
                        <TableCell>{app.running_mate ? '신청' : '-'}</TableCell>
                        <TableCell className="whitespace-nowrap text-right tabular-nums">{won(app.monthly_total)}</TableCell>
                        <TableCell><Badge variant="outline" className={`whitespace-nowrap ${STATUS_STYLE[app.status]}`}>{app.status}</Badge></TableCell>
                      </TableRow>
                      {open && (
                        <TableRow className="hover:bg-transparent">
                          <TableCell colSpan={10} className="bg-muted/20 p-0">
                            <Detail key={app.id + (app.admin_note || '')} app={app} info={info} students={students.data || []} saving={patch.isPending}
                              onEdit={() => setEditor({ app })} onPatch={(p, done) => patch.mutate({ id: app.id, patch: p, done })} />
                          </TableCell>
                        </TableRow>
                      )}
                    </Fragment>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
      )}

      {editor && <CourseApplicationEditor key={editor.app?.id || 'new'} app={editor.app} students={students.data || []} saving={saveContent.isPending} onClose={() => setEditor(null)} onSave={data => saveContent.mutateAsync({ app: editor.app, data })} />}

      {view === 'roster' && !apps.isLoading && !apps.isError && (
        <CourseRosterView grades={rosterGrades} rows={rosterRows} info={resolved.info} students={students.data || []} saving={patch.isPending}
          onEdit={(app) => setEditor({ app })} onPatch={(id, p, done) => patch.mutate({ id, patch: p, done })} />
      )}
    </div>
  );
}

export default function CourseApplicationsPage() {
  return (
    <ProtectedRoute allowedRoles={['admin']}>
      <CourseApplications />
    </ProtectedRoute>
  );
}

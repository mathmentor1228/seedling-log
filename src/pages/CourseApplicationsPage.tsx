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
import { CourseRosterView } from '@/components/courseApplications/CourseRosterView';
import { NEW_COURSE_APPLICATIONS_KEY } from '@/hooks/useNewCourseApplications';
import {
  COURSE_GRADES, COURSE_STATUSES, REGULAR_SUBJECTS, SUBJECT_FILTERS, applicationsToCsv,
  filterApplications, regularLabel, summarizeApplications,
  type CourseApplication, type CourseStatus,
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

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-md border border-border bg-card/60 px-3 py-2">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="text-lg font-semibold tabular-nums">{value}<span className="ml-0.5 text-xs font-normal text-muted-foreground">명</span></div>
    </div>
  );
}

function CourseApplications() {
  const queryClient = useQueryClient();
  const [params, setParams] = useSearchParams();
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
      const { data, error } = await supabase.from('course_applications').select('*').order('created_at', { ascending: false }).limit(2000);
      if (error) throw error;
      return (data || []) as unknown as CourseApplication[];
    },
  });
  const students = useQuery({
    queryKey: ['course-applications', 'students'],
    queryFn: async () => {
      const { data, error } = await supabase.from('students').select('id, name, school, grade, enrollment_status').order('name').limit(3000);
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

  const all = apps.data || [];
  // 기준 신청은 학년 거르기 전에, 전체 신청에서 고른다
  const resolved = useMemo(() => resolveApplications(all), [all]);
  const summary = useMemo(() => summarizeApplications(resolved.basis), [resolved]);
  const checkCount = useMemo(() => [...resolved.info.values()].filter((i) => i.needsIdentityCheck).length, [resolved]);
  const rows = useMemo(() => filterApplications(all, filters), [all, filters.grade, filters.subject, filters.status, filters.q]);
  const view = params.get('view') === 'roster' ? 'roster' : 'list';
  // 수업별 명단: 기준 신청에 학년 거르기와 이름 검색만 같이 쓴다
  const rosterSource = useMemo(() => filterApplications(resolved.basis, { grade: filters.grade, q: filters.q }), [resolved, filters.grade, filters.q]);
  const rosterGrades = useMemo(() => buildRoster(rosterSource), [rosterSource]);
  const rosterRows = useMemo(() => studentRosterRows(rosterSource), [rosterSource]);
  const stamp = () => format(new Date(), 'yyyyMMdd_HHmm');
  const studentName = (id: string | null) => (students.data || []).find((s) => s.id === id)?.name || '';

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-semibold">수강신청 현황</h1>
          <p className="text-sm text-muted-foreground">안내 페이지에서 "신청하기"로 들어온 2027 수강신청이에요.</p>
        </div>
        <div className="flex gap-2">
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
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Stat label="전체" value={summary.total} />
            {COURSE_GRADES.map((g) => <Stat key={g} label={g} value={summary.byGrade[g] || 0} />)}
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
            {REGULAR_SUBJECTS.map((s) => <Stat key={s} label={s} value={summary.bySubject[s] || 0} />)}
            <Stat label="러닝메이트" value={summary.runningMate} />
          </div>
          {Object.keys(summary.bySpecial).length > 0 && (
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {Object.entries(summary.bySpecial).map(([name, n]) => <Stat key={name} label={`특강 · ${name}`} value={n} />)}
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
                              onPatch={(p, done) => patch.mutate({ id: app.id, patch: p, done })} />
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

      {view === 'roster' && !apps.isLoading && !apps.isError && (
        <CourseRosterView grades={rosterGrades} rows={rosterRows} info={resolved.info} students={students.data || []} saving={patch.isPending}
          onPatch={(id, p, done) => patch.mutate({ id, patch: p, done })} />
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

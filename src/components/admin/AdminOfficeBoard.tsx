import { useState, useEffect, useCallback } from 'react';
import { cn } from '@/lib/utils';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/lib/auth';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { toast } from 'sonner';
import { Plus, MessageSquare, CheckCircle2, Clock, Loader2, Send, Trash2, Calculator, UserPlus, FileText, Check, ChevronsUpDown, CalendarDays, RefreshCw, Pencil, Save } from 'lucide-react';
import { format } from 'date-fns';
import { TuitionCalculator } from './TuitionCalculator';
import { NewStudentRegistration } from './NewStudentRegistration';
import { ParentAnnouncementTemplates } from './ParentAnnouncementTemplates';
import { useTuitionLedger } from '@/components/tuition/TuitionLedgerContext';
import { LinkPayRequestCard } from './LinkPayRequestCard';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command';
// OFFICE-TASK-STUDENT-SYNC-V1: 행정 업무 ↔ 학생 기록 자동 반영 규칙
import {
  OFFICE_CATEGORIES, buildTaskTitle, changesStatus, needsStudent, pickableStudents, studentLabel,
  syncBadge, syncPreviewText, syncResultToast, todayKst, type PickableStudent, type SyncStatus,
} from '@/lib/officeTaskSync';

const CATEGORIES = [...OFFICE_CATEGORIES];
const STATUSES = ['대기 중', '진행 중', '완료'] as const;

type Status = typeof STATUSES[number];

interface Task {
  id: string;
  category: string;
  title: string;
  description: string | null;
  status: Status;
  created_by: string;
  created_by_name: string;
  assignee_name: string | null;
  completed_by_name: string | null;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
  student_id?: string | null;
  effective_date?: string | null;
  student_sync_status?: SyncStatus;
  student_sync_note?: string | null;
}

interface Comment {
  id: string;
  task_id: string;
  body: string;
  author_id: string;
  author_name: string;
  created_at: string;
}

export function AdminOfficeBoard() {
  const { user } = useAuth();
  const { openStudent } = useTuitionLedger();
  const [tasks, setTasks] = useState<Task[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<string>('active');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [showCreateDialog, setShowCreateDialog] = useState(false);
  const [selectedTask, setSelectedTask] = useState<Task | null>(null);
  const [comments, setComments] = useState<Comment[]>([]);
  const [commentText, setCommentText] = useState('');
  const [commentLoading, setCommentLoading] = useState(false);
  const [userName, setUserName] = useState('');

  // New task form
  const [newCategory, setNewCategory] = useState<string>(CATEGORIES[0]);
  const [newTitle, setNewTitle] = useState('');
  const [newDescription, setNewDescription] = useState('');
  const [newAssignee, setNewAssignee] = useState('');
  const [creating, setCreating] = useState(false);
  const [showNewStudentDialog, setShowNewStudentDialog] = useState(false);
  const [students, setStudents] = useState<PickableStudent[]>([]);
  const [selectedStudent, setSelectedStudent] = useState<PickableStudent | null>(null);
  const [studentPickerOpen, setStudentPickerOpen] = useState(false);
  const [effectiveDate, setEffectiveDate] = useState(todayKst());
  const [lastClassDate, setLastClassDate] = useState('');
  const [withdrawReason, setWithdrawReason] = useState('');
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState(false);
  const [editTitle, setEditTitle] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editAssignee, setEditAssignee] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  useEffect(() => {
    if (user) {
      supabase.from('profiles').select('full_name').eq('id', user.id).single()
        .then(({ data }) => setUserName((data as any)?.full_name || user.email || ''));
    }
  }, [user]);

  const fetchTasks = useCallback(async () => {
    // 적용일이 된 예약 건(퇴원·휴원·재등원)을 먼저 학생 기록에 반영한 뒤 목록을 읽는다
    const { error: syncError } = await supabase.rpc('apply_due_office_task_student_sync');
    if (syncError) console.warn('[office-task-sync] due sync skipped', syncError);
    const { data, error } = await supabase
      .from('admin_office_tasks')
      .select('*')
      .order('created_at', { ascending: false });
    if (error) {
      console.error(error);
      toast.error('업무 목록을 불러올 수 없습니다');
    } else {
      setTasks((data as any[]) || []);
    }
    setLoading(false);
  }, []);

  useEffect(() => { fetchTasks(); }, [fetchTasks]);

  // 업무 등록 창을 열 때 학생 목록을 읽는다 (학생 선택용)
  useEffect(() => {
    if (!showCreateDialog) return;
    supabase
      .from('students')
      .select('id, name, school, school_level, grade_year, enrollment_status')
      .in('enrollment_status', ['재학', '재등원', '휴학'])
      .order('name')
      .then(({ data }) => setStudents((data as PickableStudent[]) || []));
  }, [showCreateDialog]);

  const resetCreateForm = () => {
    setNewTitle(''); setNewDescription(''); setNewAssignee('');
    setSelectedStudent(null); setEffectiveDate(todayKst()); setLastClassDate(''); setWithdrawReason('');
  };

  const handleCategoryChange = (cat: string) => {
    setNewCategory(cat);
    if (!needsStudent(cat)) {
      setSelectedStudent(null);
      if (/^\[(퇴원|휴원|재등원|과목변경)\]/.test(newTitle)) setNewTitle('');
      return;
    }
    const keep = selectedStudent && pickableStudents(cat, [selectedStudent]).length > 0 ? selectedStudent : null;
    setSelectedStudent(keep);
    setNewTitle(buildTaskTitle(cat, keep));
  };

  const handleCreate = async () => {
    if (!newTitle.trim()) { toast.error('제목을 입력해주세요'); return; }
    if (needsStudent(newCategory) && !selectedStudent) { toast.error('학생을 선택해주세요'); return; }
    const isWithdraw = newCategory === '퇴원생 안내';
    if (isWithdraw && !lastClassDate) { toast.error('마지막 수업일을 입력해주세요'); return; }
    if (isWithdraw && !withdrawReason.trim()) { toast.error('퇴원 사유를 입력해주세요'); return; }
    setCreating(true);
    const linkStudent = needsStudent(newCategory) ? selectedStudent : null;
    const willChangeStatus = !!linkStudent && changesStatus(newCategory);
    const { error } = await supabase.from('admin_office_tasks').insert({
      category: newCategory,
      title: newTitle.trim(),
      description: newDescription.trim() || null,
      created_by: user!.id,
      created_by_name: userName,
      assignee_name: newAssignee.trim() || null,
      student_id: linkStudent?.id ?? null,
      effective_date: willChangeStatus ? (effectiveDate || todayKst()) : null,
      withdrawal_last_class_date: isWithdraw ? lastClassDate : null,
      withdrawal_reason: isWithdraw ? withdrawReason.trim() : null,
    } as any);
    if (!error && isWithdraw && linkStudent) {
      const { error: sErr } = await supabase.from('students')
        .update({ withdrawal_last_class_date: lastClassDate, withdrawal_reason: withdrawReason.trim() } as any)
        .eq('id', linkStudent.id);
      if (sErr) console.warn('[withdrawal] student note skipped', sErr);
    }
    if (error) { toast.error('생성 실패'); console.error(error); }
    else {
      const syncMsg = linkStudent ? syncResultToast(newCategory, linkStudent.name, effectiveDate) : null;
      toast.success(syncMsg ? `업무 등록 완료 · ${syncMsg}` : '업무가 등록되었습니다');
      setShowCreateDialog(false);
      resetCreateForm();
      fetchTasks();
    }
    setCreating(false);
  };

  // 예약된 재원상태 변경을 오늘로 앞당겨 즉시 반영 (DB 트리거가 처리)
  const applyNow = async (task: Task) => {
    if (!confirm('이 학생의 재원상태를 지금 바로 바꿀까요?')) return;
    const { error } = await supabase.from('admin_office_tasks').update({ effective_date: todayKst() }).eq('id', task.id);
    if (error) toast.error('반영 실패');
    else { toast.success('학생 기록에 반영했습니다'); setSelectedTask(null); fetchTasks(); }
  };

  const syncBadgeEl = (task: Task) => {
    const b = syncBadge(task);
    if (!b) return null;
    const cls = b.tone === 'success' ? 'border-success/40 text-success'
      : b.tone === 'warning' ? 'border-warning/50 text-warning'
      : 'text-muted-foreground';
    return <Badge variant="outline" className={cn('text-[10px] gap-1', cls)}><RefreshCw className="w-3 h-3" />{b.label}</Badge>;
  };

  const updateStatus = async (task: Task, newStatus: Status) => {
    const updates: any = { status: newStatus, updated_at: new Date().toISOString() };
    if (newStatus === '완료') {
      updates.completed_by_name = userName;
      updates.completed_at = new Date().toISOString();
    } else {
      updates.completed_by_name = null;
      updates.completed_at = null;
    }
    const { error } = await supabase.from('admin_office_tasks').update(updates).eq('id', task.id);
    if (error) toast.error('상태 변경 실패');
    else fetchTasks();
  };

  const deleteTask = async (taskId: string) => {
    if (!confirm('이 업무를 삭제하시겠습니까?')) return;
    const { error } = await supabase.from('admin_office_tasks').delete().eq('id', taskId);
    if (error) toast.error('삭제 실패');
    else { toast.success('삭제되었습니다'); setSelectedTask(null); fetchTasks(); }
  };

  // Comments
  const fetchComments = async (taskId: string) => {
    setCommentLoading(true);
    const { data } = await supabase
      .from('admin_office_task_comments')
      .select('*')
      .eq('task_id', taskId)
      .order('created_at', { ascending: true });
    setComments((data as any[]) || []);
    setCommentLoading(false);
  };

  const handleOpenTask = (task: Task) => {
    setEditing(false);
    setSelectedTask(task);
    setCommentText('');
    fetchComments(task.id);
  };

  const startEditing = (task: Task) => {
    setEditTitle(task.title);
    setEditDescription(task.description || '');
    setEditAssignee(task.assignee_name || '');
    setEditing(true);
  };

  const saveEdit = async () => {
    if (!selectedTask || savingEdit) return;
    if (!editTitle.trim()) { toast.error('제목을 입력해주세요'); return; }
    setSavingEdit(true);
    try {
      const { data, error } = await supabase.from('admin_office_tasks').update({
        title: editTitle.trim(),
        description: editDescription.trim() || null,
        assignee_name: editAssignee.trim() || null,
        updated_at: new Date().toISOString(),
      }).eq('id', selectedTask.id).select('*').single();
      if (error) throw error;
      const saved = data as Task;
      setTasks(previous => previous.map(task => task.id === saved.id ? saved : task));
      setSelectedTask(saved);
      setEditing(false);
      toast.success('업무 내용을 수정했습니다');
    } catch {
      toast.error('수정 내용을 저장하지 못했습니다. 다시 시도해주세요');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleAddComment = async () => {
    if (!commentText.trim() || !selectedTask) return;
    const { error } = await supabase.from('admin_office_task_comments').insert({
      task_id: selectedTask.id,
      body: commentText.trim(),
      author_id: user!.id,
      author_name: userName,
    } as any);
    if (error) toast.error('댓글 등록 실패');
    else { setCommentText(''); fetchComments(selectedTask.id); }
  };

  const q = search.trim().toLowerCase();
  const filtered = tasks.filter(t => {
    const statusMatch = activeTab === 'all' ? true : activeTab === 'active' ? t.status !== '완료' : t.status === '완료';
    const catMatch = categoryFilter === 'all' || t.category === categoryFilter;
    const text = [t.title, t.description, t.category, t.assignee_name, t.created_by_name, t.completed_by_name,
      (t as any).withdrawal_reason, t.student_sync_note].filter(Boolean).join(' ').toLowerCase();
    return statusMatch && catMatch && (!q || text.includes(q));
  });

  const statusBadge = (status: Status) => {
    const map: Record<Status, { variant: 'warning' | 'default' | 'success'; icon: typeof Clock }> = {
      '대기 중': { variant: 'warning', icon: Clock },
      '진행 중': { variant: 'default', icon: Loader2 },
      '완료': { variant: 'success', icon: CheckCircle2 },
    };
    const cfg = map[status];
    const Icon = cfg.icon;
    return <Badge variant={cfg.variant} className="gap-1"><Icon className="w-3 h-3" />{status}</Badge>;
  };

  if (loading) return (
    <div className="flex items-center justify-center py-20">
      <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
    </div>
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-foreground">행정 업무 관리</h1>
          <p className="text-sm text-muted-foreground mt-1">원장 · 행정 담당자 전용 업무 보드</p>
        </div>
      </div>

      <Tabs defaultValue="tasks">
        <TabsList className="mb-4">
          <TabsTrigger value="tasks">업무 보드</TabsTrigger>
          <TabsTrigger value="templates" className="gap-1.5"><FileText className="w-3.5 h-3.5" />안내문 양식</TabsTrigger>
          <TabsTrigger value="calculator" className="gap-1.5"><Calculator className="w-3.5 h-3.5" />원비 계산기</TabsTrigger>
        </TabsList>

        <TabsContent value="templates">
          <ParentAnnouncementTemplates />
        </TabsContent>

        <TabsContent value="calculator">
          <TuitionCalculator />
        </TabsContent>

        <TabsContent value="tasks" className="space-y-6">
      <LinkPayRequestCard />
      <div className="flex items-center justify-end gap-2">
        <Button size="sm" variant="outline" className="gap-1.5" onClick={() => setShowNewStudentDialog(true)}>
          <UserPlus className="w-4 h-4" />신규생 등록
        </Button>
        <Dialog open={showCreateDialog} onOpenChange={(open) => { setShowCreateDialog(open); if (!open) resetCreateForm(); }}>
          <DialogTrigger asChild>
            <Button size="sm" className="gap-1.5"><Plus className="w-4 h-4" />업무 등록</Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader><DialogTitle>새 행정 업무</DialogTitle></DialogHeader>
            <div className="space-y-4 mt-2">
              <div>
                <label className="text-sm font-medium text-foreground">분류</label>
                <Select value={newCategory} onValueChange={handleCategoryChange}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {CATEGORIES.map(c => <SelectItem key={c} value={c}>{c}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              {newCategory === '신규생 정보' && (
                <div className="rounded-md border border-border bg-muted/50 px-3 py-2 text-xs text-foreground">
                  신규생은 <b>신규생 등록</b>으로 넣으면 학생 기록과 이 업무가 함께 만들어집니다.
                  <Button type="button" variant="link" size="sm" className="h-auto px-1 py-0 text-xs"
                    onClick={() => { setShowCreateDialog(false); resetCreateForm(); setShowNewStudentDialog(true); }}>
                    신규생 등록 열기
                  </Button>
                </div>
              )}
              {needsStudent(newCategory) && (
                <div>
                  <label className="text-sm font-medium text-foreground">학생 *</label>
                  <Popover open={studentPickerOpen} onOpenChange={setStudentPickerOpen}>
                    <PopoverTrigger asChild>
                      <Button type="button" variant="outline" role="combobox" className="w-full justify-between font-normal">
                        <span className="truncate">{selectedStudent ? studentLabel(selectedStudent) : '학생 이름 검색…'}</span>
                        <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent className="w-[var(--radix-popover-trigger-width)] p-0" align="start">
                      <Command>
                        <CommandInput placeholder="학생 이름 검색..." />
                        <CommandList>
                          <CommandEmpty>해당하는 학생이 없습니다.</CommandEmpty>
                          <CommandGroup>
                            {pickableStudents(newCategory, students).map(s => (
                              <CommandItem
                                key={s.id}
                                value={`${s.name} ${s.school ?? ''}`}
                                onSelect={() => {
                                  setSelectedStudent(s);
                                  setNewTitle(buildTaskTitle(newCategory, s));
                                  setStudentPickerOpen(false);
                                }}
                              >
                                <Check className={cn('mr-2 h-4 w-4', selectedStudent?.id === s.id ? 'opacity-100' : 'opacity-0')} />
                                <span className="flex-1 truncate">{studentLabel(s)}</span>
                                <span className="text-[10px] text-muted-foreground">{s.enrollment_status || '재학'}</span>
                              </CommandItem>
                            ))}
                          </CommandGroup>
                        </CommandList>
                      </Command>
                    </PopoverContent>
                  </Popover>
                  {newCategory === '재등원 안내' && (
                    <p className="mt-1 text-[11px] text-muted-foreground">퇴원·휴학 상태인 학생만 보입니다.</p>
                  )}
                </div>
              )}
              {changesStatus(newCategory) && (
                <div>
                  <label className="text-sm font-medium text-foreground flex items-center gap-1"><CalendarDays className="w-3.5 h-3.5" />적용일</label>
                  <Input type="date" value={effectiveDate} onChange={e => setEffectiveDate(e.target.value)} />
                  <p className="mt-1 text-[11px] text-muted-foreground">{syncPreviewText(newCategory, effectiveDate)}</p>
                </div>
              )}
              {newCategory === '퇴원생 안내' && (
                <>
                  <div>
                    <label className="text-sm font-medium text-foreground">마지막 수업일 (이 날 수업까지 기준) *</label>
                    <Input type="date" value={lastClassDate} onChange={e => setLastClassDate(e.target.value)} />
                  </div>
                  <div>
                    <label className="text-sm font-medium text-foreground">퇴원 사유 *</label>
                    <Textarea value={withdrawReason} onChange={e => setWithdrawReason(e.target.value)} placeholder="예: 이사, 타학원 이동, 일정 문제 등" rows={2} />
                  </div>
                </>
              )}
              <div>
                <label className="text-sm font-medium text-foreground">제목 *</label>
                <Input value={newTitle} onChange={e => setNewTitle(e.target.value)} placeholder="업무 제목" />
              </div>
              <div>
                <label className="text-sm font-medium text-foreground">상세 내용</label>
                <Textarea value={newDescription} onChange={e => setNewDescription(e.target.value)} placeholder="상세 내용 입력" rows={3} />
              </div>
              <div>
                <label className="text-sm font-medium text-foreground">담당자</label>
                <Input value={newAssignee} onChange={e => setNewAssignee(e.target.value)} placeholder="담당자 이름" />
              </div>
              <Button onClick={handleCreate} disabled={creating} className="w-full">
                {creating ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : null}등록
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      </div>

      {/* Summary cards */}
      <div className="grid grid-cols-3 gap-3">
        {STATUSES.map(s => {
          const count = tasks.filter(t => t.status === s).length;
          return (
            <Card key={s} className="p-4 text-center">
              <p className="text-2xl font-bold text-foreground">{count}</p>
              <p className="text-xs text-muted-foreground mt-1">{s}</p>
            </Card>
          );
        })}
      </div>

      {/* Filters & Tabs */}
      <div className="flex items-center gap-3 flex-wrap">
        <Tabs value={activeTab} onValueChange={setActiveTab}>
          <TabsList>
            <TabsTrigger value="active">진행 중</TabsTrigger>
            <TabsTrigger value="completed">완료</TabsTrigger>
            <TabsTrigger value="all">전체</TabsTrigger>
          </TabsList>
        </Tabs>
        <Input
          value={search}
          onChange={e => { setSearch(e.target.value); if (e.target.value && activeTab === 'active') setActiveTab('all'); }}
          placeholder="업무 검색 (학생명·제목·내용·사유)"
          className="w-full sm:w-64"
        />
        <Select value={categoryFilter} onValueChange={setCategoryFilter}>
          <SelectTrigger className="w-40"><SelectValue placeholder="전체 분류" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">전체 분류</SelectItem>
            {CATEGORIES.map(c => <SelectItem key={c} value={c}>{c}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>

      {/* Task list */}
      <div className="space-y-2">
        {filtered.length === 0 && (
          <p className="text-center text-sm text-muted-foreground py-12">등록된 업무가 없습니다</p>
        )}
        {filtered.map(task => (
          <Card
            key={task.id}
            className={cn(
              "p-4 cursor-pointer hover:bg-muted/30 transition-colors",
              task.status === '대기 중' && "border-l-4 border-l-warning bg-warning/5"
            )}
            onClick={() => handleOpenTask(task)}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 mb-1">
                  <Badge variant="outline" className="text-[10px]">{task.category}</Badge>
                  {statusBadge(task.status)}
                  {syncBadgeEl(task)}
                </div>
                <p className="font-medium text-foreground truncate">{task.title}</p>
                <div className="flex items-center gap-3 mt-1.5 text-xs text-muted-foreground">
                  <span>작성: {task.created_by_name}</span>
                  {task.assignee_name && <span>담당: {task.assignee_name}</span>}
                  <span>{format(new Date(task.created_at), 'MM/dd HH:mm')}</span>
                  {task.category === '원비 수납' && task.student_id && (
                    <button type="button" className="text-primary underline-offset-2 hover:underline" onClick={(e) => { e.stopPropagation(); openStudent(task.student_id!); }}>수납 상세</button>
                  )}
                </div>
              </div>
              <div className="flex items-center gap-1">
                {task.status !== '완료' && (
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8"
                    onClick={(e) => { e.stopPropagation(); updateStatus(task, task.status === '대기 중' ? '진행 중' : '완료'); }}
                    title={task.status === '대기 중' ? '진행 중으로 변경' : '완료 처리'}
                  >
                    {task.status === '대기 중' ? <Loader2 className="w-4 h-4" /> : <CheckCircle2 className="w-4 h-4" />}
                  </Button>
                )}
              </div>
            </div>
          </Card>
        ))}
      </div>

      {/* Task detail dialog */}
      <Dialog open={!!selectedTask} onOpenChange={(open) => { if (!open && !savingEdit) { setSelectedTask(null); setEditing(false); } }}>
        <DialogContent className="max-w-lg max-h-[80vh] flex flex-col">
          {selectedTask && (
            <>
              <DialogHeader>
                <div className="flex items-center gap-2">
                  <Badge variant="outline" className="text-[10px]">{selectedTask.category}</Badge>
                  {statusBadge(selectedTask.status)}
                  {syncBadgeEl(selectedTask)}
                </div>
                <DialogTitle className="text-left mt-2">{selectedTask.title}</DialogTitle>
              </DialogHeader>
              <div className="space-y-4 flex-1 overflow-y-auto">
                {editing ? (
                  <div className="space-y-3">
                    <div>
                      <label htmlFor="office-edit-title" className="text-sm font-medium">제목 *</label>
                      <Input id="office-edit-title" value={editTitle} onChange={e => setEditTitle(e.target.value)} disabled={savingEdit} />
                    </div>
                    <div>
                      <label htmlFor="office-edit-description" className="text-sm font-medium">상세 내용</label>
                      <Textarea id="office-edit-description" value={editDescription} onChange={e => setEditDescription(e.target.value)} rows={10} disabled={savingEdit} />
                    </div>
                    <div>
                      <label htmlFor="office-edit-assignee" className="text-sm font-medium">담당자</label>
                      <Input id="office-edit-assignee" value={editAssignee} onChange={e => setEditAssignee(e.target.value)} disabled={savingEdit} />
                    </div>
                    <div className="flex justify-end gap-2">
                      <Button variant="outline" size="sm" onClick={() => setEditing(false)} disabled={savingEdit}>취소</Button>
                      <Button size="sm" onClick={saveEdit} disabled={savingEdit} className="gap-1.5">
                        {savingEdit ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}저장
                      </Button>
                    </div>
                  </div>
                ) : selectedTask.description && (
                  <p className="text-sm text-muted-foreground whitespace-pre-wrap">{selectedTask.description}</p>
                )}
                {selectedTask.student_sync_note && (
                  <p className="text-xs rounded-md bg-muted px-3 py-2 text-foreground">🔄 {selectedTask.student_sync_note}</p>
                )}
                {((selectedTask as any).withdrawal_last_class_date || (selectedTask as any).withdrawal_reason) && (
                  <div className="text-xs rounded-md border border-border px-3 py-2 space-y-0.5">
                    {(selectedTask as any).withdrawal_last_class_date && <p>마지막 수업일: {(selectedTask as any).withdrawal_last_class_date}</p>}
                    {(selectedTask as any).withdrawal_reason && <p className="whitespace-pre-wrap">퇴원 사유: {(selectedTask as any).withdrawal_reason}</p>}
                  </div>
                )}
                <div className="text-xs text-muted-foreground space-y-1">
                  <p>작성자: {selectedTask.created_by_name} · {format(new Date(selectedTask.created_at), 'yyyy-MM-dd HH:mm')}</p>
                  {selectedTask.assignee_name && <p>담당자: {selectedTask.assignee_name}</p>}
                  {selectedTask.completed_by_name && (
                    <p>완료 확인: {selectedTask.completed_by_name} · {selectedTask.completed_at && format(new Date(selectedTask.completed_at), 'yyyy-MM-dd HH:mm')}</p>
                  )}
                </div>

                {/* Status change buttons */}
                <div className="flex flex-wrap gap-2">
                  {!editing && selectedTask.category === '신규생 정보' && (
                    <Button variant="outline" size="sm" className="gap-1.5" onClick={() => startEditing(selectedTask)}>
                      <Pencil className="w-3.5 h-3.5" />수정
                    </Button>
                  )}
                  {STATUSES.filter(s => s !== selectedTask.status).map(s => (
                    <Button key={s} variant="outline" size="sm" disabled={editing} onClick={() => { updateStatus(selectedTask, s); setSelectedTask({ ...selectedTask, status: s }); }}>
                      {s}(으)로 변경
                    </Button>
                  ))}
                  {selectedTask.student_sync_status === 'scheduled' && (
                    <Button variant="outline" size="sm" className="gap-1" onClick={() => applyNow(selectedTask)}>
                      <RefreshCw className="w-3.5 h-3.5" />지금 반영
                    </Button>
                  )}
                  <Button variant="ghost" size="icon" disabled={editing} className="ml-auto h-8 w-8 text-destructive" onClick={() => deleteTask(selectedTask.id)}>
                    <Trash2 className="w-4 h-4" />
                  </Button>
                </div>

                {/* Comments */}
                <div className="border-t border-border pt-3">
                  <p className="text-sm font-medium text-foreground mb-2 flex items-center gap-1.5">
                    <MessageSquare className="w-4 h-4" />댓글
                  </p>
                  {commentLoading ? (
                    <Loader2 className="w-4 h-4 animate-spin text-muted-foreground" />
                  ) : (
                    <div className="space-y-2 mb-3">
                      {comments.length === 0 && <p className="text-xs text-muted-foreground">댓글이 없습니다</p>}
                      {comments.map(c => (
                        <div key={c.id} className="bg-muted/50 rounded-md px-3 py-2">
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-medium text-foreground">{c.author_name}</span>
                            <span className="text-[10px] text-muted-foreground">{format(new Date(c.created_at), 'MM/dd HH:mm')}</span>
                          </div>
                          <p className="text-sm text-foreground mt-1">{c.body}</p>
                        </div>
                      ))}
                    </div>
                  )}
                  <div className="flex gap-2">
                    <Input
                      value={commentText}
                      onChange={e => setCommentText(e.target.value)}
                      placeholder="댓글 입력..."
                      onKeyDown={e => e.key === 'Enter' && !e.shiftKey && handleAddComment()}
                      className="flex-1"
                    />
                    <Button size="icon" onClick={handleAddComment} disabled={!commentText.trim()}>
                      <Send className="w-4 h-4" />
                    </Button>
                  </div>
                </div>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
        </TabsContent>
      </Tabs>

      <NewStudentRegistration
        open={showNewStudentDialog}
        onOpenChange={setShowNewStudentDialog}
        userName={userName}
        onCreated={fetchTasks}
      />
    </div>
  );
}

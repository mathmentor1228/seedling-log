import { Fragment, useState, useEffect, useMemo, useRef } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { Switch } from '@/components/ui/switch';
import { toast } from 'sonner';
import { cn, getTodayKST, getKSTDateObject } from '@/lib/utils';
import { applyFeeChange, loadMonthLedger, recordManualPayment, type NoteBill } from '@/lib/tuitionLedgerApi';
import { ReasonField } from './ReasonField';
import { ReasonDialog } from './ReasonDialog';
import { TuitionEventList, TuitionEventToggle, useTuitionEventsForMonths } from './TuitionEventLog';
import { AMOUNT_REASONS, eventsForRow } from '@/lib/tuitionEvents';
import { BillNoteCell } from './BillNoteCell';
import { WithdrawalCancelButton } from './WithdrawalCancelButton';
import { LEDGER_START, feeSyncTargets } from '@/lib/tuitionLedger';
import { useAuth } from '@/lib/auth';
import { studentMonthPaymentDates, type PaymentSchedule } from '@/lib/tuitionPaymentDates';
import { isUpcomingUnpaid, isUnpaid, unpaidSummary, useShowUpcomingUnpaid } from './unpaidDue';
import { PaymentTiming } from './PaymentTiming';
import { MonthInput } from './LedgerControls';
import { MonthJumpDialog } from './MonthJumpDialog';
import { confirmOverpayment } from './overpaymentConfirm';
import { keepOpenOnToast } from '@/lib/confirmAtTop';

import { StudentPaymentLink, useTuitionLedger } from './TuitionLedgerContext';
import { SourceBadge } from './LedgerControls';
import { filterTuitionStudents, filterTuitionListPayments, filterTuitionStudentsByPayment, sortTuitionStudents, type TuitionStatusFilter, type TuitionSortKey, type TuitionSortDirection, type TuitionPaymentView, type TuitionListPayment } from './tuitionCalendarFilters';
import {
  ChevronLeft, ChevronRight, Loader2, Check, Wallet, Users,
  CalendarDays, TrendingUp, AlertTriangle, Search, X, RotateCcw, ArrowUpNarrowWide, ArrowDownWideNarrow, Pin
} from 'lucide-react';
import { format, startOfMonth, endOfMonth, eachDayOfInterval, getDay, addMonths, subMonths } from 'date-fns';
import { ko } from 'date-fns/locale';

interface StudentDue {
  id: string;
  name: string;
  payment_due_day: number;
  scheduledDueDate?: string | null;
  dueDateBasis?: 'billing' | 'current' | 'unknown';
  dueDate?: string | null;
  school: string | null;
  grade: string | null;
  parent_phone: string | null;
  tuition_memo: string | null;
  totalFee: number;
  isPaid: boolean;
  paidAmount: number;
  paymentId?: string;
  enrollment_status?: string | null;
  withdrawalCheck?: boolean;
}

export function TuitionCalendarDashboard() {
  const [currentMonth, setCurrentMonth] = useState(getKSTDateObject());
  const { revision, changed } = useTuitionLedger();
  const [loadError, setLoadError] = useState('');
  const loadVersion = useRef(0);
  const [payBillingMonth, setPayBillingMonth] = useState('');
  const [payDate, setPayDate] = useState(getTodayKST());
  const [students, setStudents] = useState<StudentDue[]>([]);
  const [payments, setPayments] = useState<TuitionListPayment[]>([]);
  const [schedules, setSchedules] = useState<PaymentSchedule[]>([]);
  const [noteBills, setNoteBills] = useState<NoteBill[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedDay, setSelectedDay] = useState<number | null>(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<TuitionStatusFilter>('all');
  const [sortKey, setSortKey] = useState<TuitionSortKey>('due_date');
  const [sortDirection, setSortDirection] = useState<TuitionSortDirection>('asc');
  const [paymentSource, setPaymentSource] = useState('all');
  const [paymentView, setPaymentView] = useState<TuitionPaymentView>('all');
  const [jumpOpen, setJumpOpen] = useState(false);
  const [showUpcoming, setShowUpcoming] = useShowUpcomingUnpaid();
  const { role } = useAuth();
  const [syncTarget, setSyncTarget] = useState<{ student: StudentDue; from: number; to: number } | null>(null);
  const [openEvents, setOpenEvents] = useState('');


  // Payment modal
  const [payModalStudent, setPayModalStudent] = useState<StudentDue | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState('계좌이체');
  const [payMemo, setPayMemo] = useState('');
  const [payReason, setPayReason] = useState('');
  const [saving, setSaving] = useState(false);

  const year = currentMonth.getFullYear();
  const month = currentMonth.getMonth() + 1;
  const monthStr = `${year}-${String(month).padStart(2, '0')}`;
  const isHistorical = monthStr < LEDGER_START;
  const { events, failed: eventsFailed } = useTuitionEventsForMonths([monthStr]);

  useEffect(() => {
    loadData();
  }, [monthStr, revision]);

  const loadData = async () => {
    const version = ++loadVersion.current;
    setLoading(true);
    setLoadError('');
    try {
      // The ledger load already carries this month's billing due dates (one billing read).
      const ledger = await loadMonthLedger(monthStr);
      if (version !== loadVersion.current) return;
      setSchedules(ledger.schedules);
      setNoteBills(ledger.noteBills);
      setStudents(ledger.students);
      setPayments(ledger.payments.filter(p => !p.canceled_at));
    } catch { if (version === loadVersion.current) setLoadError('수납 정보를 불러오지 못했습니다'); }
    finally { if (version === loadVersion.current) setLoading(false); }
  };

  // Calendar data
  const calendarDays = useMemo(() => {
    const start = startOfMonth(currentMonth);
    const end = endOfMonth(currentMonth);
    const days = eachDayOfInterval({ start, end });
    return days;
  }, [currentMonth]);

  const todayStr = getTodayKST();
  // Same rule as the 미납 tab: due today or earlier counts; later due dates are "기한 전".
  const isUpcoming = (s: StudentDue) => !isHistorical && isUpcomingUnpaid(s, monthStr, todayStr);
  const filteredStudents = useMemo(
    () => filterTuitionStudents(students, search, isHistorical ? 'all' : statusFilter, showUpcoming ? undefined : isUpcoming),
    [students, search, statusFilter, isHistorical, showUpcoming, monthStr, todayStr],
  );

  const dayData = useMemo(() => {
    const map: Record<number, { due: number; paid: number; count: number; paidCount: number }> = {};
    for (const s of filteredStudents) {
      if (!s.scheduledDueDate) continue;
      const day = Number(s.scheduledDueDate.slice(-2));
      if (!map[day]) map[day] = { due: 0, paid: 0, count: 0, paidCount: 0 };
      map[day].due += s.totalFee;
      map[day].paid += s.paidAmount;
      map[day].count += 1;
      if (s.isPaid) map[day].paidCount += 1;
    }
    return map;
  }, [filteredStudents, monthStr]);

  const listPayments = useMemo(
    () => filterTuitionListPayments(payments, monthStr, paymentSource, paymentView, todayStr),
    [payments, monthStr, paymentSource, paymentView, todayStr],
  );
  const onlyPayments = paymentSource !== 'all' || paymentView !== 'all' || sortKey === 'paid_date';
  const selectedStudents = useMemo(() => {
    const selected = selectedDay === null ? filteredStudents
      : filteredStudents.filter(s => s.scheduledDueDate && Number(s.scheduledDueDate.slice(-2)) === selectedDay);
    return sortTuitionStudents(filterTuitionStudentsByPayment(selected, listPayments, onlyPayments), monthStr, sortKey, sortDirection, listPayments);
  }, [filteredStudents, selectedDay, monthStr, sortKey, sortDirection, listPayments, onlyPayments]);
  const displayedPayments = useMemo(() => {
    const ids = new Set(selectedStudents.map(student => student.id));
    return listPayments.filter(payment => ids.has(payment.student_id));
  }, [listPayments, selectedStudents]);

  const resetFilters = () => {
    setSearch('');
    setStatusFilter('all');
    setSelectedDay(null);
    setPaymentSource('all');
    setPaymentView('all');
    setSortKey('due_date');
    setSortDirection('asc');
  };

  const changeMonth = (nextMonth: Date) => {
    setCurrentMonth(nextMonth);
    setSelectedDay(null);
    setPayModalStudent(null);
    if (format(nextMonth, 'yyyy-MM') < LEDGER_START) {
      setStatusFilter('all');
      if (sortKey === 'unpaid_amount') setSortKey('due_date');
    }
  };

  const jumpToMonth = (target: string) => {
    const [y, m] = target.split('-').map(Number);
    changeMonth(new Date(y, m - 1, 1));
  };


  // Summary stats
  const totalDue = students.reduce((s, st) => s + st.totalFee, 0);
  const totalPaid = students.reduce((s, st) => s + st.paidAmount, 0);
  const allUnpaid = isHistorical ? [] : students.filter(isUnpaid);
  const upcomingUnpaid = allUnpaid.filter(isUpcoming);
  const unpaidStudents = showUpcoming ? allUnpaid : allUnpaid.filter(s => !isUpcoming(s));
  const unpaidTotals = unpaidSummary(unpaidStudents);
  const upcomingTotals = unpaidSummary(upcomingUnpaid);
  const paidStudents = students.filter(s => s.isPaid);

  // #34: a pending bill that no longer matches the student's current monthly fee can be synced from this month.
  const feeMismatch = (st: StudentDue) => {
    if (isHistorical || role !== 'admin' || st.enrollment_status === '퇴원' || st.enrollment_status === '휴학') return null;
    const bills = (schedules as any[]).filter(b => b.student_id === st.id && b.id);
    return feeSyncTargets(bills, payments.filter(p => p.student_id === st.id) as any[], monthStr, st.totalFee)[0] ?? null;
  };
  const syncFee = async (reason: string) => {
    if (!syncTarget) return;
    const st = syncTarget.student;
    try { const n = await applyFeeChange(st.id, monthStr, st.totalFee, reason); toast.success(`${st.name} 미납 청구 ${n}건을 새 원비로 바꿨어요`); setSyncTarget(null); changed(); }
    catch (err) { toast.error(err instanceof Error ? err.message : '원비 변경 반영 실패'); }
  };

  const handlePay = async () => {
    if (!payModalStudent || isHistorical) return;
    const amount = Number(payAmount);
    if (!payDate || !payBillingMonth) { toast.error('납부일과 청구월을 입력해주세요'); return; }
    if (!amount || amount <= 0) { toast.error('금액을 입력해주세요'); return; }
    if (!payReason.trim()) { toast.error('사유를 입력해 주세요'); return; }
    setSaving(true);
    try {
      const overNote = await confirmOverpayment({studentName:payModalStudent.name, studentId:payModalStudent.id, month:payBillingMonth, amount});
      if (overNote === null) { toast.info('반영하지 않았어요. 금액과 청구월을 다시 확인해 주세요', {position:'top-center'}); return; }
      const memo = [payMemo.trim(), overNote].filter(Boolean).join(' ') || null;
      const warning = await recordManualPayment({student_id:payModalStudent.id, billing_month:payBillingMonth, amount, paid_date:payDate, payment_method:payMethod, memo, reason:payReason.trim()});
      if(warning) toast.warning(warning); else toast.success(`${payModalStudent.name} 납부 기록 완료`);
      changed();
      setPayModalStudent(null);
      setPayAmount('');
      setPayMemo('');
      loadData();
    } catch (err: any) {
      toast.error(err.message || '수납 처리 실패');
    } finally {
      setSaving(false);
    }
  };

  const openPayModal = (student: StudentDue) => {
    if (isHistorical) return;
    setPayModalStudent(student);
    setPayAmount(String(Math.max(0, student.totalFee - student.paidAmount)));
    setPayBillingMonth(monthStr);
    setPayDate(getTodayKST());
    setPayMethod('계좌이체');
    setPayMemo('');
    setPayReason('');
  };

  const firstDayOfWeek = getDay(startOfMonth(currentMonth));
  const today = getKSTDateObject();
  const todayDay = today.getFullYear() === year && today.getMonth() + 1 === month ? today.getDate() : -1;

  if (loadError) return <div role="alert" className="py-8 text-destructive">{loadError}<Button variant="outline" onClick={loadData} className="ml-3">다시 불러오기</Button></div>;
  if (loading) return <div className="flex justify-center py-12"><Loader2 className="w-6 h-6 animate-spin" /></div>;

  return (
    <div className="space-y-6">
      {isHistorical && <p role="note" className="border-l-2 border-border bg-muted/50 px-3 py-2 text-sm text-muted-foreground">2026-10 이전은 출결버스 기록입니다. 미납 판정은 2026-10부터 합니다.</p>}
      {/* Summary Cards */}
      <div className={cn('grid grid-cols-2 gap-3', isHistorical ? 'md:grid-cols-3' : 'md:grid-cols-4')}>
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center gap-2 text-muted-foreground text-xs mb-1">
              <Wallet className="w-3.5 h-3.5" />이번 달 청구 총액
            </div>
            <p className="text-xl font-bold">{totalDue.toLocaleString()}원</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center gap-2 text-muted-foreground text-xs mb-1">
              <TrendingUp className="w-3.5 h-3.5" />수납 완료
            </div>
            <p className="text-xl font-bold text-success">{totalPaid.toLocaleString()}원</p>
            <p className="text-[10px] text-muted-foreground">{paidStudents.length}명 완료</p>
          </CardContent>
        </Card>
        {!isHistorical && <Card>
          <CardContent className="p-4">
            <div className="flex items-center gap-2 text-muted-foreground text-xs mb-1">
              <AlertTriangle className="w-3.5 h-3.5" />미납 잔액
            </div>
            <p className={cn("text-xl font-bold", unpaidTotals.balance > 0 ? "text-destructive" : "")}>
              {unpaidTotals.balance.toLocaleString()}원
            </p>
            <p className="text-[10px] text-muted-foreground">{unpaidStudents.length}명 미납{upcomingUnpaid.length > 0 && (showUpcoming ? ` · 그중 기한 전 ${upcomingTotals.count}명 ${upcomingTotals.balance.toLocaleString()}원` : ` · 기한 전 ${upcomingTotals.count}명 제외`)}</p>
          </CardContent>
        </Card>}
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center gap-2 text-muted-foreground text-xs mb-1">
              <Users className="w-3.5 h-3.5" />수납률
            </div>
            <p className="text-xl font-bold">
              {totalDue > 0 ? Math.round((totalPaid / totalDue) * 100) : 0}%
            </p>
            <p className="text-[10px] text-muted-foreground">{paidStudents.length}/{students.length}명</p>
          </CardContent>
        </Card>
      </div>

      <div className="flex flex-col gap-3" role="search" aria-label="납부 대상 학생 검색">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
          <div className="relative w-full lg:max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              aria-label="학생 이름, 학교, 학년 검색"
              placeholder="이름 · 학교 · 학년 검색"
              value={search}
              onChange={e => { setSearch(e.target.value); setSelectedDay(null); }}
              className="pl-9 pr-10"
            />
            {search && <Button variant="ghost" size="icon" aria-label="검색어 지우기" className="absolute right-1 top-1/2 h-8 w-8 -translate-y-1/2" onClick={() => setSearch('')}><X className="h-4 w-4" /></Button>}
          </div>
          <ToggleGroup type="single" value={isHistorical ? 'all' : statusFilter} onValueChange={value => { if (value === 'all' || value === 'unpaid' || value === 'paid') setStatusFilter(value); }} variant="outline" size="sm" aria-label="수납 상태 필터" className="grid w-full grid-cols-3 lg:w-auto">
            <ToggleGroupItem value="all" className="gap-1 whitespace-nowrap px-1 text-xs sm:gap-1.5 sm:px-2.5 sm:text-sm data-[state=on]:bg-primary/15 data-[state=on]:text-primary">전체 <span className="text-xs tabular-nums">{students.length}</span></ToggleGroupItem>
            <ToggleGroupItem value="unpaid" disabled={isHistorical} className="gap-1 whitespace-nowrap px-1 text-xs sm:gap-1.5 sm:px-2.5 sm:text-sm data-[state=on]:bg-destructive/15 data-[state=on]:text-destructive"><AlertTriangle className="hidden h-3.5 w-3.5 shrink-0 sm:inline-block" />미납·부분납 <span className="text-xs tabular-nums">{unpaidStudents.length}</span></ToggleGroupItem>
            <ToggleGroupItem value="paid" className="gap-1 whitespace-nowrap px-1 text-xs sm:gap-1.5 sm:px-2.5 sm:text-sm data-[state=on]:bg-success/15 data-[state=on]:text-success"><Check className="hidden h-3.5 w-3.5 shrink-0 sm:inline-block" />완납 <span className="text-xs tabular-nums">{paidStudents.length}</span></ToggleGroupItem>
          </ToggleGroup>
          {!isHistorical && <div className="flex items-center gap-2 rounded-md border border-border px-3 py-1.5">
            <Switch id="calendar-show-upcoming" checked={showUpcoming} onCheckedChange={setShowUpcoming} />
            <Label htmlFor="calendar-show-upcoming" className="cursor-pointer whitespace-nowrap text-sm">기한 전 학생도 보기</Label>
          </div>}
        </div>
        <div className="flex min-h-7 flex-wrap items-center gap-2 text-sm">
          <span className="text-muted-foreground" role="status" aria-live="polite">조회 {selectedStudents.length}명 / 전체 {students.length}명</span>
          {selectedDay !== null && <Button variant="secondary" size="sm" className="h-7 gap-1 text-xs" aria-label="선택 날짜 해제" onClick={() => setSelectedDay(null)}>{month}월 {selectedDay}일<X className="h-3 w-3" /></Button>}
          {(search || statusFilter !== 'all' || selectedDay !== null || onlyPayments) && <Button variant="ghost" size="sm" className="ml-auto h-7 gap-1 text-xs" onClick={resetFilters}><RotateCcw className="h-3 w-3" />초기화</Button>}
        </div>
      </div>

      {/* Calendar */}
      <Card>
        <CardHeader className="pb-2">
          <div className="flex items-center justify-between">
            <Button variant="ghost" size="icon" aria-label="이전 달" onClick={() => changeMonth(subMonths(currentMonth, 1))}>
              <ChevronLeft className="w-4 h-4" />
            </Button>
            <div className="flex items-center gap-1">
              <CardTitle className="text-lg">
                {format(currentMonth, 'yyyy년 M월', { locale: ko })}
              </CardTitle>
              <Button variant="outline" size="sm" className="h-7 gap-1 px-2 text-xs" aria-label="연도와 월로 바로 이동" onClick={() => setJumpOpen(true)}>
                <CalendarDays className="h-3.5 w-3.5" />이동
              </Button>
            </div>

            <Button variant="ghost" size="icon" aria-label="다음 달" onClick={() => changeMonth(addMonths(currentMonth, 1))}>
              <ChevronRight className="w-4 h-4" />
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          {/* Day headers */}
          <div className="grid grid-cols-7 text-center text-xs text-muted-foreground mb-1">
            {['일', '월', '화', '수', '목', '금', '토'].map(d => (
              <div key={d} className="py-1 font-medium">{d}</div>
            ))}
          </div>
          {/* Calendar grid */}
          <div className="grid grid-cols-7 gap-px bg-border rounded-lg overflow-hidden">
            {/* Empty cells for first week offset */}
            {Array.from({ length: firstDayOfWeek }).map((_, i) => (
              <div key={`empty-${i}`} className="bg-background p-1 min-h-[80px]" />
            ))}
            {calendarDays.map(day => {
              const dayNum = day.getDate();
              const data = dayData[dayNum];
              const isSelected = selectedDay === dayNum;
              const isToday = dayNum === todayDay;
              const hasData = data && data.count > 0;
              const allPaid = hasData && data.paidCount === data.count;

              return (
                <Button
                  variant="ghost"
                  key={dayNum}
                  aria-label={`${month}월 ${dayNum}일 납부 대상`}
                  aria-pressed={isSelected}
                  onClick={() => setSelectedDay(isSelected ? null : dayNum)}
                  className={cn(
                    "flex h-auto min-h-[80px] min-w-0 flex-col items-start justify-start rounded-none bg-background p-1.5 text-left transition-colors hover:bg-accent/50",
                    isSelected && "ring-2 ring-primary ring-inset bg-primary/5",
                    isToday && "bg-accent/30"
                  )}
                >
                  <div className={cn(
                    "text-xs font-medium mb-1",
                    isToday && "text-primary font-bold",
                    getDay(day) === 0 && "text-destructive",
                    getDay(day) === 6 && "text-info"
                  )}>
                    {dayNum}
                  </div>
                  {hasData && (
                    <div className="space-y-0.5">
                      <div className="text-[10px] text-muted-foreground">
                        {data.count}명
                      </div>
                      <div className="text-[10px] font-medium">
                        {(data.due / 10000).toFixed(0)}만
                      </div>
                      {data.paid > 0 && (
                        <div className="text-[10px] text-success font-medium">
                          ✓{(data.paid / 10000).toFixed(0)}만
                        </div>
                      )}
                      {allPaid ? (
                        <Badge variant="default" className="text-[8px] px-1 py-0 h-3.5 bg-success">완납</Badge>
                      ) : data.paidCount > 0 ? (
                        <Badge variant="secondary" className="text-[8px] px-1 py-0 h-3.5">{data.paidCount}/{data.count}</Badge>
                      ) : null}
                    </div>
                  )}
                </Button>
              );
            })}
          </div>
        </CardContent>
      </Card>

      <MonthJumpDialog open={jumpOpen} onOpenChange={setJumpOpen} currentMonth={currentMonth} onJump={jumpToMonth} />


      {/* Selected Day Students */}
      {(
        <Card>
          <CardHeader className="pb-2">
            <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
              <CardTitle className="text-base flex flex-wrap items-center gap-2">
                <CalendarDays className="w-4 h-4" />
                {month}월 {onlyPayments ? '결제 내역' : selectedDay === null ? '전체 납부 대상' : `${selectedDay}일 납부 대상`}
                <Badge variant="outline">{selectedStudents.length}명</Badge>
                {onlyPayments && <Badge variant="secondary">{displayedPayments.length}건</Badge>}
              </CardTitle>
              <div className="flex items-center gap-2">
                <Label htmlFor="tuition-list-sort" className="shrink-0 text-xs text-muted-foreground">정렬</Label>
                <Select value={sortKey} onValueChange={value => {
                  if (value === 'due_date' || value === 'name' || value === 'school' || value === 'fee' || value === 'unpaid_amount' || value === 'paid_date') {
                    setSortKey(value);
                    if (value === 'paid_date') { setSortDirection('desc'); setPaymentView(current => current === 'all' ? 'paid' : current); }
                  }
                }}>
                  <SelectTrigger id="tuition-list-sort" aria-label="납부 목록 정렬방식" className="h-8 w-40 text-xs"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="due_date">원비수납일자 순</SelectItem>
                    <SelectItem value="paid_date">최근 결제순</SelectItem>
                    <SelectItem value="name">이름 순</SelectItem>
                    <SelectItem value="school">학교/학년 순</SelectItem>
                    <SelectItem value="fee">수강료 순</SelectItem>
                    {!isHistorical && <SelectItem value="unpaid_amount">미납액 순</SelectItem>}
                  </SelectContent>
                </Select>
                <Button variant="outline" size="icon" className="h-8 w-8 shrink-0"
                  aria-label={`정렬순서: ${sortDirection === 'asc' ? '오름차순' : '내림차순'}`}
                  title={`${sortDirection === 'asc' ? '오름차순 · 내림차순으로 변경' : '내림차순 · 오름차순으로 변경'}`}
                  onClick={() => setSortDirection(current => current === 'asc' ? 'desc' : 'asc')}>
                  {sortDirection === 'asc' ? <ArrowUpNarrowWide className="h-4 w-4" /> : <ArrowDownWideNarrow className="h-4 w-4" />}
                </Button>
              </div>
            </div>
            <div className="grid gap-3 border-t border-border pt-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="tuition-payment-source" className="text-xs text-muted-foreground">결제 출처</Label>
                <Select value={paymentSource} onValueChange={setPaymentSource}>
                  <SelectTrigger id="tuition-payment-source" aria-label="납부 목록 결제 출처"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">전체 출처</SelectItem>
                    <SelectItem value="출결버스">출결버스</SelectItem>
                    <SelectItem value="결제선생">결제선생</SelectItem>
                    <SelectItem value="이코딩키오스크">이코딩키오스크</SelectItem>
                    <SelectItem value="이코딩수기">이코딩수기</SelectItem>
                    <SelectItem value="bank">계좌이체</SelectItem>
                    <SelectItem value="수기">수기</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="tuition-payment-view" className="text-xs text-muted-foreground">결제 내역 조회</Label>
                <Select value={paymentView} onValueChange={value => {
                  if (value !== 'all' && value !== 'paid' && value !== '7' && value !== '30') return;
                  setPaymentView(value);
                  if (value !== 'all') { setSortKey('paid_date'); setSortDirection('desc'); }
                  else if (sortKey === 'paid_date') { setSortKey('due_date'); setSortDirection('asc'); }
                }}>
                  <SelectTrigger id="tuition-payment-view" aria-label="납부 목록 결제 기간"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">전체 납부 대상</SelectItem>
                    <SelectItem value="paid">결제된 내역만</SelectItem>
                    <SelectItem value="7">최근 7일 결제만</SelectItem>
                    <SelectItem value="30">최근 30일 결제만</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            {onlyPayments && <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
              <span className="font-medium text-success">조회 결제액 {displayedPayments.reduce((sum, payment) => sum + Number(payment.amount), 0).toLocaleString()}원</span>
              {displayedPayments.some(payment => payment.needs_review) && <span className="text-warning">확인 필요 {displayedPayments.filter(payment => payment.needs_review).length}건</span>}
              {(paymentView === '7' || paymentView === '30') && <span className="text-xs text-muted-foreground">실제 결제일 · {todayStr} 기준</span>}
            </div>}
          </CardHeader>
          <CardContent>
            {selectedStudents.length === 0 ? (
              <p className="text-sm text-muted-foreground text-center py-8">{onlyPayments ? '조건에 맞는 결제 내역이 없습니다' : search || statusFilter !== 'all' ? '조건에 맞는 학생이 없습니다' : '해당일 납부 대상 학생이 없습니다'}</p>
            ) : (
              <div className="overflow-x-auto">
                {eventsFailed && <p role="alert" className="pb-2 text-xs text-destructive">원비 기록 표시를 불러오지 못했습니다</p>}
                <Table aria-label="달력 납부 목록" className="min-w-[1320px]">
                  <TableHeader>
                    <TableRow>
                      <TableHead className="sticky left-0 z-20 w-32 min-w-32 border-r border-border bg-background text-foreground"><span className="flex items-center gap-1.5">이름<Pin className="h-3 w-3 text-muted-foreground" aria-hidden="true" /></span></TableHead>
                      <TableHead className="whitespace-nowrap">실제 납부일 / 차이</TableHead>
                      <TableHead className="whitespace-nowrap">결제 출처</TableHead>
                      <TableHead className="min-w-28 whitespace-nowrap">학교/학년</TableHead>
                      <TableHead className="whitespace-nowrap">원비수납일자</TableHead>
                      <TableHead className="whitespace-nowrap text-right">월 수강료</TableHead>
                      <TableHead className="whitespace-nowrap text-right">월 누적 납부액</TableHead>
                      <TableHead className="min-w-20 whitespace-nowrap">상태</TableHead>
                      <TableHead className="min-w-36 whitespace-nowrap">비고</TableHead>
                      {!isHistorical && <TableHead className="min-w-20 whitespace-nowrap text-center">수납</TableHead>}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {selectedStudents.map(s => {
                      const studentPayments = studentMonthPaymentDates(listPayments, s.id, monthStr);
                      if (sortKey === 'paid_date' && sortDirection === 'desc') studentPayments.reverse();
                      const rowEvents = eventsForRow(events, s.id, monthStr);
                      return <Fragment key={s.id}><TableRow>
                        <TableCell className="sticky left-0 z-10 w-32 min-w-32 whitespace-nowrap border-r border-border bg-background font-semibold"><StudentPaymentLink id={s.id} name={s.name} /><TuitionEventToggle count={rowEvents.length} open={openEvents === s.id} label={`${s.name} ${monthStr}`} onClick={() => setOpenEvents(v => v === s.id ? '' : s.id)} /></TableCell>
                        <TableCell className="min-w-60">
                          {studentPayments.length ? <div className="space-y-3">
                            {studentPayments.map(payment => <PaymentTiming key={payment.id} payment={payment} schedules={schedules} dueDay={s.payment_due_day} showDue={false} showAmount />)}
                          </div> : <span className="text-xs text-muted-foreground">납부 기록 없음</span>}
                        </TableCell>
                        <TableCell className="min-w-36"><div className="flex flex-wrap gap-1.5">{[...new Set(studentPayments.map(payment => payment.source || '수기'))].map(source => <SourceBadge key={source} source={source} />)}</div></TableCell>
                        <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
                          {s.school || '-'} {s.grade || ''}
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-xs tabular-nums">
                          <div>{s.scheduledDueDate || '확인 필요'}</div>
                          <div className="text-[10px] text-muted-foreground">{s.dueDateBasis === 'billing' ? '청구된 납부 예정일' : s.dueDateBasis === 'current' ? '현재 납입일 설정 기준' : '예정일 확인 필요'}</div>
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-right font-medium tabular-nums">
                          {s.totalFee.toLocaleString()}원
                          {s.withdrawalCheck && !s.isPaid && (() => { const bills = (schedules as any[]).filter(b => b.student_id === s.id && b.id && b.status !== 'cancelled'); return <WithdrawalCancelButton name={s.name} month={monthStr} amount={s.totalFee} billIds={bills.map(b => b.id)} status={bills.some(b => b.status !== 'pending') ? 'paid' : 'pending'} paid={s.paidAmount} onCancelled={() => { setStudents(list => list.filter(x => x.id !== s.id)); changed(); }} />; })()}
                          {(() => { const m = feeMismatch(s); return m ? <Button size="sm" variant="outline" className="mt-1 flex h-6 ml-auto gap-1 px-2 text-[10px]" title={`청구 ${m.from.toLocaleString()}원 → ${m.to.toLocaleString()}원`} onClick={() => setSyncTarget({ student: s, from: m.from, to: m.to })}>원비 변경 반영 <span className="text-muted-foreground">청구 {m.from.toLocaleString()}</span></Button> : null; })()}
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-right tabular-nums">
                          {s.paidAmount > 0 ? (
                            <span className="text-success font-medium">{s.paidAmount.toLocaleString()}원</span>
                          ) : (
                            <span className="text-muted-foreground">-</span>
                          )}
                        </TableCell>
                        <TableCell className="whitespace-nowrap">
                          {s.isPaid ? (
                            <Badge variant="success">완납</Badge>
                          ) : s.paidAmount > 0 ? (
                            <span className="flex flex-wrap items-center gap-1"><Badge variant="secondary" className="text-[10px]">부분납</Badge>{isUpcoming(s) && <Badge variant="outline" className="text-[10px]">기한 전</Badge>}</span>
                          ) : isUpcoming(s) ? (
                            <Badge variant="outline" className="text-[10px]">기한 전</Badge>
                          ) : s.totalFee > 0 ? (
                            <Badge variant="destructive" className="text-[10px]">미납</Badge>
                          ) : (
                            <Badge variant="outline" className="text-[10px]">과정없음</Badge>
                          )}
                        </TableCell>
                        <TableCell>
                          {(() => { const nb = noteBills.find(b => b.student_id === s.id); return <BillNoteCell billId={nb?.id ?? null} value={nb?.note ?? null} label={`${s.name} ${monthStr}`} studentMemo={s.tuition_memo}
                            onSaved={next => setNoteBills(list => list.map(b => b.id === nb?.id ? { ...b, note: next } : b))} />; })()}
                        </TableCell>
                        {!isHistorical && <TableCell className="text-center">
                          {!s.isPaid && s.totalFee > 0 ? (
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-7 text-xs gap-1"
                              onClick={() => openPayModal(s)}
                            >
                              <Check className="w-3 h-3" />수납
                            </Button>
                          ) : s.isPaid ? (
                            <Check className="w-4 h-4 text-success mx-auto" />
                          ) : null}
                        </TableCell>}
                      </TableRow>{openEvents === s.id && rowEvents.length > 0 && <TableRow><TableCell colSpan={isHistorical ? 9 : 10} className="bg-muted/30 px-4 py-1"><TuitionEventList events={rowEvents} /></TableCell></TableRow>}</Fragment>;
                    })}
                  </TableBody>
                </Table>
                {/* Day summary */}
                <div className="flex flex-wrap justify-end gap-4 mt-3 text-sm border-t pt-3">
                  <span className="text-muted-foreground">
                    청구: <span className="font-medium text-foreground">{selectedStudents.reduce((s, st) => s + st.totalFee, 0).toLocaleString()}원</span>
                  </span>
                  <span className="text-muted-foreground">
                    수납: <span className="font-medium text-success">{selectedStudents.reduce((s, st) => s + st.paidAmount, 0).toLocaleString()}원</span>
                  </span>
                  {!isHistorical && <span className="text-muted-foreground">
                    잔액: <span className="font-medium text-destructive">
                      {selectedStudents.reduce((s, st) => s + Math.max(0,st.totalFee - st.paidAmount), 0).toLocaleString()}원
                    </span>
                  </span>}
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      <ReasonDialog open={!!syncTarget} title={syncTarget ? `${syncTarget.student.name} ${monthStr}부터 원비 변경을 청구에 반영할까요?` : ''} presets={AMOUNT_REASONS} confirmLabel="청구에 반영"
        description={syncTarget ? `청구 ${syncTarget.from.toLocaleString()}원 → ${syncTarget.to.toLocaleString()}원 (현재 월 원비 기준). 안 낸 청구만 바뀌어요.` : ''}
        onClose={() => setSyncTarget(null)} onConfirm={syncFee} />

      {/* Payment Modal */}
      <Dialog open={!isHistorical && !!payModalStudent} onOpenChange={(open) => !open && !saving && setPayModalStudent(null)}>
        <DialogContent className="max-h-[90vh] max-w-sm overflow-y-auto" onInteractOutside={keepOpenOnToast}>
          <DialogHeader>
            <DialogTitle>수납 처리 - {payModalStudent?.name}</DialogTitle>
          </DialogHeader>
          {payModalStudent && (
            <div className="space-y-3">
              <div className="bg-muted/50 rounded-lg p-3 text-sm space-y-1">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">청구금액</span>
                  <span className="font-medium">{payModalStudent.totalFee.toLocaleString()}원</span>
                </div>
                {payModalStudent.paidAmount > 0 && (
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">기납부액</span>
                    <span className="text-success">{payModalStudent.paidAmount.toLocaleString()}원</span>
                  </div>
                )}
                <div className="flex justify-between border-t pt-1">
                  <span className="text-muted-foreground">잔액</span>
                  <span className="font-bold text-destructive">
                    {Math.max(0, payModalStudent.totalFee - payModalStudent.paidAmount).toLocaleString()}원
                  </span>
                </div>
              </div>

              <div><Label>청구월</Label><MonthInput value={payBillingMonth} onChange={setPayBillingMonth}/></div>
              <div><Label htmlFor="calendar-paid-date">실제 납부일</Label><Input id="calendar-paid-date" type="date" value={payDate} onChange={e=>setPayDate(e.target.value)}/></div>
              <div>
                <Label className="text-sm">납부 금액 *</Label>
                <Input
                  type="number"
                  value={payAmount}
                  onChange={e => setPayAmount(e.target.value)}
                  className="h-9"
                />
              </div>
              <div>
                <Label className="text-sm">납부 방법</Label>
                <Select value={payMethod} onValueChange={setPayMethod}>
                  <SelectTrigger className="h-9"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="계좌이체">계좌이체</SelectItem>
                    <SelectItem value="카드">카드</SelectItem>
                    <SelectItem value="현금">현금</SelectItem>
                    <SelectItem value="기타">기타</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <ReasonField value={payReason} onChange={setPayReason} />
              <div>
                <Label className="text-sm">메모</Label>
                <Textarea value={payMemo} onChange={e => setPayMemo(e.target.value)} rows={2} className="text-sm" />
              </div>
              <Button onClick={handlePay} disabled={saving} className="w-full">
                {saving && <Loader2 className="w-4 h-4 animate-spin mr-2" />}
                수납 처리
              </Button>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

// TEXTBOOK-SETTLE-V1: 원장 전용. 입금 마감일까지 들어온 교재비를 선생님별로 정산 기록하고 누적해서 본다.
import { Fragment, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { ChevronDown, ChevronRight, Download, Loader2, Trash2 } from 'lucide-react';
import { ProtectedRoute } from '@/components/ProtectedRoute';
import { supabase } from '@/integrations/supabase/client';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import {
  seoulDate, settlementCandidates, settlementTeachers, sumAmount, unpaidSettlementDists, unpaidStudentCount,
  type SettlementDist, type SettlementScope,
} from '@/lib/textbookSettlement';

const DEFAULT_TEACHER = '이재진';
const SCOPE_LABEL: Record<SettlementScope, string> = { inhouse: '자체제작 교재', requested: '신청 교재 전체' };
const won = (n: number) => `${(n || 0).toLocaleString('ko-KR')}원`;
const today = () => seoulDate(new Date().toISOString());

interface Settlement {
  id: string; teacher_name: string; scope: string; cutoff_date: string; settlement_date: string;
  total_amount: number; item_count: number; note: string | null; created_by_name: string | null; created_at: string;
}
interface SettlementItem {
  id: string; settlement_id: string; distribution_id: string | null; student_name: string; textbook_name: string;
  quantity: number; amount: number; paid_at: string | null; depositor_name: string | null;
}

async function saveExcel(rows: Record<string, string | number>[], filename: string) {
  const XLSX = await import('xlsx');
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), '교재비 정산');
  XLSX.writeFile(wb, filename);
}

export function TextbookSettlement() {
  const queryClient = useQueryClient();
  const [params, setParams] = useSearchParams();
  const teacher = params.get('teacher') || DEFAULT_TEACHER;
  const scope: SettlementScope = params.get('scope') === 'requested' ? 'requested' : 'inhouse';
  const cutoff = params.get('cutoff') || today();
  const view = params.get('view') === 'unpaid' ? 'unpaid' : 'paid';
  const setParam = (key: string, value: string) => setParams((prev) => {
    const next = new URLSearchParams(prev);
    if (value) next.set(key, value); else next.delete(key);
    return next;
  }, { replace: true });

  const [settlementDate, setSettlementDate] = useState(today);
  const [note, setNote] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Settlement | null>(null);

  const dists = useQuery({
    queryKey: ['textbook-settlement', 'distributions'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('textbook_distributions')
        .select('id, student_id, student_name, quantity, total_amount, payment_status, paid_at, created_at, billed_at, depositor_name, textbook_orders(textbook_name, subject, is_inhouse, inhouse_author, requested_by_name)')
        .in('payment_status', ['수납완료', '미납'])
        .order('paid_at', { ascending: true })
        .limit(5000);
      if (error) throw error;
      return (data || []) as unknown as SettlementDist[];
    },
  });
  const settlements = useQuery({
    queryKey: ['textbook-settlement', 'settlements'],
    queryFn: async () => {
      const { data, error } = await supabase.from('textbook_settlements').select('*')
        .order('settlement_date', { ascending: false }).order('created_at', { ascending: false }).limit(1000);
      if (error) throw error;
      return (data || []) as Settlement[];
    },
  });
  const items = useQuery({
    queryKey: ['textbook-settlement', 'items'],
    queryFn: async () => {
      const { data, error } = await supabase.from('textbook_settlement_items').select('*').order('paid_at', { ascending: true }).limit(10000);
      if (error) throw error;
      return (data || []) as SettlementItem[];
    },
  });

  const settledIds = useMemo(
    () => new Set((items.data || []).map((i) => i.distribution_id).filter(Boolean) as string[]),
    [items.data],
  );
  const teachers = useMemo(() => {
    const names = new Set([DEFAULT_TEACHER, teacher, ...settlementTeachers(dists.data || [], scope)]);
    return [...names].sort((a, b) => a.localeCompare(b, 'ko'));
  }, [dists.data, scope, teacher]);
  const { eligible, later } = useMemo(
    () => settlementCandidates(dists.data || [], { teacher, scope, cutoff, settledIds }),
    [dists.data, teacher, scope, cutoff, settledIds],
  );
  const eligibleTotal = sumAmount(eligible);
  const unpaid = useMemo(
    () => unpaidSettlementDists(dists.data || [], { teacher, scope, cutoff }),
    [dists.data, teacher, scope, cutoff],
  );
  const unpaidTotal = sumAmount(unpaid);
  const unpaidStudents = unpaidStudentCount(unpaid);
  const history = useMemo(() => (settlements.data || []).filter((s) => s.teacher_name === teacher), [settlements.data, teacher]);
  const historyTotal = sumAmount(history.map((s) => ({ amount: s.total_amount })));
  const itemsOf = (id: string) => (items.data || []).filter((i) => i.settlement_id === id);

  const refresh = () => queryClient.invalidateQueries({ queryKey: ['textbook-settlement'] });

  const create = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc('create_textbook_settlement', {
        p_teacher_name: teacher, p_scope: scope, p_cutoff_date: cutoff, p_settlement_date: settlementDate,
        p_note: note, p_distribution_ids: eligible.map((d) => d.id),
      });
      if (error) throw error;
    },
    onSuccess: () => { toast.success(`${teacher} 선생님 정산을 기록했습니다`); setNote(''); refresh(); },
    onError: (e: Error) => { toast.error(`정산 기록 실패: ${e.message}`); refresh(); },
  });
  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('textbook_settlements').delete().eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => { toast.success('정산 기록을 취소했습니다. 해당 입금은 다시 정산 대상이 됩니다'); setDeleteTarget(null); refresh(); },
    onError: (e: Error) => toast.error(`정산 취소 실패: ${e.message}`),
  });

  const exportCandidates = () => saveExcel(
    eligible.map((d) => ({
      입금일: seoulDate(d.paid_at!), 학생: d.student_name, 교재: d.textbook_orders?.textbook_name || '',
      수량: d.quantity, 금액: d.total_amount, 입금자: d.depositor_name || '',
    })),
    `교재비정산_${teacher}_마감${cutoff}.xlsx`,
  );
  const exportUnpaid = () => saveExcel(
    unpaid.map((d) => ({
      배부등록일: seoulDate(d.created_at), 학생: d.student_name, 교재: d.textbook_orders?.textbook_name || '',
      수량: d.quantity, 미납금액: d.total_amount, 청구상태: d.billed_at ? '청구 완료' : '청구 전',
    })),
    `교재비미납_${teacher}_마감${cutoff}.xlsx`,
  );
  const exportHistory = (list: Settlement[], filename: string) => saveExcel(
    list.flatMap((s) => itemsOf(s.id).map((i) => ({
      정산기준일: s.settlement_date, 입금마감일: s.cutoff_date, 선생님: s.teacher_name,
      입금일: i.paid_at ? seoulDate(i.paid_at) : '', 학생: i.student_name, 교재: i.textbook_name,
      수량: i.quantity, 금액: i.amount, 입금자: i.depositor_name || '', 메모: s.note || '',
    }))),
    filename,
  );

  const loading = dists.isLoading || settlements.isLoading || items.isLoading;
  const failed = dists.isError || settlements.isError || items.isError;
  const canCreate = eligible.length > 0 && !!settlementDate && !create.isPending && !failed;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-foreground">교재비 정산</h1>
        <p className="mt-1 text-sm text-muted-foreground">입금 완료분을 정산하고, 같은 조건의 미납 명단도 함께 확인합니다. 원장만 볼 수 있어요.</p>
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <label className="space-y-1 text-xs text-muted-foreground">
          <span className="block">선생님</span>
          <Select value={teacher} onValueChange={(v) => setParam('teacher', v)}>
            <SelectTrigger className="w-36" aria-label="선생님"><SelectValue /></SelectTrigger>
            <SelectContent>{teachers.map((t) => <SelectItem key={t} value={t}>{t}</SelectItem>)}</SelectContent>
          </Select>
        </label>
        <label className="space-y-1 text-xs text-muted-foreground">
          <span className="block">정산 대상</span>
          <Select value={scope} onValueChange={(v) => setParam('scope', v === 'inhouse' ? '' : v)}>
            <SelectTrigger className="w-40" aria-label="정산 대상"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="inhouse">{SCOPE_LABEL.inhouse}</SelectItem>
              <SelectItem value="requested">{SCOPE_LABEL.requested}</SelectItem>
            </SelectContent>
          </Select>
        </label>
        <label className="space-y-1 text-xs text-muted-foreground">
          <span className="block">입금 마감일</span>
          <Input type="date" aria-label="입금 마감일" className="w-40" value={cutoff} onChange={(e) => setParam('cutoff', e.target.value)} />
        </label>
        <div className="space-y-1 text-xs text-muted-foreground">
          <span className="block">내역 보기</span>
          <div className="flex gap-1 rounded-md border border-border p-1" aria-label="내역 보기">
            <Button type="button" size="sm" variant={view === 'paid' ? 'default' : 'ghost'} aria-pressed={view === 'paid'} onClick={() => setParam('view', '')}>
              입금 완료
            </Button>
            <Button type="button" size="sm" variant={view === 'unpaid' ? 'default' : 'ghost'} aria-pressed={view === 'unpaid'} onClick={() => setParam('view', 'unpaid')}>
              미납 명단{unpaid.length > 0 ? ` ${unpaid.length}` : ''}
            </Button>
          </div>
        </div>
      </div>

      {failed && <Card><CardContent className="p-4 text-sm text-destructive">내역을 불러오지 못했습니다. 새로고침 후 다시 시도해 주세요.</CardContent></Card>}
      {loading && <Skeleton className="h-40 w-full" />}

      {!loading && !failed && (
        <>
          {view === 'paid' && (
          <Card>
            <CardContent className="space-y-4 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-semibold text-foreground">정산 대상 입금 내역</h2>
                  <p className="text-xs text-muted-foreground">{cutoff}까지 입금되고 아직 정산하지 않은 {SCOPE_LABEL[scope]} 교재비</p>
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant="outline" className="text-sm tabular-nums">{eligible.length}건 · {won(eligibleTotal)}</Badge>
                  <Button size="sm" variant="outline" className="gap-1" disabled={eligible.length === 0} onClick={exportCandidates}>
                    <Download className="h-3.5 w-3.5" />엑셀
                  </Button>
                </div>
              </div>

              {eligible.length === 0 ? (
                <p className="py-8 text-center text-sm text-muted-foreground">정산할 입금 내역이 없습니다.</p>
              ) : (
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>입금일</TableHead><TableHead>학생</TableHead><TableHead>교재</TableHead>
                        <TableHead className="text-right">수량</TableHead><TableHead className="text-right">금액</TableHead><TableHead>입금자</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {eligible.map((d) => (
                        <TableRow key={d.id}>
                          <TableCell className="whitespace-nowrap tabular-nums">{seoulDate(d.paid_at!)}</TableCell>
                          <TableCell className="whitespace-nowrap font-medium">{d.student_name}</TableCell>
                          <TableCell>{d.textbook_orders?.textbook_name}</TableCell>
                          <TableCell className="text-right tabular-nums">{d.quantity}</TableCell>
                          <TableCell className="text-right tabular-nums">{won(d.total_amount)}</TableCell>
                          <TableCell className="text-muted-foreground">{d.depositor_name || '-'}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}

              {later.length > 0 && (
                <p className="text-xs text-muted-foreground">마감일 뒤에 입금된 {later.length}건 · {won(sumAmount(later))}은 다음 정산으로 넘어갑니다.</p>
              )}

              <div className="flex flex-wrap items-end gap-3 border-t border-border pt-4">
                <label className="space-y-1 text-xs text-muted-foreground">
                  <span className="block">정산 기준일</span>
                  <Input type="date" aria-label="정산 기준일" className="w-40" value={settlementDate} onChange={(e) => setSettlementDate(e.target.value)} />
                </label>
                <label className="min-w-[12rem] flex-1 space-y-1 text-xs text-muted-foreground">
                  <span className="block">메모 (선택)</span>
                  <Input aria-label="메모" value={note} onChange={(e) => setNote(e.target.value)} placeholder="예: 12월 1차 정산" maxLength={200} />
                </label>
                <Button disabled={!canCreate} onClick={() => create.mutate()} className="gap-1.5">
                  {create.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
                  {eligible.length}건 · {won(eligibleTotal)} 정산 기록
                </Button>
              </div>
            </CardContent>
          </Card>
          )}

          {view === 'unpaid' && (
            <Card>
              <CardContent className="space-y-4 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-base font-semibold text-foreground">교재비 미납 명단</h2>
                    <p className="text-xs text-muted-foreground">{cutoff}까지 배부 등록된 {SCOPE_LABEL[scope]} 미납 · 정산 금액에는 포함하지 않습니다</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge variant="destructive" className="text-sm tabular-nums">{unpaidStudents}명 · {unpaid.length}건 · {won(unpaidTotal)}</Badge>
                    <Button size="sm" variant="outline" className="gap-1" disabled={unpaid.length === 0} onClick={exportUnpaid}>
                      <Download className="h-3.5 w-3.5" />엑셀
                    </Button>
                  </div>
                </div>

                {unpaid.length === 0 ? (
                  <p className="py-8 text-center text-sm text-muted-foreground">이 조건의 미납 교재비가 없습니다.</p>
                ) : (
                  <div className="overflow-x-auto">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>배부 등록일</TableHead><TableHead>학생</TableHead><TableHead>교재</TableHead>
                          <TableHead className="text-right">수량</TableHead><TableHead className="text-right">미납 금액</TableHead><TableHead>청구 상태</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {unpaid.map((d) => (
                          <TableRow key={d.id}>
                            <TableCell className="whitespace-nowrap tabular-nums">{seoulDate(d.created_at)}</TableCell>
                            <TableCell className="whitespace-nowrap font-medium">{d.student_name}</TableCell>
                            <TableCell>{d.textbook_orders?.textbook_name}</TableCell>
                            <TableCell className="text-right tabular-nums">{d.quantity}</TableCell>
                            <TableCell className="text-right font-medium tabular-nums text-destructive">{won(d.total_amount)}</TableCell>
                            <TableCell><Badge variant={d.billed_at ? 'outline' : 'destructive'}>{d.billed_at ? '청구 완료' : '청구 전'}</Badge></TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                )}
                <p className="text-xs text-muted-foreground">미납 확인용 명단입니다. 수납 처리나 알림 발송은 기존 교재 관리 화면에서 해 주세요.</p>
              </CardContent>
            </Card>
          )}

          <Card>
            <CardContent className="space-y-4 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-semibold text-foreground">{teacher} 선생님 누적 정산 내역</h2>
                  <p className="text-xs text-muted-foreground">정산 {history.length}회 · 누적 {won(historyTotal)}</p>
                </div>
                <Button size="sm" variant="outline" className="gap-1" disabled={history.length === 0}
                  onClick={() => exportHistory(history, `교재비정산_누적_${teacher}.xlsx`)}>
                  <Download className="h-3.5 w-3.5" />전체 엑셀
                </Button>
              </div>

              {history.length === 0 ? (
                <p className="py-8 text-center text-sm text-muted-foreground">아직 기록된 정산이 없습니다.</p>
              ) : (
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="w-8" /><TableHead>정산 기준일</TableHead><TableHead>입금 마감일</TableHead><TableHead>대상</TableHead>
                        <TableHead className="text-right">건수</TableHead><TableHead className="text-right">금액</TableHead>
                        <TableHead>메모</TableHead><TableHead>기록</TableHead><TableHead className="w-24" />
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {history.map((s) => {
                        const open = openId === s.id;
                        return (
                          <Fragment key={s.id}>
                            <TableRow className="cursor-pointer" onClick={() => setOpenId(open ? null : s.id)}>
                              <TableCell>{open ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}</TableCell>
                              <TableCell className="whitespace-nowrap font-medium tabular-nums">{s.settlement_date}</TableCell>
                              <TableCell className="whitespace-nowrap tabular-nums">{s.cutoff_date}</TableCell>
                              <TableCell className="whitespace-nowrap text-xs text-muted-foreground">{SCOPE_LABEL[s.scope as SettlementScope] || s.scope}</TableCell>
                              <TableCell className="text-right tabular-nums">{s.item_count}</TableCell>
                              <TableCell className="text-right font-medium tabular-nums">{won(s.total_amount)}</TableCell>
                              <TableCell className="text-muted-foreground">{s.note || '-'}</TableCell>
                              <TableCell className="whitespace-nowrap text-xs text-muted-foreground">{s.created_by_name || '-'} · {seoulDate(s.created_at)}</TableCell>
                              <TableCell onClick={(e) => e.stopPropagation()}>
                                <div className="flex justify-end gap-1">
                                  <Button size="icon" variant="ghost" className="h-7 w-7" aria-label="이 정산 엑셀 저장"
                                    onClick={() => exportHistory([s], `교재비정산_${s.teacher_name}_${s.settlement_date}.xlsx`)}>
                                    <Download className="h-3.5 w-3.5" />
                                  </Button>
                                  <Button size="icon" variant="ghost" className="h-7 w-7 text-destructive" aria-label="정산 취소" onClick={() => setDeleteTarget(s)}>
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </Button>
                                </div>
                              </TableCell>
                            </TableRow>
                            {open && (
                              <TableRow>
                                <TableCell />
                                <TableCell colSpan={8} className="bg-muted/30">
                                  <ul className="space-y-1 text-sm">
                                    {itemsOf(s.id).map((i) => (
                                      <li key={i.id} className="flex flex-wrap gap-x-3">
                                        <span className="tabular-nums text-muted-foreground">{i.paid_at ? seoulDate(i.paid_at) : '-'}</span>
                                        <span className="font-medium">{i.student_name}</span>
                                        <span className="text-muted-foreground">{i.textbook_name}{i.quantity > 1 ? ` × ${i.quantity}` : ''}</span>
                                        <span className="tabular-nums">{won(i.amount)}</span>
                                      </li>
                                    ))}
                                  </ul>
                                </TableCell>
                              </TableRow>
                            )}
                          </Fragment>
                        );
                      })}
                    </TableBody>
                  </Table>
                </div>
              )}
            </CardContent>
          </Card>
        </>
      )}

      <AlertDialog open={!!deleteTarget} onOpenChange={(o) => !o && setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>이 정산 기록을 취소할까요?</AlertDialogTitle>
            <AlertDialogDescription>
              {deleteTarget && `${deleteTarget.settlement_date} 정산 ${deleteTarget.item_count}건 · ${won(deleteTarget.total_amount)} 기록이 지워지고, 포함된 입금은 다시 정산 대상이 됩니다. 교재비 수납 내역은 바뀌지 않습니다.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>닫기</AlertDialogCancel>
            <AlertDialogAction disabled={remove.isPending} onClick={(e) => { e.preventDefault(); if (deleteTarget) remove.mutate(deleteTarget.id); }}>
              정산 취소
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

export default function TextbookSettlementPage() {
  return (
    <ProtectedRoute allowedRoles={['admin']}>
      <TextbookSettlement />
    </ProtectedRoute>
  );
}

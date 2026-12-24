// COURSE-APPLY-ROSTER-V1: 수업별 명단 카드와 아이별 표.
import { useState } from 'react';
import { toast } from 'sonner';
import { Copy } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import type { CourseApplication } from '@/lib/courseApplications';
import type { ApplicationInfo } from '@/lib/courseGroups';
import { rosterCopyText, type RosterClass, type RosterGrade, type StudentRosterRow } from '@/lib/courseRoster';
import { CourseApplicationDetail, type StudentRow } from './CourseApplicationDetail';

const won = (n: number | null | undefined) => (n === null || n === undefined ? '-' : `${n.toLocaleString('ko-KR')}원`);
const KIND_LABEL: Record<RosterClass['kind'], string> = { regular: '정규', special: '특강', mate: '러닝메이트' };

async function copyRoster(c: RosterClass) {
  try {
    await navigator.clipboard.writeText(rosterCopyText(c));
    toast.success(`${c.name} 명단을 복사했어요`);
  } catch {
    toast.error('복사하지 못했어요. 브라우저에서 복사를 허용해 주세요.');
  }
}

function Flags({ info }: { info?: ApplicationInfo }) {
  return (
    <>
      {info?.needsIdentityCheck && <Badge variant="outline" className="ml-1 border-amber-500/40 px-1.5 py-0 text-[11px] text-amber-300">동일인 확인 필요</Badge>}
      {info?.diff && <Badge variant="outline" className="ml-1 border-amber-500/40 px-1.5 py-0 text-[11px] text-amber-300">학생 신청과 다름</Badge>}
    </>
  );
}

export function CourseRosterView({ grades, rows, info, students, saving, onPatch, onEdit }: {
  grades: RosterGrade[]; rows: StudentRosterRow[]; info: Map<string, ApplicationInfo>; students: StudentRow[]; saving: boolean;
  onEdit?: (app: CourseApplication) => void;
  onPatch: (id: string, patch: Partial<CourseApplication>, done: string) => void;
}) {
  // 어느 카드에서 누구를 펼쳤는지 (같은 아이가 여러 카드에 있어도 누른 카드만 펼친다)
  const [open, setOpen] = useState<{ classKey: string; appId: string } | null>(null);

  if (!grades.length) {
    return <Card><CardContent className="p-8 text-center text-sm text-muted-foreground">명단에 넣을 신청이 없어요. 취소한 신청은 명단에서 빠져요.</CardContent></Card>;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
        <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-muted-foreground/60" />접수</span>
        <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-emerald-400" />확인</span>
        <span>이름을 누르면 신청서가 펼쳐져요. 같은 재원생으로 연결된 신청은 학부모 신청(없으면 가장 늦은 신청) 한 건만 넣었어요. 이름만 같은 신청은 합치지 않아요.</span>
      </div>

      {grades.map((g) => (
        <section key={g.grade} aria-label={`${g.grade} 수업별 명단`} className="space-y-2">
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <h2 className="text-base font-semibold">{g.grade}</h2>
            {(g.math.one > 0 || g.math.two > 0) && (
              <span className="text-sm text-muted-foreground" data-testid={`math-summary-${g.grade}`}>수학 1과목 신청 {g.math.one}명 · 2과목 신청 {g.math.two}명</span>
            )}
          </div>
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {g.classes.map((c) => {
              const opened = open?.classKey === c.key ? c.students.find((s) => s.id === open.appId) : undefined;
              return (
                <Card key={c.key} className={opened ? 'col-span-full' : ''} data-testid={`roster-class-${c.key}`}>
                  <CardContent className="space-y-3 p-4">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <h3 className="font-medium">{c.name}</h3>
                          <Badge variant="outline" className="px-1.5 py-0 text-[11px] text-muted-foreground">{KIND_LABEL[c.kind]}</Badge>
                        </div>
                        {c.time && <div className="mt-0.5 text-xs text-muted-foreground">{c.time}</div>}
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <span className="whitespace-nowrap text-sm font-semibold tabular-nums">{c.students.length}명</span>
                        <Button size="sm" variant="outline" className="h-7 gap-1 px-2" aria-label={`${c.name} 명단 복사`} onClick={() => copyRoster(c)}>
                          <Copy className="h-3.5 w-3.5" />명단 복사
                        </Button>
                      </div>
                    </div>
                    <ul className="flex flex-wrap gap-1.5">
                      {c.students.map((s) => {
                        const isOpen = opened?.id === s.id;
                        return (
                          <li key={s.id}>
                            <button type="button" aria-expanded={isOpen} title={`${s.status} · ${s.phone}`}
                              onClick={() => setOpen(isOpen ? null : { classKey: c.key, appId: s.id })}
                              className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-sm transition-colors hover:bg-muted/60 ${isOpen ? 'border-primary/60 bg-primary/10' : 'border-border'}`}>
                              <span aria-hidden className={`h-2 w-2 rounded-full ${s.status === '확인' ? 'bg-emerald-400' : 'bg-muted-foreground/60'}`} />
                              {s.student_name}
                              <span className="sr-only">({s.status})</span>
                              <Flags info={info.get(s.id)} />
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                    {opened && (
                      <div className="rounded-md border border-border bg-muted/20">
                        <CourseApplicationDetail key={opened.id + (opened.admin_note || '')} app={opened} info={info.get(opened.id)} students={students} saving={saving}
                          onEdit={onEdit ? () => onEdit(opened) : undefined} onPatch={(p, done) => onPatch(opened.id, p, done)} />
                      </div>
                    )}
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </section>
      ))}

      <section aria-label="아이별 보기" className="space-y-2">
        <h2 className="text-base font-semibold">아이별 보기 <span className="text-sm font-normal text-muted-foreground">{rows.length}명</span></h2>
        <Card>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>학년</TableHead><TableHead>이름</TableHead><TableHead>수학</TableHead><TableHead>영어</TableHead><TableHead>국어</TableHead>
                  <TableHead className="whitespace-nowrap">과학/탐구</TableHead><TableHead>특강</TableHead><TableHead className="whitespace-nowrap">러닝메이트</TableHead>
                  <TableHead className="whitespace-nowrap text-right">한 달 수강료</TableHead><TableHead className="whitespace-nowrap text-right">특강비 합계</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((r) => (
                  <TableRow key={r.app.id}>
                    <TableCell className="whitespace-nowrap">{r.app.grade}</TableCell>
                    <TableCell className="whitespace-nowrap font-medium">{r.app.student_name}<Flags info={info.get(r.app.id)} /></TableCell>
                    <TableCell>{r.math || '-'}</TableCell><TableCell>{r.eng || '-'}</TableCell><TableCell>{r.kor || '-'}</TableCell>
                    <TableCell>{r.sci || '-'}</TableCell><TableCell>{r.special || '-'}</TableCell><TableCell>{r.runningMate ? '신청' : '-'}</TableCell>
                    <TableCell className="whitespace-nowrap text-right tabular-nums">{won(r.app.monthly_total)}</TableCell>
                    <TableCell className="whitespace-nowrap text-right tabular-nums">{won(r.app.special_total)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </section>
    </div>
  );
}

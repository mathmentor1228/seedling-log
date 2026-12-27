// COURSE-APPLY-V1: 신청서 한 건의 펼침 내용 (신청서 보기와 수업별 명단이 같이 쓴다).
import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { Copy, Link2, Unlink } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { regularLabel, sameStudentName, type CourseApplication } from '@/lib/courseApplications';
import type { ApplicationInfo } from '@/lib/courseGroups';

export type StudentRow = { id: string; name: string; school: string | null; grade: string | null; enrollment_status: string | null; parent_name?: string | null; parent_phone?: string | null; student_phone?: string | null; phone?: string | null };
export type PatchFn = (patch: Partial<CourseApplication>, done: string) => void;

const won = (n: number | null | undefined) => (n === null || n === undefined ? '-' : `${n.toLocaleString('ko-KR')}원`);

export function CourseApplicationDetail({ app, info, students, onPatch, saving, onEdit }: {
  onEdit?: () => void; app: CourseApplication; info?: ApplicationInfo; students: StudentRow[];
  onPatch: (patch: Partial<CourseApplication>, done: string) => void; saving: boolean;
}) {
  const [note, setNote] = useState(app.admin_note || '');
  const [linking, setLinking] = useState(false);
  const [q, setQ] = useState('');
  const linked = students.find((s) => s.id === app.student_id);
  const candidates = useMemo(() => {
    const same = students.filter((s) => sameStudentName(app.student_name, s.name));
    const query = q.replace(/\s+/g, '');
    const others = query ? students.filter((s) => !same.includes(s) && s.name.replace(/\s+/g, '').includes(query)).slice(0, 12) : [];
    return { same, others };
  }, [students, app.student_name, q]);

  const studentButton = (s: StudentRow, same: boolean) => (
    <Button key={s.id} size="sm" variant={same ? 'default' : 'outline'} disabled={saving}
      onClick={() => { onPatch({ student_id: s.id }, `${s.name} 학생과 연결했어요`); setLinking(false); }}>
      {s.name}<span className="ml-1 text-xs opacity-70">{[s.school, s.grade, s.enrollment_status].filter(Boolean).join(' · ')}</span>
    </Button>
  );

  const copyMessage = async () => {
    try {
      await navigator.clipboard.writeText(info!.diff!.message);
      toast.success('확인 문구를 복사했어요');
    } catch {
      toast.error('복사하지 못했어요. 브라우저에서 복사를 허용해 주세요.');
    }
  };

  return (
    <div className="grid gap-4 p-4 md:grid-cols-2">
      {(info?.needsIdentityCheck || info?.role === 'superseded' || (info?.role === 'basis' && info.groupSize > 1) || info?.diff) && (
        <div className="space-y-3 md:col-span-2">
          {info.needsIdentityCheck && (
            <div className="rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-sm" data-testid="identity-check-note">
              <div className="font-medium text-amber-300">동일인 확인 필요</div>
              <p className="mt-1 text-muted-foreground">
                같은 이름의 신청이 또 있지만 같은 학생인지 확인되지 않아 합치지 않고 각각 보존했어요.
                확인된 재원생이라면 아래 '재원생과 연결'로 두 건 모두 같은 학생에게 연결해 주세요.
                재원생이 아니라면 자동으로 등록하거나 합치지 않으니, 두 건을 따로 확인해 주세요.
              </p>
            </div>
          )}
          {info.role === 'superseded' && (
            <div className="rounded-md border border-border bg-background/40 p-3 text-sm text-muted-foreground" data-testid="superseded-note">
              같은 재원생으로 연결된 다른 신청이 집계·명단 기준이에요. 이 신청은 원본 그대로 보존하고 집계에서만 뺐어요.
            </div>
          )}
          {info.role === 'basis' && info.groupSize > 1 && (
            <div className="rounded-md border border-primary/30 bg-primary/5 p-3 text-sm text-muted-foreground" data-testid="basis-note">
              같은 재원생으로 연결된 신청 {info.groupSize}건 중 이 신청이 집계·명단 기준이에요{app.applicant === '학부모' ? ' (가장 최근 학부모 신청)' : ' (학부모 신청이 없어 가장 최근 신청)'}.
            </div>
          )}
          {info.diff && (
            <div className="space-y-2 rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-sm" data-testid="parent-student-diff">
              <div className="font-medium text-amber-300">학생 신청과 다른 점</div>
              <ul className="space-y-1">
                {info.diff.items.map((d) => (
                  <li key={d.label}>
                    <span className="font-medium">{d.label}</span>
                    <span className="text-muted-foreground"> · 학부모 </span>{d.parent}
                    <span className="text-muted-foreground"> / 학생 </span>{d.student}
                  </li>
                ))}
              </ul>
              <div className="text-xs font-medium text-muted-foreground">학부모님께 확인할 문구</div>
              <p className="rounded-md border border-border bg-background/60 p-2" data-testid="parent-confirm-message">{info.diff.message}</p>
              <div className="flex flex-wrap items-center gap-2">
                <Button size="sm" variant="outline" className="gap-1" onClick={copyMessage}><Copy className="h-3.5 w-3.5" />문구 복사</Button>
                <span className="text-xs text-muted-foreground">자동으로 보내거나 신청을 고치지 않아요. 복사해서 직접 전달해 주세요.</span>
              </div>
            </div>
          )}
        </div>
      )}
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2"><div className="text-xs font-medium text-muted-foreground">신청 내용 전문</div>{onEdit && <Button size="sm" variant="outline" disabled={saving} onClick={onEdit}>내용 수정</Button>}</div>
        <pre className="max-h-80 overflow-auto whitespace-pre-wrap rounded-md border border-border bg-background/60 p-3 text-sm font-sans">{app.summary_text}</pre>
        <div className="text-xs text-muted-foreground">
          신청자 {app.applicant || '미기재'} · 형제 할인 {app.sibling ? '체크' : '없음'} · 특강비 합계 {won(app.special_total)}
        </div>
      </div>
      {app.original_submission && <details className="md:col-span-2 rounded-md border p-3"><summary className="cursor-pointer text-sm font-medium">수정 전 최초 원본 보기</summary><div className="mt-2 text-sm">{app.original_submission.student_name} · {app.original_submission.grade} · {app.original_submission.phone}</div><div className="mt-2 space-y-1 text-sm text-muted-foreground">
          <div>신청자: {app.original_submission.applicant || '미기재'}</div>
          <div>정규 수업: {(app.original_submission.regular || []).map(r => `${regularLabel(r)}${r.time ? ` · ${r.time}` : ''}${r.price !== null ? ` · ${won(r.price)}` : ''}`).join(' / ') || '없음'}</div>
          <div>특강: {(app.original_submission.special || []).map(r => `${r.name} · ${won(r.price)}`).join(' / ') || '없음'}</div>
          <div>러닝메이트: {app.original_submission.running_mate ? '신청' : '없음'} · 형제 할인: {app.original_submission.sibling ? '체크' : '없음'}</div>
          <div>한 달 수강료: {won(app.original_submission.monthly_total)} · 특강비 합계: {won(app.original_submission.special_total)}</div>
        </div><pre className="mt-2 whitespace-pre-wrap text-sm font-sans">{app.original_submission.summary_text}</pre></details>}
      <div className="space-y-3">
        <div className="space-y-1.5">
          <label htmlFor={`note-${app.id}`} className="text-xs font-medium text-muted-foreground">원장 메모</label>
          <Textarea id={`note-${app.id}`} value={note} onChange={(e) => setNote(e.target.value)} rows={3} maxLength={2000} placeholder="통화 내용, 확인할 점 등을 적어 두세요" />
          <Button size="sm" variant="outline" disabled={saving || note === (app.admin_note || '')}
            onClick={() => onPatch({ admin_note: note.trim() || null }, '메모를 저장했어요')}>메모 저장</Button>
        </div>
        <div className="flex flex-wrap gap-2">
          {app.status !== '확인' && <Button size="sm" disabled={saving} onClick={() => onPatch({ status: '확인' }, '확인으로 바꿨어요')}>확인으로 바꾸기</Button>}
          {app.status !== '취소' && <Button size="sm" variant="outline" disabled={saving} onClick={() => onPatch({ status: '취소' }, '취소로 바꿨어요')}>취소로 바꾸기</Button>}
          {app.status !== '접수' && <Button size="sm" variant="ghost" disabled={saving} onClick={() => onPatch({ status: '접수' }, '접수로 되돌렸어요')}>접수로 되돌리기</Button>}
          <Button size="sm" variant="outline" className="gap-1" onClick={() => setLinking((v) => !v)}><Link2 className="h-3.5 w-3.5" />재원생과 연결</Button>
        </div>
        {linked && (
          <div className="flex items-center gap-2 text-sm">
            <Badge variant="outline">연결됨</Badge>
            <span>{linked.name} <span className="text-muted-foreground">{[linked.school, linked.grade, linked.enrollment_status].filter(Boolean).join(' · ')}</span></span>
            <Button size="sm" variant="ghost" className="h-7 gap-1 px-2" disabled={saving} onClick={() => onPatch({ student_id: null }, '연결을 풀었어요')}><Unlink className="h-3.5 w-3.5" />연결 풀기</Button>
          </div>
        )}
        {linking && (
          <div className="space-y-2 rounded-md border border-border p-3">
            <div className="text-xs text-muted-foreground">이름이 같은 재원생</div>
            <div className="flex flex-wrap gap-2">
              {candidates.same.length ? candidates.same.map((s) => studentButton(s, true)) : <span className="text-sm text-muted-foreground">이름이 같은 재원생이 없어요.</span>}
            </div>
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="다른 이름으로 찾기" aria-label="재원생 이름으로 찾기" className="h-8" />
            {candidates.others.length > 0 && <div className="flex flex-wrap gap-2">{candidates.others.map((s) => studentButton(s, false))}</div>}
          </div>
        )}
      </div>
    </div>
  );
}

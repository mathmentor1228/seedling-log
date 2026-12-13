// EXAM-RETRO-NO-PAPER-V1 (요청 #43): 돌아보기 여는 방법 고르기 — 시험지 올리기(추천) · 틀린 문제만 찍기 · 총평만 남기기.
//   과목과 시험을 고른 뒤 하나를 누른다. 시험지 올리기는 기존 방식 그대로(사진은 1800px·75%로 줄여 올린다).
import { useMemo, useRef, useState } from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { ClipboardCheck, FileText, Loader2, Send, Upload } from 'lucide-react';
import { cn } from '@/lib/utils';
import { toast } from 'sonner';
import { studentApi, fileToBase64 } from '@/lib/studentApi';
import { examPaperSelection, prepareExamPaperUpload } from '@/lib/examPaperUpload';
import { isCounselSubject, type ReviewMethod } from '@/lib/examRetro';
import { METHOD_BUTTON, NoPaperConfirm } from './NoPaperSteps';

function examOptions() {
  const now = new Date();
  const y = now.getFullYear();
  const m = now.getMonth() + 1;
  const all = [
    { key: `${y}-2-b`, label: `${y}년 2학기 기말`, year: y, semester: '2' as const, kind: 'b' as const },
    { key: `${y}-2-a`, label: `${y}년 2학기 중간`, year: y, semester: '2' as const, kind: 'a' as const },
    { key: `${y}-1-b`, label: `${y}년 1학기 기말`, year: y, semester: '1' as const, kind: 'b' as const },
    { key: `${y}-1-a`, label: `${y}년 1학기 중간`, year: y, semester: '1' as const, kind: 'a' as const },
  ];
  // 지금 시기에 맞는 시험을 기본으로
  const def = m >= 11 || m <= 1 ? `${y}-2-b` : m >= 8 ? `${y}-2-a` : m >= 6 ? `${y}-1-b` : `${y}-1-a`;
  return { all, def };
}

export function StartReviewCard({ onDone, onStarted }: { onDone: () => void; onStarted: (resultId: string) => void }) {
  const { all, def } = useMemo(examOptions, []);
  const [subject, setSubject] = useState<string>('');
  const [examKey, setExamKey] = useState<string>(def);
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<Exclude<ReviewMethod, 'paper'> | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const ex = all.find(e => e.key === examKey);
  const noPaperOk = isCounselSubject(subject);

  function pickPaper() {
    setPending(null);
    if (!subject) { toast.error('과목을 먼저 골라 주세요'); return; }
    inputRef.current?.click();
  }

  async function submitPaper() {
    if (!subject) { toast.error('과목을 골라 주세요'); return; }
    if (files.length === 0) { toast.error('시험지 사진이나 PDF를 골라 주세요'); return; }
    if (!ex) return;
    setBusy(true);
    let ok = 0; let resultId: string | null = null;
    for (const f of files) {
      try {
        const prepared = await prepareExamPaperUpload(f);
        if (prepared.size > 12 * 1024 * 1024) { toast.error(`${f.name}은 12MB가 넘어요`); continue; }
        const content = await fileToBase64(prepared);
        const ext = (prepared.name.split('.').pop() || (prepared.type === 'application/pdf' ? 'pdf' : 'jpg')).replace(/[^a-zA-Z0-9]/g, '').slice(0, 8);
        const { data, error } = await studentApi.uploadExamPaper({ subject, exam_year: ex.year, semester: ex.semester, exam_kind: ex.kind, content, content_type: prepared.type || 'image/jpeg', ext });
        if (error) { toast.error(`${f.name}: ${error === 'FILE_TOO_LARGE' ? '파일이 너무 커요' : error}`); continue; }
        ok++; resultId = data?.result_id || resultId;
      } catch (error) { toast.error(error instanceof Error ? error.message : `${f.name}을 올리지 못했어요`); }
    }
    setBusy(false);
    if (ok > 0) {
      toast.success(`${ex.label} ${subject} 시험지 ${ok}장 제출했어요`);
      setFiles([]); if (inputRef.current) inputRef.current.value = '';
      if (resultId && noPaperOk) onStarted(resultId); else onDone();
    }
  }

  async function startWithout(method: Exclude<ReviewMethod, 'paper'>) {
    if (!ex) return;
    setBusy(true);
    const { data, error } = await studentApi.startExamReview({ method, subject, exam_year: ex.year, semester: ex.semester, exam_kind: ex.kind });
    setBusy(false);
    if (error || !data?.result_id) { toast.error(error || '시작하지 못했어요. 다시 시도해 주세요'); return; }
    setPending(null);
    if (data.existing) toast.message('이미 시작한 돌아보기를 열었어요. 방법은 2단계에서 바꿀 수 있어요');
    onStarted(data.result_id);
  }

  return (
    <Card className="border-primary/40">
      <CardContent className="space-y-3 p-4">
        <p className="flex items-center gap-2 font-semibold"><ClipboardCheck className="h-4 w-4 text-primary" />돌아보기 시작하기</p>
        <p className="rounded-lg bg-primary/10 px-3 py-2 text-xs text-primary">시험지를 올려야 가장 정확한 피드백을 받을 수 있어요. 어떤 문제를 왜 틀렸는지 원장 선생님이 직접 보고 상담해요.</p>
        <div className="space-y-1.5">
          <p className="text-xs text-muted-foreground">① 과목</p>
          <div className="grid grid-cols-4 gap-1.5">
            {['수학', '영어', '국어', '과학'].map(s => (
              <button key={s} type="button" aria-pressed={subject === s} onClick={() => { setSubject(s); setPending(null); }}
                className={cn('h-9 rounded-md border text-sm', subject === s ? 'border-primary bg-primary font-semibold text-primary-foreground' : 'bg-background')}>{s}</button>
            ))}
          </div>
        </div>
        <div className="space-y-1.5">
          <p className="text-xs text-muted-foreground">② 어느 시험</p>
          <div className="grid grid-cols-2 gap-1.5">
            {all.map(e => (
              <button key={e.key} type="button" aria-pressed={examKey === e.key} onClick={() => setExamKey(e.key)}
                className={cn('h-9 rounded-md border text-xs', examKey === e.key ? 'border-primary bg-primary/10 font-semibold text-primary' : 'bg-background')}>{e.label}</button>
            ))}
          </div>
        </div>

        <div className="space-y-1.5">
          <p className="text-xs text-muted-foreground">③ 방법</p>
          <input ref={inputRef} type="file" accept="application/pdf,image/*" multiple className="hidden" disabled={busy} aria-label="시험지 사진·PDF 고르기"
            onChange={e => { try { setFiles(examPaperSelection(e.target.files || [])); } catch (error) { toast.error((error as Error).message); e.target.value = ''; } }} />
          <Button type="button" className="h-12 w-full justify-start gap-2 text-base" disabled={busy} onClick={pickPaper}>
            <Upload className="h-5 w-5" />{METHOD_BUTTON.paper}
            <span className="ml-auto rounded-full bg-primary-foreground/20 px-2 py-0.5 text-[11px] font-semibold">추천</span>
          </Button>
          {files.length > 0 && (
            <div className="flex items-center gap-2 rounded-lg border px-3 py-2">
              <FileText className="h-4 w-4 shrink-0 text-primary" /><span className="text-xs">{files.length}개 골랐어요 (사진·PDF)</span>
              <Button type="button" size="sm" className="ml-auto h-8" disabled={busy || !subject} onClick={submitPaper}>
                {busy ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Send className="mr-1 h-4 w-4" />}제출하기
              </Button>
            </div>
          )}
        </div>

        {noPaperOk && (
          <div className="space-y-1.5 border-t pt-3">
            <p className="text-xs font-medium text-muted-foreground">시험지가 없나요?</p>
            <p className="text-[11px] text-muted-foreground">시험지를 못 찍어 두었다면 틀린 문제만 찍어도 되고, 그것도 어려우면 총평으로 적어도 상담을 신청할 수 있어요.</p>
            <div className="grid gap-1.5 sm:grid-cols-2">
              {(['wrong_photos', 'summary'] as const).map(m => (
                <Button key={m} type="button" variant="outline" size="sm" className={cn('h-9 text-xs font-normal', pending === m && 'border-amber-400')} disabled={busy} onClick={() => setPending(m)}>{METHOD_BUTTON[m]}</Button>
              ))}
            </div>
            {pending && <NoPaperConfirm busy={busy} onPaper={pickPaper} onConfirm={() => void startWithout(pending)} />}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

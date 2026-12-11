// EXAM-RETRO-NO-PAPER-V1 (요청 #43): 시험지가 없는 학생의 2단계 — 틀린 문제만 찍기, 총평만 남기기. 방법 고르기와 확인 문구.
import { useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Camera, Loader2, Trash2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { toast } from 'sonner';
import { studentApi, fileToBase64 } from '@/lib/studentApi';
import { prepareExamPaperUpload } from '@/lib/examPaperUpload';
import { NO_PAPER_CONFIRM, SUMMARY_MAX, SUMMARY_MIN, WRONG_PHOTO_MAX, type ReviewMethod } from '@/lib/examRetro';

export type Tag = { subject: string; code: string; label: string; sort_order: number };
export type WrongPhoto = { id: string; url: string | null; item_number: number | null; reason: string | null; memo: string | null };
export type PhotoEdit = { item_number: string; reason: string | null; memo: string };
export type SummaryDraft = { text: string; reasons: string[]; count: string };

export const METHOD_BUTTON: Record<ReviewMethod, string> = { paper: '시험지를 올릴게요', wrong_photos: '틀린 문제만 찍어 올릴게요', summary: '사진이 없어요. 총평으로 적을게요' };
const METHOD_SHORT: Record<ReviewMethod, string> = { paper: '시험지 전체', wrong_photos: '틀린 문제만 찍기', summary: '총평만 남기기' };

/** "시험지가 정말 없나요?" 확인. 대화창 안에서도 쓰도록 겹치는 창 대신 그 자리에 펼친다. */
export function NoPaperConfirm({ extra, busy, onPaper, onConfirm }: { extra?: string | null; busy?: boolean; onPaper: () => void; onConfirm: () => void }) {
  return (
    <div role="alertdialog" aria-label="시험지 확인" className="space-y-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900">
      <p>{NO_PAPER_CONFIRM}</p>
      {extra && <p className="font-semibold">{extra}</p>}
      <div className="flex flex-wrap gap-2">
        <Button type="button" size="sm" className="h-8" disabled={busy} onClick={onPaper}>시험지를 올릴게요</Button>
        <Button type="button" size="sm" variant="outline" className="h-8 bg-white" disabled={busy} onClick={onConfirm}>{busy && <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />}없어요. 이 방법으로 할게요</Button>
      </div>
    </div>
  );
}

/** 2단계 안에서 방법 바꾸기 */
export function MethodSwitch({ value, disabled, onPick }: { value: ReviewMethod; disabled?: boolean; onPick: (m: ReviewMethod) => void }) {
  return (
    <div className="grid grid-cols-3 gap-1 text-[11px]" role="group" aria-label="돌아보기 방법">
      {(['paper', 'wrong_photos', 'summary'] as const).map(m => (
        <button key={m} type="button" disabled={disabled} aria-pressed={value === m} onClick={() => value !== m && onPick(m)}
          className={cn('rounded-md border py-1.5', value === m ? 'border-primary bg-primary/10 font-semibold text-primary' : 'text-muted-foreground', disabled && 'opacity-80')}>{METHOD_SHORT[m]}</button>
      ))}
    </div>
  );
}

function ReasonChips({ tags, selected, onToggle, label }: { tags: Tag[]; selected: (code: string) => boolean; onToggle: (code: string) => void; label: string }) {
  return (
    <div className="flex flex-wrap gap-1.5" role="group" aria-label={label}>
      {tags.map(t => (
        <button key={t.code} type="button" aria-pressed={selected(t.code)} onClick={() => onToggle(t.code)}
          className={cn('rounded-full border px-2.5 py-1 text-xs', selected(t.code) ? 'border-amber-500 bg-amber-500 text-white' : 'bg-background')}>{t.label}</button>
      ))}
    </div>
  );
}

/** 방법 2. 틀린 문제를 한 장씩 찍어 올리고 사진마다 번호(선택)·이유(필수)·메모(선택) */
export function WrongPhotosStep({ resultId, photos, edits, onEdit, noWrong, onNoWrong, tags, locked, onChanged }: {
  resultId: string; photos: WrongPhoto[]; edits: Map<string, PhotoEdit>; onEdit: (id: string, patch: Partial<PhotoEdit>) => void;
  noWrong: boolean; onNoWrong: (v: boolean) => void; tags: Tag[]; locked: boolean; onChanged: () => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const left = WRONG_PHOTO_MAX - photos.length;
  const tagLabel = (code: string | null) => tags.find(t => t.code === code)?.label || '이유 없음';

  async function upload(files: FileList | null) {
    if (!files?.length || locked) return;
    const list = Array.from(files);
    if (list.length > left) toast.error(`틀린 문제 사진은 ${WRONG_PHOTO_MAX}장까지예요. 앞의 ${left}장만 올려요`);
    setBusy(true);
    let ok = 0;
    for (const f of list.slice(0, left)) {
      try {
        if (f.type === 'application/pdf' || /\.pdf$/i.test(f.name)) { toast.error(`${f.name}: 사진만 올릴 수 있어요`); continue; }
        const prepared = await prepareExamPaperUpload(f);
        const content = await fileToBase64(prepared);
        const ext = (prepared.name.split('.').pop() || 'jpg').replace(/[^a-zA-Z0-9]/g, '').slice(0, 8);
        const { error } = await studentApi.uploadWrongItemPhoto({ result_id: resultId, content, content_type: prepared.type || 'image/jpeg', ext });
        if (error) { toast.error(`${f.name}: ${error === 'FILE_TOO_LARGE' ? '파일이 너무 커요' : error}`); continue; }
        ok++;
      } catch (e) { toast.error(e instanceof Error ? e.message : `${f.name}을 올리지 못했어요`); }
    }
    setBusy(false);
    if (inputRef.current) inputRef.current.value = '';
    if (ok > 0) { toast.success(`틀린 문제 사진 ${ok}장 올렸어요. 사진마다 이유를 골라요`); onNoWrong(false); onChanged(); }
  }
  async function remove(id: string) {
    if (!confirm('이 사진을 지울까요?')) return;
    const { error } = await studentApi.deleteWrongItemPhoto(id);
    if (error) { toast.error(error); return; }
    toast.success('지웠어요'); onChanged();
  }

  return (
    <section className="space-y-2">
      <div className="flex items-center gap-2">
        <span className="font-semibold">틀린 문제 사진</span>
        <span className="ml-auto text-xs"><b className="text-red-600">{photos.length}</b> / {WRONG_PHOTO_MAX}장</span>
      </div>
      {!locked && <p className="text-[11px] text-muted-foreground">시험지가 아니어도 돼요. 틀렸던 문제와 비슷한 문제나 다시 푼 풀이를 찍어도 좋아요.</p>}
      {!locked && (
        <div className="flex flex-wrap items-center gap-2">
          <input ref={inputRef} type="file" accept="image/*" multiple className="hidden" aria-label="틀린 문제 사진 고르기" onChange={e => { void upload(e.target.files); }} />
          <Button type="button" size="sm" variant="outline" className="h-9" disabled={busy || left <= 0} onClick={() => inputRef.current?.click()}>
            {busy ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Camera className="mr-1 h-4 w-4" />}틀린 문제 찍어 올리기
          </Button>
          <span className="text-[11px] text-muted-foreground">한 번에 여러 장 가능</span>
          {photos.length === 0 && (
            <button type="button" aria-pressed={noWrong} onClick={() => onNoWrong(!noWrong)}
              className={cn('ml-auto rounded-full border px-3 py-1.5 text-xs', noWrong ? 'border-emerald-500 bg-emerald-500 text-white' : 'bg-background')}>틀린 문제 없음</button>
          )}
        </div>
      )}
      {photos.length === 0 && locked && <p className="text-xs text-muted-foreground">올린 사진이 없어요.</p>}
      <div className="space-y-2">
        {photos.map((p, i) => { const e = edits.get(p.id) || { item_number: p.item_number != null ? String(p.item_number) : '', reason: p.reason, memo: p.memo || '' }; return (
          <div key={p.id} className={cn('flex gap-2.5 rounded-lg border p-2.5', !e.reason && !locked && 'border-amber-300 bg-amber-50/40')}>
            {p.url
              ? <a href={p.url} target="_blank" rel="noreferrer" className="shrink-0" title="크게 보기"><img src={p.url} alt={`틀린 문제 사진 ${i + 1}`} className="h-20 w-20 rounded-md border object-cover" loading="lazy" /></a>
              : <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-md border text-[10px] text-muted-foreground">열 수 없음</div>}
            <div className="min-w-0 flex-1 space-y-1.5">
              {locked ? (
                <p className="text-xs">{e.item_number && <b className="mr-1.5 text-red-600">{e.item_number}번</b>}{tagLabel(e.reason)}{e.memo && <span className="text-muted-foreground"> · {e.memo}</span>}</p>
              ) : (<>
                <div className="flex items-center gap-2">
                  <Input type="number" inputMode="numeric" min={1} max={60} value={e.item_number} onChange={ev => onEdit(p.id, { item_number: ev.target.value })}
                    placeholder="번호(선택)" aria-label={`사진 ${i + 1} 문항 번호`} className="h-8 w-28 text-xs" />
                  <button type="button" onClick={() => remove(p.id)} className="ml-auto text-muted-foreground hover:text-red-600" aria-label={`사진 ${i + 1} 지우기`}><Trash2 className="h-4 w-4" /></button>
                </div>
                <ReasonChips tags={tags} label={`사진 ${i + 1} 틀린 이유`} selected={c => e.reason === c} onToggle={c => onEdit(p.id, { reason: e.reason === c ? null : c })} />
                <Input value={e.memo} onChange={ev => onEdit(p.id, { memo: ev.target.value })} placeholder="한 줄 더 (선택)" aria-label={`사진 ${i + 1} 메모`} className="h-8 text-xs" maxLength={200} />
              </>)}
            </div>
          </div>); })}
      </div>
    </section>
  );
}

/** 방법 3. 사진 없이 총평(필수) · 주로 틀린 이유(여러 개) · 대략 틀린 문항 수(선택) */
export function SummaryStep({ value, onChange, tags, locked }: { value: SummaryDraft; onChange: (v: SummaryDraft) => void; tags: Tag[]; locked: boolean }) {
  const len = value.text.trim().length;
  return (
    <section className="space-y-3">
      <div className="space-y-1.5">
        <label htmlFor="exam-summary" className="font-semibold">이번 시험 총평 <span className="text-red-600">*</span></label>
        <p className="text-[11px] text-muted-foreground">어떤 단원이나 유형에서 틀렸는지, 왜 틀렸다고 생각하는지 기억나는 대로 적어요.</p>
        {locked ? <p className="whitespace-pre-wrap rounded-lg bg-muted/50 px-3 py-2">{value.text || '적지 않았어요'}</p>
          : <Textarea id="exam-summary" value={value.text} onChange={e => onChange({ ...value, text: e.target.value })} rows={5} maxLength={SUMMARY_MAX} className="text-sm" />}
        {!locked && <p className={cn('text-right text-[11px]', len >= SUMMARY_MIN ? 'text-emerald-600' : 'text-muted-foreground')}>{len}자 / {SUMMARY_MIN}자 이상</p>}
      </div>
      <div className="space-y-1.5">
        <p className="text-xs font-medium">주로 틀린 이유 <span className="font-normal text-muted-foreground">여러 개 가능</span></p>
        {locked ? <p className="text-xs">{value.reasons.map(c => tags.find(t => t.code === c)?.label || c).join(', ') || '고르지 않았어요'}</p>
          : <ReasonChips tags={tags} label="주로 틀린 이유" selected={c => value.reasons.includes(c)} onToggle={c => onChange({ ...value, reasons: value.reasons.includes(c) ? value.reasons.filter(x => x !== c) : [...value.reasons, c] })} />}
      </div>
      <div className="flex items-center gap-2">
        <label htmlFor="exam-wrong-count" className="text-xs font-medium">틀린 문항 수 <span className="font-normal text-muted-foreground">선택 · 대략</span></label>
        {locked ? <span className="text-xs">{value.count ? `${value.count}개` : '적지 않았어요'}</span>
          : <Input id="exam-wrong-count" type="number" inputMode="numeric" min={0} max={60} value={value.count} onChange={e => onChange({ ...value, count: e.target.value })} className="h-8 w-24 text-xs" />}
      </div>
    </section>
  );
}

/** 세 방법 공통. 점수가 앱에 없는 아이만 자기 점수를 넣는다(선택). */
export function SelfScoreField({ value, onChange, locked }: { value: string; onChange: (v: string) => void; locked: boolean }) {
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-lg bg-muted/50 px-3 py-2">
      <label htmlFor="exam-self-score" className="text-xs font-medium">내 점수 <span className="font-normal text-muted-foreground">선택</span></label>
      {locked ? <span className="text-xs">{value ? `${value}점` : '적지 않았어요'}</span>
        : <Input id="exam-self-score" type="number" inputMode="decimal" min={0} max={100} step="0.1" value={value} onChange={e => onChange(e.target.value)} placeholder="예: 82" className="h-8 w-24 bg-background text-xs" />}
      <span className="text-[11px] text-muted-foreground">내가 넣은 점수로 표시돼요. 학교 점수가 올라오면 그 점수로 바뀌어요.</span>
    </div>
  );
}

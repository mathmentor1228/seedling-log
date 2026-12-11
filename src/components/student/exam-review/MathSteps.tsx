// EXAM-RETRO-COUNSEL-V1 (요청 #42): 수학 시험 돌아보기의 1단계(기본 회고)와 3단계(수업 방식 피드백). 고르는 문항 위주.
import { Textarea } from '@/components/ui/textarea';
import { CheckCircle2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { CLASS_FEEDBACK_OPTIONS, RETRO_OPTIONS, WISH_MAX, WORRY_MAX, WORRY_MIN, type ClassFeedback, type Retro } from '@/lib/examRetro';

export const COUNSEL_NOTICE = '고민과 앞으로의 방향을 제대로 적어야 상담이 진행돼요. 적은 내용을 원장 선생님이 미리 읽고 상담해요.';

export function StepHeader({ n, title, hint, done }: { n: number | string; title: string; hint?: string; done?: boolean }) {
  return (
    <div className="flex items-center gap-2">
      <span className={cn('inline-flex h-6 min-w-6 items-center justify-center rounded-full px-1.5 text-xs font-bold', done ? 'bg-emerald-500 text-white' : 'bg-primary/15 text-primary')}>
        {done ? <CheckCircle2 className="h-4 w-4" /> : n}
      </span>
      <span className="font-semibold">{title}</span>
      {hint && <span className="text-xs text-muted-foreground">{hint}</span>}
    </div>
  );
}

export function ChipGroup({ label, options, value, onChange, multi, disabled }: { label: string; options: readonly string[]; value: string | string[] | undefined; onChange: (v: string | string[]) => void; multi?: boolean; disabled?: boolean }) {
  const selected = (o: string) => (multi ? Array.isArray(value) && value.includes(o) : value === o);
  const toggle = (o: string) => {
    if (disabled) return;
    if (!multi) { onChange(o); return; }
    const cur = Array.isArray(value) ? value : [];
    onChange(cur.includes(o) ? cur.filter(x => x !== o) : [...cur, o]);
  };
  return (
    <div className="space-y-1.5" role="group" aria-label={label}>
      <p className="text-xs font-medium">{label}{multi && <span className="ml-1 font-normal text-muted-foreground">여러 개 가능</span>}</p>
      <div className="flex flex-wrap gap-1.5">
        {options.map(o => (
          <button key={o} type="button" disabled={disabled} aria-pressed={selected(o)} onClick={() => toggle(o)}
            className={cn('rounded-full border px-3 py-1.5 text-xs', selected(o) ? 'border-primary bg-primary text-primary-foreground font-semibold' : 'bg-background', disabled && 'opacity-80')}>{o}</button>
        ))}
      </div>
    </div>
  );
}

export function RetroStep({ value, onChange, disabled }: { value: Partial<Retro>; onChange: (v: Partial<Retro>) => void; disabled?: boolean }) {
  const set = <K extends keyof Retro>(k: K, v: Retro[K]) => onChange({ ...value, [k]: v });
  const len = (value.worry || '').trim().length;
  return (
    <div className="space-y-3">
      <ChipGroup label="목표와 비교하면" options={RETRO_OPTIONS.goal} value={value.goal} onChange={v => set('goal', v as string)} disabled={disabled} />
      <ChipGroup label="준비를 시작한 때" options={RETRO_OPTIONS.prep_start} value={value.prep_start} onChange={v => set('prep_start', v as string)} disabled={disabled} />
      <ChipGroup label="도움이 된 공부" options={RETRO_OPTIONS.helpful} value={value.helpful} onChange={v => set('helpful', v as string[])} multi disabled={disabled} />
      <ChipGroup label="가장 아쉬운 것" options={RETRO_OPTIONS.regret} value={value.regret} onChange={v => set('regret', v as string)} disabled={disabled} />
      <div className="space-y-1.5">
        <label htmlFor="retro-worry" className="text-xs font-medium">지금 가장 큰 고민 <span className="text-red-600">*</span></label>
        <p className="text-[11px] text-muted-foreground">수학 공부에서 지금 가장 막히는 것, 걱정되는 것을 구체적으로 적어요.</p>
        {disabled ? <p className="rounded-lg bg-muted/50 px-3 py-2 whitespace-pre-wrap">{value.worry || '적지 않았어요'}</p>
          : <Textarea id="retro-worry" value={value.worry || ''} onChange={e => set('worry', e.target.value)} rows={3} maxLength={WORRY_MAX} className="text-sm" />}
        {!disabled && <p className={cn('text-[11px] text-right', len >= WORRY_MIN ? 'text-emerald-600' : 'text-muted-foreground')}>{len}자 / {WORRY_MIN}자 이상</p>}
      </div>
    </div>
  );
}

export function ClassFeedbackStep({ value, onChange, disabled }: { value: Partial<ClassFeedback>; onChange: (v: Partial<ClassFeedback>) => void; disabled?: boolean }) {
  const set = <K extends keyof ClassFeedback>(k: K, v: ClassFeedback[K]) => onChange({ ...value, [k]: v });
  return (
    <div className="space-y-3">
      <p className="rounded-lg bg-muted/50 px-3 py-2 text-xs text-muted-foreground">솔직하게 적어도 괜찮아요. 수업을 더 좋게 만드는 데만 써요.</p>
      <ChipGroup label="수업 속도" options={CLASS_FEEDBACK_OPTIONS.pace} value={value.pace} onChange={v => set('pace', v as string)} disabled={disabled} />
      <ChipGroup label="숙제 양" options={CLASS_FEEDBACK_OPTIONS.homework} value={value.homework} onChange={v => set('homework', v as string)} disabled={disabled} />
      <ChipGroup label="시험에 도움이 된 수업" options={CLASS_FEEDBACK_OPTIONS.helpful} value={value.helpful} onChange={v => set('helpful', v as string[])} multi disabled={disabled} />
      <div className="space-y-1.5">
        <label htmlFor="feedback-wish" className="text-xs font-medium">다음 학기에 바뀌었으면 하는 것 <span className="font-normal text-muted-foreground">선택</span></label>
        {disabled ? (value.wish ? <p className="rounded-lg bg-muted/50 px-3 py-2 whitespace-pre-wrap">{value.wish}</p> : null)
          : <Textarea id="feedback-wish" value={value.wish || ''} onChange={e => set('wish', e.target.value)} rows={2} maxLength={WISH_MAX} className="text-sm" />}
      </div>
    </div>
  );
}

import { useId, useRef } from 'react';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { CUSTOM_REASON, RECEIPT_REASONS } from '@/lib/tuitionEvents';

// Required reason for every change to 수납 or to a billed amount; presets fill the box and stay editable.
export function ReasonField({ value, onChange, presets = RECEIPT_REASONS, label = '사유 (필수)' }: { value: string; onChange: (value: string) => void; presets?: string[]; label?: string }) {
  const id = useId();
  const box = useRef<HTMLTextAreaElement>(null);
  function pick(text: string) { onChange(text); box.current?.focus(); }
  return <div className="space-y-1.5">
    <Label htmlFor={id}>{label}</Label>
    <div className="flex flex-wrap gap-1" role="group" aria-label="사유 빠른 선택">
      {presets.map(p => <Button key={p} type="button" size="sm" variant={value === p ? 'secondary' : 'outline'} className="h-7 px-2 text-xs" onClick={() => pick(p)}>{p}</Button>)}
      <Button type="button" size="sm" variant="outline" className="h-7 px-2 text-xs" onClick={() => pick('')}>{CUSTOM_REASON}</Button>
    </div>
    <Textarea id={id} ref={box} required aria-required="true" rows={2} maxLength={300} value={value} onChange={e => onChange(e.target.value)} placeholder="나중에 봐도 알 수 있게 한두 줄로 적어 주세요" />
  </div>;
}

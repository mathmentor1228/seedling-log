import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { COURSE_GRADES, type CourseApplication, type CourseApplicationInput } from '@/lib/courseApplications';
import { applicationContent, validateAdminApplication } from '@/lib/courseApplicationEditor';

const blank = (): CourseApplicationInput => ({ student_name: '', phone: '', applicant: null, grade: '예비고1', regular: [], special: [], running_mate: false, sibling: false, monthly_total: null, special_total: null, summary_text: '' });
const amount = (s: string) => s === '' ? null : Number(s);
const subjects = [['math','수학'],['eng','영어'],['kor','국어'],['sci','과학'],['tam','탐구']] as const;

export function CourseApplicationEditor({ app, saving, onClose, onSave }: {
  app: CourseApplication | null; saving: boolean; onClose: () => void; onSave: (data: CourseApplicationInput) => Promise<void>;
}) {
  const [data, setData] = useState<CourseApplicationInput>(() => app ? applicationContent(app) : blank());
  const set = <K extends keyof CourseApplicationInput>(key: K, value: CourseApplicationInput[K]) => setData(d => ({ ...d, [key]: value }));
  const textField = (key: 'student_name' | 'phone' | 'summary_text', label: string, maxLength: number) => <label className="block space-y-1 text-sm">{label}{key === 'summary_text' ? <Textarea aria-label={label} rows={5} maxLength={maxLength} value={data[key]} onChange={e => set(key,e.target.value)} /> : <Input aria-label={label} maxLength={maxLength} value={data[key]} onChange={e => set(key,e.target.value)} />}</label>;
  return <Dialog open onOpenChange={open => { if (!open && !saving) onClose(); }}>
    <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
      <DialogHeader><DialogTitle>{app ? '신청 내용 수정' : '새 신청서 추가'}</DialogTitle><DialogDescription>{app ? '수정 전 최초 원본은 보존됩니다. 집계·명단에는 수정된 내용이 반영됩니다.' : '원장이 직접 등록한 신청서로 표시됩니다.'} 학생 등록과 실제 원비 청구는 바뀌지 않습니다.</DialogDescription></DialogHeader>
      <form className="space-y-4" onSubmit={async e => { e.preventDefault(); try { await onSave(validateAdminApplication(data)); } catch (error) { toast.error(error instanceof Error ? error.message : '저장하지 못했어요'); } }}>
        <fieldset disabled={saving} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">{textField('student_name','학생 이름',20)}{textField('phone','연락처',13)}
            <label className="space-y-1 text-sm">학년<Select value={data.grade} onValueChange={v => set('grade',v as CourseApplicationInput['grade'])}><SelectTrigger aria-label="신청 학년"><SelectValue /></SelectTrigger><SelectContent>{COURSE_GRADES.map(g => <SelectItem key={g} value={g}>{g}</SelectItem>)}</SelectContent></Select></label>
            <label className="space-y-1 text-sm">신청자<Select value={data.applicant || 'none'} onValueChange={v => set('applicant',v === 'none' ? null : v as '학생' | '학부모')}><SelectTrigger aria-label="신청자"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="none">미기재</SelectItem><SelectItem value="학생">학생</SelectItem><SelectItem value="학부모">학부모</SelectItem></SelectContent></Select></label>
          </div>
          <section className="space-y-2"><h3 className="font-medium">정규 수업</h3>{data.regular.map((r,i) => <div key={i} className="rounded-md border p-3 space-y-2">
            <Select value={subjects.some(([id]) => id === r.id) ? r.id : 'other'} onValueChange={v => set('regular',data.regular.map((x,j) => j === i ? {...x,id:v === 'other' ? '' : v} : x))}><SelectTrigger aria-label={`정규 ${i+1} 과목`}><SelectValue /></SelectTrigger><SelectContent>{subjects.map(([id,label]) => <SelectItem key={id} value={id}>{label}</SelectItem>)}<SelectItem value="other">기타</SelectItem></SelectContent></Select>
            <div className="grid gap-2 sm:grid-cols-2">{(['name','option','time','price'] as const).map(key => { const label = `정규 ${i+1} ${{name:'수업명',option:'옵션',time:'시간',price:'금액'}[key]}`; return <label key={key} className="text-xs space-y-1 block">{label}<Input aria-label={label} type={key === 'price' ? 'number' : 'text'} min={key === 'price' ? 0 : undefined} step={key === 'price' ? 1 : undefined} value={r[key] ?? ''} onChange={e => set('regular',data.regular.map((x,j) => j === i ? {...x,[key]:key === 'price' ? amount(e.target.value) : e.target.value} : x))} /></label>; })}</div>
            <Button type="button" variant="ghost" size="sm" onClick={() => set('regular',data.regular.filter((_,j) => j !== i))}>정규 {i+1} 삭제</Button>
          </div>)}<Button type="button" variant="outline" size="sm" disabled={data.regular.length >= 12} onClick={() => set('regular',[...data.regular,{id:'math',name:'수학',option:null,time:null,price:null}])}>정규 수업 추가</Button></section>
          <section className="space-y-2"><h3 className="font-medium">특강</h3>{data.special.map((r,i) => <div key={i} className="rounded-md border p-3 space-y-2"><div className="grid gap-2 sm:grid-cols-2">{(['name','price'] as const).map(key => { const label = `특강 ${i+1} ${key === 'name' ? '수업명' : '금액'}`; return <label key={key} className="text-xs space-y-1 block">{label}<Input aria-label={label} type={key === 'price' ? 'number' : 'text'} min={key === 'price' ? 0 : undefined} step={key === 'price' ? 1 : undefined} value={r[key] ?? ''} onChange={e => set('special',data.special.map((x,j) => j === i ? {...x,[key]:key === 'price' ? amount(e.target.value) : e.target.value} : x))} /></label>; })}</div><Button type="button" size="sm" variant="ghost" onClick={() => set('special',data.special.filter((_,j) => j !== i))}>특강 {i+1} 삭제</Button></div>)}<Button type="button" size="sm" variant="outline" disabled={data.special.length >= 12} onClick={() => set('special',[...data.special,{id:'',name:'',price:null}])}>특강 추가</Button></section>
          <div className="flex flex-wrap gap-4">{(['running_mate','sibling'] as const).map(key => <label key={key} className="flex gap-2 items-center text-sm"><input type="checkbox" checked={data[key]} onChange={e => set(key,e.target.checked)} />{key === 'running_mate' ? '러닝메이트 신청' : '형제·남매 할인'}</label>)}</div>
          <div className="grid gap-3 sm:grid-cols-2">{(['monthly_total','special_total'] as const).map(key => <label key={key} className="text-sm space-y-1">{key === 'monthly_total' ? '한 달 수강료' : '특강비 합계'}<Input aria-label={key === 'monthly_total' ? '한 달 수강료' : '특강비 합계'} type="number" min={0} step={1} value={data[key] ?? ''} onChange={e => set(key,amount(e.target.value))} /></label>)}</div>
          <p className="text-xs text-muted-foreground">금액과 신청 내용 전문은 직접 입력해 주세요. 할인·합계를 자동 계산하거나 전문을 자동 변경하지 않습니다.</p>
          {textField('summary_text','신청 내용 전문',4000)}
          <div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={onClose}>취소</Button><Button type="submit">{saving ? '저장 중…' : app ? '수정 저장' : '신청서 저장'}</Button></div>
        </fieldset>
      </form>
    </DialogContent>
  </Dialog>;
}

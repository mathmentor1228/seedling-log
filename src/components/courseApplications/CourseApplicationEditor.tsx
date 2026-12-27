import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { type CourseApplication, type CourseApplicationInput } from '@/lib/courseApplications';
import { applicationContent, contactForStudent, validateAdminApplication, type ApplicationContactSource } from '@/lib/courseApplicationEditor';
import {
  COURSE_GRADE_IDS, COURSE_GRADE_NAMES, REGULAR_COURSES, SPECIAL_COURSES,
  applicationFromSelection, calculateCourseSelection, canPickSpecial, makeCourseSelection,
  regularOptions, selectionFromApplication, setRegularOption, setRegularSelected, setSpecialSelected,
  type CourseGradeId, type CourseSelection, type SpecialPayment,
} from '@/lib/courseSelection';
import type { StudentRow } from './CourseApplicationDetail';

const won = (n: number | null | undefined) => (n === null || n === undefined ? '-' : `${n.toLocaleString('ko-KR')}원`);
const gradeIds: CourseGradeId[] = ['g1', 'g2', 'g3'];
type ContactMode = ApplicationContactSource | 'manual';

export function CourseApplicationEditor({ app, students, saving, onClose, onSave }: {
  app: CourseApplication | null;
  students: StudentRow[];
  saving: boolean;
  onClose: () => void;
  onSave: (data: CourseApplicationInput) => Promise<void>;
}) {
  const initialGrade: CourseGradeId = app ? COURSE_GRADE_IDS[app.grade] : 'g1';
  const [grade, setGrade] = useState<CourseGradeId>(initialGrade);
  const [selections, setSelections] = useState<Record<CourseGradeId, CourseSelection>>(() => {
    const initial = app ? selectionFromApplication(app) : makeCourseSelection(initialGrade);
    return {
      g1: initialGrade === 'g1' ? initial : makeCourseSelection('g1'),
      g2: initialGrade === 'g2' ? initial : makeCourseSelection('g2'),
      g3: initialGrade === 'g3' ? initial : makeCourseSelection('g3'),
    };
  });
  const [contact, setContact] = useState<Pick<CourseApplicationInput, 'student_name' | 'phone' | 'applicant'>>(() => {
    const content = app ? applicationContent(app) : null;
    return {
      student_name: content?.student_name || '',
      phone: content?.phone || '',
      applicant: content?.applicant || '학부모' as const,
    };
  });
  const [contactMode, setContactMode] = useState<ContactMode>(app ? (app.applicant === '학생' ? 'student' : app.applicant === '학부모' ? 'parent' : 'manual') : 'parent');
  const [studentId, setStudentId] = useState(app?.student_id || 'none');
  const selection = selections[grade];
  const selectedStudent = studentId === 'none' ? undefined : students.find((s) => s.id === studentId);
  const calculated = useMemo(() => calculateCourseSelection(selection), [selection]);
  const built = useMemo(() => applicationFromSelection(selection, contact.student_name), [selection, contact.student_name]);
  const updateSelection = (fn: (current: CourseSelection) => CourseSelection) => {
    setSelections((all) => ({ ...all, [grade]: fn(all[grade]) }));
  };

  const chooseStudent = (value: string) => {
    setStudentId(value);
    if (value === 'none') return;
    const student = students.find((s) => s.id === value);
    if (!student) return;
    setContact((current) => ({
      ...current,
      student_name: student.name,
      ...(contactMode === 'manual' ? {} : contactForStudent(student, contactMode)),
    }));
  };

  const chooseContactMode = (value: ContactMode) => {
    setContactMode(value);
    if (value === 'manual') return;
    setContact((current) => ({
      ...current,
      applicant: value === 'parent' ? '학부모' : '학생',
      ...(selectedStudent ? { phone: contactForStudent(selectedStudent, value).phone } : {}),
    }));
  };

  const submit = async () => {
    try {
      await onSave(validateAdminApplication({ ...contact, ...built }));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '저장하지 못했어요');
    }
  };

  return <Dialog open onOpenChange={(open) => { if (!open && !saving) onClose(); }}>
    <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
      <DialogHeader>
        <DialogTitle>{app ? '신청 내용 수정' : '새 신청서 추가'}</DialogTitle>
        <DialogDescription>
          학부모 신청 화면과 같은 방식으로 수업을 고릅니다. 금액과 신청 내용 전문은 선택에 맞춰 자동으로 만들어집니다.
          {app ? ' 수정 전 최초 원본은 보존합니다.' : ' 원장이 직접 등록한 신청서로 표시됩니다.'} 학생 등록과 실제 원비 청구는 바뀌지 않습니다.
        </DialogDescription>
      </DialogHeader>
      <form className="space-y-5" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
        <fieldset disabled={saving} className="space-y-5">
          <section className="space-y-3 rounded-md border p-3">
            <h3 className="font-medium">학생·연락처</h3>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="space-y-1 text-sm sm:col-span-2">연락처를 가져올 재원생 (선택)
                <Select value={studentId} onValueChange={chooseStudent}>
                  <SelectTrigger aria-label="연락처를 가져올 재원생"><SelectValue placeholder="재원생을 고르면 연락처가 자동으로 채워집니다" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">직접 입력 · 재원생 선택 안 함</SelectItem>
                    {students.map((s) => <SelectItem key={s.id} value={s.id}>{s.name} · {[s.school, s.grade, s.enrollment_status].filter(Boolean).join(' · ')}</SelectItem>)}
                  </SelectContent>
                </Select>
              </label>
              <label className="space-y-1 text-sm">학생 이름
                <Input aria-label="학생 이름" maxLength={20} value={contact.student_name} onChange={(e) => setContact((c) => ({ ...c, student_name: e.target.value }))} />
              </label>
              <label className="space-y-1 text-sm">신청자·연락처 연동
                <Select value={contactMode} onValueChange={(v) => chooseContactMode(v as ContactMode)}>
                  <SelectTrigger aria-label="신청자·연락처 연동"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="parent">학부모 · 학부모 연락처</SelectItem>
                    <SelectItem value="student">학생 · 학생 연락처</SelectItem>
                    <SelectItem value="manual">직접 입력</SelectItem>
                  </SelectContent>
                </Select>
              </label>
              <label className="space-y-1 text-sm">연락처
                <Input aria-label="연락처" maxLength={13} value={contact.phone} readOnly={contactMode !== 'manual' && !!selectedStudent}
                  onChange={(e) => setContact((c) => ({ ...c, phone: e.target.value }))} />
              </label>
              {contactMode === 'manual' ? (
                <label className="space-y-1 text-sm">신청자
                  <Select value={contact.applicant || 'none'} onValueChange={(v) => setContact((c) => ({ ...c, applicant: v === 'none' ? null : v as '학생' | '학부모' }))}>
                    <SelectTrigger aria-label="신청자"><SelectValue /></SelectTrigger>
                    <SelectContent><SelectItem value="none">미기재</SelectItem><SelectItem value="학생">학생</SelectItem><SelectItem value="학부모">학부모</SelectItem></SelectContent>
                  </Select>
                </label>
              ) : (
                <div className="space-y-1 text-sm"><span className="block">신청자</span><div className="flex h-9 items-center rounded-md border bg-muted/30 px-3" aria-label="자동 입력된 신청자">{contact.applicant}</div></div>
              )}
            </div>
            <p className="text-xs text-muted-foreground">
              {selectedStudent
                ? contactMode === 'manual' ? '재원생 이름만 가져왔습니다. 신청자와 연락처는 직접 입력합니다.' : `${selectedStudent.name}의 ${contactMode === 'parent' ? '학부모' : '학생'} 연락처를 가져왔습니다.`
                : '재원생을 고르면 신청자 구분과 해당 연락처가 자동으로 채워집니다. 직접 입력도 가능합니다.'}
            </p>
            {selectedStudent && contactMode !== 'manual' && !contact.phone && <p className="text-xs text-amber-300">등록된 {contactMode === 'parent' ? '학부모' : '학생'} 연락처가 없습니다. '직접 입력'으로 바꿔 적어 주세요.</p>}
          </section>

          <section className="space-y-3">
            <h3 className="font-medium">학년</h3>
            <div className="flex flex-wrap gap-2">
              {gradeIds.map((id) => <Button key={id} type="button" variant={grade === id ? 'default' : 'outline'} aria-pressed={grade === id} onClick={() => setGrade(id)}>{COURSE_GRADE_NAMES[id]}</Button>)}
            </div>
          </section>

          <section className="space-y-3">
            <div><h3 className="font-medium">정규 수업</h3><p className="text-xs text-muted-foreground">학부모 신청 화면과 같은 수업·옵션·시간·금액입니다.</p></div>
            {Object.values(REGULAR_COURSES).filter((course) => course.grades.includes(grade)).map((course) => {
              const checked = !!selection.regular[course.id];
              const options = regularOptions(course, grade);
              const selectedOption = options.find((o) => o.id === selection.options[course.id]) || options[0];
              return <div key={course.id} className="space-y-3 rounded-md border p-3">
                <div className="flex items-start gap-3">
                  <Checkbox id={`regular-${course.id}`} checked={checked} onCheckedChange={(v) => updateSelection((s) => setRegularSelected(s, course.id, v === true))} />
                  <div className="flex-1">
                    <Label htmlFor={`regular-${course.id}`} className="cursor-pointer text-sm">{course.name}</Label>
                    <div className="mt-1 text-xs text-muted-foreground">
                      {course.course ? '겨울 17회 전체' : `주 ${selectedOption?.hours ?? course.hours}시간`} · {won(selectedOption?.price ?? course.price)}
                      {course.timeBy?.[grade] && <span> · {course.timeBy[grade]}</span>}
                    </div>
                  </div>
                </div>
                {checked && options.length > 0 && <RadioGroup value={selectedOption?.id} onValueChange={(v) => updateSelection((s) => setRegularOption(s, course.id, v))} className="pl-7">
                  {options.map((option) => <div key={option.id} className="flex items-start gap-2 rounded-md border border-border/60 p-2">
                    <RadioGroupItem id={`option-${course.id}-${option.id}`} value={option.id} />
                    <Label htmlFor={`option-${course.id}-${option.id}`} className="cursor-pointer text-xs font-normal leading-5">
                      <span className="font-medium">{option.label}</span> · 주 {option.hours}시간 · {won(option.price)}{option.time && <span className="block text-muted-foreground">{option.time}</span>}
                    </Label>
                  </div>)}
                </RadioGroup>}
              </div>;
            })}
            {selection.extraRegular.map((item, index) => <div key={`${item.name}-${index}`} className="flex items-center justify-between gap-2 rounded-md border border-dashed p-2 text-sm">
              <span>기존 직접 입력: {item.name} · {won(item.price)}</span>
              <Button type="button" size="sm" variant="ghost" aria-label={`기존 정규 ${item.name} 삭제`} onClick={() => updateSelection((s) => ({ ...s, extraRegular: s.extraRegular.filter((_, i) => i !== index) }))}>삭제</Button>
            </div>)}
          </section>

          <section className="space-y-3">
            <h3 className="font-medium">겨울방학 특강</h3>
            {Object.values(SPECIAL_COURSES).filter((special) => special.grades.includes(grade)).map((special) => {
              const enabled = canPickSpecial(selection, special);
              return <div key={special.id} className="flex items-start gap-3 rounded-md border p-3">
                <Checkbox id={`special-${special.id}`} checked={!!selection.specials[special.id]} disabled={!enabled} onCheckedChange={(v) => updateSelection((s) => setSpecialSelected(s, special.id, v === true))} />
                <div className="flex-1">
                  <Label htmlFor={`special-${special.id}`} className={enabled ? 'cursor-pointer text-sm' : 'text-sm text-muted-foreground'}>{special.name}</Label>
                  <div className="mt-1 text-xs text-muted-foreground">{special.meta} · {special.price === null ? '수강료 별도 안내' : won(special.price)}{special.priceNote ? ` · ${special.priceNote}` : ''}</div>
                  {!enabled && special.requires && <div className="mt-1 text-xs text-amber-300">{REGULAR_COURSES[special.requires].name} 정규 수업을 먼저 선택해 주세요.</div>}
                </div>
              </div>;
            })}
            {selection.extraSpecial.map((item, index) => <div key={`${item.name}-${index}`} className="flex items-center justify-between gap-2 rounded-md border border-dashed p-2 text-sm">
              <span>기존 직접 입력: {item.name} · {won(item.price)}</span>
              <Button type="button" size="sm" variant="ghost" aria-label={`기존 특강 ${item.name} 삭제`} onClick={() => updateSelection((s) => ({ ...s, extraSpecial: s.extraSpecial.filter((_, i) => i !== index) }))}>삭제</Button>
            </div>)}
          </section>

          <section className="space-y-3 rounded-md border p-3">
            <div className="flex items-center gap-2">
              <Checkbox id="sibling" checked={selection.sibling} onCheckedChange={(v) => updateSelection((s) => ({ ...s, sibling: v === true }))} />
              <Label htmlFor="sibling" className="cursor-pointer text-sm">형제나 남매가 함께 다닙니다 (1만 원 추가 할인)</Label>
            </div>
            <div className="flex items-start gap-2">
              <Checkbox id="running-mate" checked={selection.runningMate} disabled={!calculated.runningEligible} onCheckedChange={(v) => updateSelection((s) => ({ ...s, runningMate: v === true }))} />
              <div>
                <Label htmlFor="running-mate" className="cursor-pointer text-sm">겨울 러닝메이트(오전 개별 학습관리) 신청</Label>
                {!calculated.runningEligible && <p className="mt-1 text-xs text-muted-foreground">겨울 특강을 신청하거나 정규 수업을 2과목 이상 선택하면 신청할 수 있습니다.</p>}
              </div>
            </div>
            {calculated.special.length > 0 && <div className="space-y-2 border-t pt-3">
              <div className="text-sm font-medium">특강비 납부 방법</div>
              <RadioGroup value={selection.specialPayment} onValueChange={(v) => updateSelection((s) => ({ ...s, specialPayment: v as SpecialPayment }))}>
                <div className="flex items-center gap-2"><RadioGroupItem id="special-january" value="january" /><Label htmlFor="special-january" className="cursor-pointer text-sm font-normal">1월에 한 번에 내기</Label></div>
                <div className="flex items-center gap-2"><RadioGroupItem id="special-split" value="split" /><Label htmlFor="special-split" className="cursor-pointer text-sm font-normal">1·2월 나눠 내기</Label></div>
              </RadioGroup>
              {calculated.specialTotal > 0 && <p className="text-xs text-muted-foreground">1월 {won(calculated.january)}{selection.specialPayment === 'split' ? ` · 2월 ${won(calculated.february)}` : ''}</p>}
              <p className="text-xs text-muted-foreground">신청에 납부 방법만 함께 전달됩니다. 이 화면에서 결제되지는 않습니다.</p>
            </div>}
          </section>

          <section className="space-y-3 rounded-md border p-3">
            <h3 className="font-medium">선택 내역 확인</h3>
            <div className="grid gap-2 sm:grid-cols-3">
              <div className="rounded-md bg-muted/30 p-3"><div className="text-xs text-muted-foreground">정규 한 달 수강료</div><div className="text-lg font-semibold">{won(calculated.monthlyTotal)}</div></div>
              <div className="rounded-md bg-muted/30 p-3"><div className="text-xs text-muted-foreground">겨울 특강비 합계</div><div className="text-lg font-semibold">{won(calculated.specialTotal)}</div></div>
              <div className="rounded-md bg-muted/30 p-3"><div className="text-xs text-muted-foreground">탐구 17회 전체</div><div className="text-lg font-semibold">{won(calculated.courseTotal)}</div></div>
            </div>
            <label className="block space-y-1 text-sm">신청 내용 전문
              <Textarea aria-label="신청 내용 전문" readOnly rows={10} value={built.summary_text} className="font-sans" />
            </label>
          </section>

          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={onClose}>취소</Button>
            <Button type="submit">{saving ? '저장 중…' : app ? '수정 저장' : '신청서 저장'}</Button>
          </div>
        </fieldset>
      </form>
    </DialogContent>
  </Dialog>;
}

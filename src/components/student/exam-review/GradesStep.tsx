// EXAM-RETRO-COUNSEL-V1 (요청 #42 D): 선택 단계 "성적 올리기". 건너뛰어도 회고 제출과 상담 신청에는 영향이 없다.
//   ① 성적표 사진·PDF → (사진이면) 읽은 표를 확인·수정 ② 직접 입력. 학생은 자기가 넣은 등급만 보고 고친다.
import { useEffect, useRef, useState } from 'react';
import { studentApi, fileToBase64 } from '@/lib/studentApi';
import { prepareExamPaperUpload } from '@/lib/examPaperUpload';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Camera, Loader2, Plus, Trash2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { toast } from 'sonner';
import { GRADE_SYSTEM_LABEL, MAIN_SUBJECTS, normalizeGrade, type GradeRow, type GradeSystem } from '@/lib/examRetro';

type Row = { school_year: number; semester: number; subject: string; credits: string; grade: string };
const toRow = (r: GradeRow): Row => ({ school_year: r.school_year, semester: r.semester, subject: r.subject, credits: r.credits != null ? String(r.credits) : '', grade: r.grade });
const TERMS = [1, 2, 3].flatMap(y => [1, 2].map(s => ({ y, s, label: `${y}학년 ${s}학기` })));

export function GradesStep({ onSaved }: { onSaved?: () => void }) {
  const [loading, setLoading] = useState(true);
  const [system, setSystem] = useState<GradeSystem>('9');
  const [rows, setRows] = useState<Row[]>([]);
  const [term, setTerm] = useState({ y: 1, s: 1 });
  const [track, setTrack] = useState('');
  const [uploads, setUploads] = useState(0);
  const [source, setSource] = useState<'photo' | 'manual'>('manual');
  const [busy, setBusy] = useState<'upload' | 'save' | null>(null);
  const [savedCount, setSavedCount] = useState(0);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => { (async () => {
    const { data } = await studentApi.getSchoolGrades();
    if (data) {
      setSystem(data.grade_system); setRows(data.grades.map(toRow)); setTrack(data.desired_track || ''); setUploads(data.upload_count); setSavedCount(data.grades.length);
      if (data.grades.some(g => g.source === 'photo')) setSource('photo');
      const last = data.grades[data.grades.length - 1];
      setTerm(last ? { y: last.school_year, s: last.semester } : { y: Math.min(3, Math.max(1, data.grade_year || 1)), s: 1 });
    }
    setLoading(false);
  })(); }, []);

  const inTerm = rows.map((r, i) => ({ r, i })).filter(x => x.r.school_year === term.y && x.r.semester === term.s);
  const update = (i: number, patch: Partial<Row>) => setRows(rs => rs.map((r, idx) => (idx === i ? { ...r, ...patch } : r)));
  const addMain = () => setRows(rs => [...rs, ...MAIN_SUBJECTS.filter(s => !rs.some(r => r.school_year === term.y && r.semester === term.s && r.subject === s)).map(s => ({ school_year: term.y, semester: term.s, subject: s, credits: '', grade: '' }))]);
  const addOne = () => setRows(rs => [...rs, { school_year: term.y, semester: term.s, subject: '', credits: '', grade: '' }]);

  async function upload(file: File | undefined) {
    if (!file) return;
    setBusy('upload');
    try {
      const prepared = await prepareExamPaperUpload(file);
      if (prepared.size > 8 * 1024 * 1024) { toast.error('파일이 너무 커요 (8MB까지)'); return; }
      const { data, error } = await studentApi.uploadGradeSheet({ content: await fileToBase64(prepared), content_type: prepared.type || 'image/jpeg', grade_system: system });
      if (error || !data) { toast.error(error || '올리지 못했어요'); return; }
      setUploads(u => u + 1);
      if (data.rows?.length) {
        // 사진에서 읽은 과목이 이미 표에 있으면 읽은 값으로 바꾼다 (같은 과목이 두 줄이 되지 않게)
        const read = data.rows.map(toRow);
        const same = (a: Row, b: Row) => a.school_year === b.school_year && a.semester === b.semester && a.subject.trim() === b.subject.trim();
        setRows(rs => [...rs.filter(r => r.subject.trim() && r.grade.trim() && !read.some(n => same(n, r))), ...read]); setSource('photo');
        setTerm({ y: data.rows[0].school_year, s: data.rows[0].semester });
        toast.success(`성적표에서 ${data.rows.length}과목을 읽었어요. 맞는지 확인하고 저장해 주세요`);
      } else toast.message(data.reason === 'pdf' ? 'PDF를 올렸어요. 원장 선생님이 그대로 봐요. 등급은 아래에 직접 넣어 주세요' : '성적표는 올렸지만 자동으로 읽지 못했어요. 원장 선생님이 원본을 봐요. 등급은 아래에 직접 넣어 주세요');
      onSaved?.();
    } catch (e) { toast.error(e instanceof Error ? e.message : '올리지 못했어요'); }
    finally { setBusy(null); if (fileRef.current) fileRef.current.value = ''; }
  }

  async function save() {
    const filled = rows.filter(r => r.subject.trim() || r.grade.trim());
    const bad = filled.find(r => !r.subject.trim() || !normalizeGrade(system, r.grade));
    if (bad) { setTerm({ y: bad.school_year, s: bad.semester }); toast.error(`${bad.school_year}학년 ${bad.semester}학기 ${bad.subject || '과목'}: ${system === 'achv' ? 'A~E' : `1~${system}`} 등급으로 적어 주세요`); return; }
    setBusy('save');
    const { data, error } = await studentApi.saveSchoolGrades({
      grade_system: system, source, desired_track: track.trim() || null,
      rows: filled.map(r => ({ school_year: r.school_year, semester: r.semester, subject: r.subject.trim(), credits: r.credits.trim() ? Number(r.credits) : null, grade: normalizeGrade(system, r.grade)! })),
    });
    setBusy(null);
    if (error || !data?.success) { toast.error(error || '저장하지 못했어요'); return; }
    setSavedCount(data.count); toast.success(data.count ? `성적 ${data.count}과목을 저장했어요` : '저장했어요'); onSaved?.();
  }

  if (loading) return <Skeleton className="h-24 rounded-xl" />;
  return (
    <div className="space-y-3">
      <p className="rounded-lg bg-muted/50 px-3 py-2 text-xs text-muted-foreground">성적표나 주요 과목 등급을 올려 주면, 지금 성적으로 어느 대학까지 갈 수 있는지 원장 선생님과 개괄적으로 상담할 수 있어요. 올리지 않아도 상담 신청은 할 수 있어요.</p>
      {(savedCount > 0 || uploads > 0) && <p className="text-xs text-emerald-700">올린 성적: {savedCount}과목{uploads > 0 && ` · 성적표 ${uploads}장`}</p>}

      <div className="space-y-1.5">
        <p className="text-xs font-medium">등급 체계</p>
        <div className="grid grid-cols-3 gap-1.5">
          {(Object.keys(GRADE_SYSTEM_LABEL) as GradeSystem[]).map(k => (
            <button key={k} type="button" aria-pressed={system === k} onClick={() => setSystem(k)} className={cn('h-9 rounded-md border text-xs', system === k ? 'border-primary bg-primary/10 text-primary font-semibold' : 'bg-background')}>{GRADE_SYSTEM_LABEL[k]}</button>
          ))}
        </div>
      </div>

      <input ref={fileRef} type="file" accept="application/pdf,image/*" className="hidden" onChange={e => void upload(e.target.files?.[0])} />
      <Button type="button" variant="outline" className="h-10 w-full" disabled={!!busy} onClick={() => fileRef.current?.click()}>
        {busy === 'upload' ? <><Loader2 className="mr-1 h-4 w-4 animate-spin" />성적표를 읽는 중이에요 (30초쯤)</> : <><Camera className="mr-1 h-4 w-4" />성적표 사진·PDF 올리기</>}
      </Button>

      <div className="space-y-2 rounded-lg border p-3">
        <p className="text-xs font-medium">직접 입력 · 학기를 고르고 등급을 넣어요</p>
        <div className="grid grid-cols-3 gap-1.5">
          {TERMS.map(t => { const n = rows.filter(r => r.school_year === t.y && r.semester === t.s && r.grade.trim()).length; return (
            <button key={t.label} type="button" aria-pressed={term.y === t.y && term.s === t.s} onClick={() => setTerm({ y: t.y, s: t.s })}
              className={cn('h-8 rounded-md border text-[11px]', term.y === t.y && term.s === t.s ? 'border-primary bg-primary/10 text-primary font-semibold' : 'bg-background')}>{t.label}{n > 0 && ` (${n})`}</button>); })}
        </div>
        {inTerm.length === 0 ? <Button size="sm" variant="outline" className="h-8 w-full text-xs" onClick={addMain}>국어·수학·영어·사회·과학·한국사 칸 만들기</Button> : (
          <div className="space-y-1.5">
            <div className="grid grid-cols-[1fr_3.5rem_4rem_2rem] gap-1.5 text-[10px] text-muted-foreground"><span>과목</span><span>단위수</span><span>{system === 'achv' ? '성취도' : '등급'}</span><span /></div>
            {inTerm.map(({ r, i }) => (
              <div key={i} className="grid grid-cols-[1fr_3.5rem_4rem_2rem] gap-1.5">
                <Input value={r.subject} onChange={e => update(i, { subject: e.target.value })} aria-label="과목" maxLength={40} className="h-8 text-xs" />
                <Input value={r.credits} onChange={e => update(i, { credits: e.target.value.replace(/[^0-9.]/g, '') })} aria-label={`${r.subject || '과목'} 단위수`} inputMode="decimal" className="h-8 text-xs" />
                <Input value={r.grade} onChange={e => update(i, { grade: e.target.value })} aria-label={`${r.subject || '과목'} 등급`} maxLength={2} inputMode={system === 'achv' ? 'text' : 'numeric'} className="h-8 text-xs" />
                <button type="button" aria-label={`${r.subject || '과목'} 지우기`} className="text-muted-foreground" onClick={() => setRows(rs => rs.filter((_, idx) => idx !== i))}><Trash2 className="mx-auto h-4 w-4" /></button>
              </div>
            ))}
          </div>
        )}
        <button type="button" className="inline-flex items-center gap-1 text-xs text-primary" onClick={addOne}><Plus className="h-3.5 w-3.5" />과목 더 넣기</button>
      </div>

      <div className="space-y-1.5">
        <label htmlFor="desired-track" className="text-xs font-medium">희망 계열이나 학과, 생각해 둔 대학 <span className="font-normal text-muted-foreground">선택</span></label>
        <Input id="desired-track" value={track} onChange={e => setTrack(e.target.value)} maxLength={100} placeholder="예: 공대 쪽, 간호학과" className="h-9 text-sm" />
      </div>
      <Button className="h-10 w-full" disabled={!!busy} onClick={save}>{busy === 'save' && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}성적 저장</Button>
    </div>
  );
}

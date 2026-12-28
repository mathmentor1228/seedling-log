import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { useStudentAuth } from '@/lib/studentAuth';
import { studentApi, studentApiCall, fileToBase64 } from '@/lib/studentApi';
import { compressImage } from '@/lib/imageCompression';
import { netStudyMinutes, taskState, runningmateState } from '@/lib/runningmate';
import { photoKindsError, canLeave } from '@/lib/runningmatePlanner';
import { StudentWeeklyPlanner } from './StudentWeeklyPlanner';
import { useSearchParams } from 'react-router-dom';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';

export function RunningmateShortcut() {
  const { student } = useStudentAuth();
  const query = useQuery({ queryKey: ['runningmate-member', student?.id], enabled: !!student, queryFn: async () => { const r = await studentApi.getRunningmateMember(); if(r.error) throw new Error(r.error); return r.data; }, staleTime: 30_000, refetchOnWindowFocus: true });
  if (!query.data?.member) return null;
  return <Card className="border-primary/40"><CardContent className="p-4"><Link to="/student/study" className="font-semibold text-primary">겨울 러닝메이트 · 오늘 학습하기 →</Link><Link to="/student/study?rm_view=plan" className="block text-sm text-primary mt-2">다음 주 계획 작성 →</Link><p className="text-xs text-muted-foreground mt-1">등원·사진 인증·순공부시간과 다음 주 계획을 기록해요.</p></CardContent></Card>;
}
export function StudentRunningmate() {
  const { student } = useStudentAuth();
  const qc = useQueryClient();
  const [hours,setHours] = useState(''); const [minutes,setMinutes] = useState('');
  const [params,setParams]=useSearchParams(); const planView=params.get('rm_view')==='plan';
  const [answers,setAnswers]=useState<Record<string,string>>({});
  const [files,setFiles] = useState<Record<string,File[]>>({}); const [error,setError] = useState('');
  const key = ['runningmate-day', student?.id];
  const query = useQuery({ queryKey:key, enabled:!!student, queryFn:async()=>{const r=await studentApi.getRunningmateDay(); if(r.error) throw new Error(r.error); return r.data!;}, refetchInterval:30_000, refetchOnWindowFocus:true });
  const mutation=useMutation({ mutationFn:async(job:{kind:'start'|'end'|'submit'|'answer';id:string})=>{
    setError('');
    let r;
    if(job.kind==='answer') r=await studentApiCall('runningmate_answer',{task_id:job.id,answer:answers[job.id]});
    else if(job.kind==='start') r=await studentApi.startRunningmate(job.id);
    else if(job.kind==='end') { const net=netStudyMinutes(hours,minutes); if(net===null) throw new Error('스톱워치의 시간과 분을 모두 입력해 주세요.'); r=await studentApi.endRunningmate(job.id,net); }
    else {
      const task=query.data?.today?.tasks.find(t=>t.id===job.id); const kinds=task?.proof_kinds||['photo'];const photos=kinds.flatMap(kind=>(files[job.id+kind]||[]).map(file=>({file,kind})));
      const problem=photoKindsError(kinds,photos,task?.proof_required ?? true); if(problem) throw new Error(problem);
      const encoded=[];
      for(const {file,kind} of photos) { const compressed=await compressImage(file,1600,1600,0.8); if(compressed.size>5*1024*1024) throw new Error('사진을 장당 5MB 이하로 선택해 주세요.'); encoded.push({content:await fileToBase64(compressed),content_type:compressed.type,kind}); }
      r=await studentApi.submitRunningmate(job.id,encoded);
    }
    if(r.error) throw new Error(r.error);
  },onSuccess:(_,job)=>{ if(job.kind==='submit') setFiles(prev=>Object.fromEntries(Object.entries(prev).filter(([key])=>!key.startsWith(job.id)))); qc.invalidateQueries({queryKey:key}); },onError:e=>setError(e.message) });
  if(query.isPending) return <p className="text-sm text-muted-foreground">러닝메이트 기록을 확인하고 있어요.</p>;
  if(query.isError) return <div role="alert" className="text-destructive">러닝메이트 기록을 불러오지 못했어요. <Button variant="outline" onClick={()=>query.refetch()}>다시 불러오기</Button></div>;
  if(!query.data?.member) return null;
  const today=query.data.today;
  const navigation=<div className="flex gap-2 mb-3"><Button variant={planView?'outline':'default'} onClick={()=>setParams(prev=>{prev.set('rm_view','today');return prev;})}>오늘 학습</Button><Button variant={planView?'default':'outline'} onClick={()=>setParams(prev=>{prev.set('rm_view','plan');return prev;})}>다음 주 계획</Button></div>;
  if(planView)return <section aria-label="겨울 러닝메이트">{navigation}<StudentWeeklyPlanner/></section>;
  if(!today)return <section aria-label="겨울 러닝메이트">{navigation}<p>오늘은 러닝메이트 운영일이 아니에요. 다음 주 계획을 작성하거나 승인 상태를 확인해 주세요.</p></section>;
  const net=netStudyMinutes(hours,minutes);
  return <section aria-label="겨울 러닝메이트" className="space-y-3">
    {navigation}<Card className="border-primary/40"><CardHeader><CardTitle className="flex justify-between gap-2 text-lg">겨울 러닝메이트 <Badge>{runningmateState(today.status)}</Badge></CardTitle></CardHeader><CardContent className="space-y-4">
      <p className="text-sm text-muted-foreground">{today.session_date} · 오전 11시부터 개별 학습</p>
      {today.duty_teacher_name && <p className="text-sm">오늘 담당: {today.duty_teacher_name}</p>}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {today.actual_start_at && <p className="text-sm">등원 {new Date(today.actual_start_at).toLocaleTimeString('ko-KR',{timeZone:'Asia/Seoul',hour:'2-digit',minute:'2-digit'})}</p>}
      {today.status==='scheduled' && <Button disabled={mutation.isPending} onClick={()=>mutation.mutate({kind:'start',id:today.id})}>등원</Button>}
      <h3 className="font-semibold text-sm">오늘 과제 · {today.tasks.filter(t=>t.status==='passed').length}/{today.tasks.length} 통과</h3>
      {!today.tasks.length && <p className="text-sm text-muted-foreground">아직 승인된 오늘 과제가 없어요. 다음 주 계획에서 제출·승인 상태를 확인해 주세요.</p>}
      {[...today.tasks].sort((a,b)=>(a.subject||'').localeCompare(b.subject||'')).map(task=><div key={task.id} className="rounded-lg border p-3 space-y-2">
        <div className="flex gap-2 flex-wrap items-center"><Badge variant="outline">{task.subject||'기타'}</Badge><Badge variant="outline">{task.source==='student'?'내 계획':'선생님 과제'}</Badge><Badge variant="secondary">{taskState(task.status)}</Badge>{task.carried_from && <Badge variant="outline">어제 이어서</Badge>}</div>
        <p className="text-sm whitespace-pre-wrap">{task.content}</p>{task.amount && <p className="text-xs text-muted-foreground">분량: {task.amount}</p>}
        {!!task.photos.length && <div className="flex gap-2 flex-wrap">{task.photos.map((p,i)=><a key={p.id} href={p.url} target="_blank" rel="noreferrer"><img src={p.url} alt={`${p.kind==='note'?'필기':p.kind==='capture'?'캡처':'인증'} 사진 ${i+1}`} className="h-24 w-24 object-cover rounded border" /></a>)}</div>}
        {today.status==='in_progress' && ['todo','redo'].includes(task.status) && <div className="space-y-2">
          <p className="text-xs text-muted-foreground">{task.proof_kinds?.includes('capture')?'필기와 강의 캡처를 각각 1~3장 올려 주세요. 캡처에는 강의 제목·강 번호가 보여야 해요.':'인증 사진 1~3장을 올려 주세요.'} 선생님 확인 후 통과로 바뀌어요.</p>
          {(task.proof_kinds||['photo']).map(kind=><div key={kind}><label className="text-xs">{kind==='note'?'필기':kind==='capture'?'캡처':'인증'} 사진</label><Input aria-label={`${task.content} ${kind==='note'?'필기':kind==='capture'?'캡처':'인증'} 사진`} type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={e=>setFiles(prev=>({...prev,[task.id+kind]:Array.from(e.target.files||[])}))}/><p className="text-xs">{files[task.id+kind]?.length||0}장 선택</p></div>)}
          <Button size="sm" disabled={mutation.isPending || !!photoKindsError(task.proof_kinds||['photo'],(task.proof_kinds||['photo']).flatMap(kind=>(files[task.id+kind]||[]).map(()=>({kind}))),task.proof_required)} onClick={()=>mutation.mutate({kind:'submit',id:task.id})}>{mutation.isPending?'제출·확인 중':'과제 제출'}</Button>
        </div>}
        {task.check_question&&<div className="space-y-2"><p className="text-sm">확인 질문: {task.check_question}</p>{task.check_answer&&<p className="text-xs">내 답: {task.check_answer}</p>}<Input aria-label={`${task.content} 질문 답`} placeholder="필기 내용 한 가지를 내 말로 설명해요" maxLength={500} value={answers[task.id]??task.check_answer??''} onChange={e=>setAnswers({...answers,[task.id]:e.target.value})}/><Button size="sm" variant="outline" disabled={mutation.isPending||!answers[task.id]?.trim()} onClick={()=>mutation.mutate({kind:'answer',id:task.id})}>답 저장</Button></div>}
      </div>)}
      {today.status==='in_progress' && <div className="border-t pt-3 space-y-2"><p className="text-sm font-medium">스톱워치 순공부시간</p><div className="flex gap-2 items-center"><Input aria-label="순공부시간 시간" type="number" min="0" max="24" value={hours} onChange={e=>setHours(e.target.value)} className="w-24"/><span>시간</span><Input aria-label="순공부시간 분" type="number" min="0" max="59" value={minutes} onChange={e=>setMinutes(e.target.value)} className="w-24"/><span>분</span></div><p className="text-xs text-muted-foreground">시간과 분을 모두 입력해야 하원할 수 있어요. 5시간 미만이어도 기록할 수 있어요.</p><Button disabled={net===null || mutation.isPending || !canLeave(today.tasks,today.teacher_confirmed_at)} onClick={()=>mutation.mutate({kind:'end',id:today.id})}>하원</Button>{!canLeave(today.tasks,today.teacher_confirmed_at)&&<p className="text-sm">남은 할 일 {today.tasks.filter(t=>t.status!=='passed').length}개 · 선생님 확인 후 하원할 수 있어요.</p>}</div>}
      {today.status==='completed' && <p className="text-sm">하원 완료 · 순공부시간 {Math.floor((today.net_study_minutes||0)/60)}시간 {(today.net_study_minutes||0)%60}분 {today.teacher_confirmed_at ? '· 선생님 확인 완료' : '· 선생님 확인 대기'}</p>}
    </CardContent></Card>
    <Card><CardHeader><CardTitle className="text-sm">이번 주 기록</CardTitle></CardHeader><CardContent className="space-y-2">{query.data.week?.map(day=><div key={day.id} className="text-sm"><div className="flex justify-between gap-2"><span>{day.session_date.slice(5)}</span><span>{day.net_study_minutes===null?'시간 미입력':`${Math.floor(day.net_study_minutes/60)}시간 ${day.net_study_minutes%60}분`} · {day.tasks.filter(t=>t.status==='passed').length}/{day.tasks.length} 통과</span></div><div className="h-2 bg-muted rounded mt-1"><div className="h-2 bg-primary rounded" style={{width:`${Math.min(100,(day.net_study_minutes||0)/300*100)}%`}}/></div></div>)}</CardContent></Card>
  </section>;
}

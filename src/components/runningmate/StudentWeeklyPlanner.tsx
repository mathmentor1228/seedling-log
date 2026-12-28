import {useState} from 'react';
import {useQuery,useMutation,useQueryClient} from '@tanstack/react-query';
import {useSearchParams} from 'react-router-dom';
import {studentApiCall} from '@/lib/studentApi';
import {useStudentAuth} from '@/lib/studentAuth';
import {seoulDate,weekStart} from '@/lib/runningmate';
import {addDays,PROGRAM_START,blankPlanItem,planDeadlineOpen,planState,type PlanItem,type PlannerData} from '@/lib/runningmatePlanner';
import {Card,CardContent,CardHeader,CardTitle} from '@/components/ui/card';
import {Input} from '@/components/ui/input';
import {Button} from '@/components/ui/button';
import {Badge} from '@/components/ui/badge';
import {PlannerFields,PlannerGrid} from './PlannerFields';
export function StudentWeeklyPlanner(){
 const {student}=useStudentAuth();const qc=useQueryClient();const [params,setParams]=useSearchParams();const defaultWeek=addDays(weekStart(seoulDate()),7);const week=params.get('rm_week')|| (defaultWeek<PROGRAM_START?PROGRAM_START:defaultWeek>'2027-02-22'?'2027-02-22':defaultWeek);
 const [draft,setDraft]=useState<PlanItem[]|null>(null);const [error,setError]=useState('');
 const key=['runningmate-plan',student?.id,week];const query=useQuery({queryKey:key,enabled:!!student,queryFn:async()=>{const r=await studentApiCall<PlannerData>('runningmate_plan',{week_start:week});if(r.error)throw new Error(r.error);return r.data!;},refetchOnWindowFocus:true});
 const mutation=useMutation({mutationFn:async(submit:boolean)=>{const r=await studentApiCall('runningmate_plan_save',{week_start:week,items:draft??query.data?.items.filter(i=>i.source==='student')??[],submit,expected:query.data?.plan?.updated_at??null});if(r.error)throw new Error(r.error);},onSuccess:async()=>{await qc.invalidateQueries({queryKey:key});setDraft(null);setError('');},onError:e=>setError(e.message)});
 if(query.isPending)return <p>주간 계획을 불러오는 중이에요.</p>;
 if(query.isError)return <div role="alert">계획을 불러오지 못했어요. <Button onClick={()=>query.refetch()}>다시 불러오기</Button></div>;
 if(!query.data?.member)return null;
 const own=draft??query.data.items.filter(i=>i.source==='student'),teachers=query.data.items.filter(i=>i.source==='teacher');const status=query.data.plan?.status||'draft';const editable=['draft','rejected'].includes(status)&&planDeadlineOpen(week);const valid=own.every(i=>i.title.trim()&&i.subject.trim()&&(i.start_unit||0)>=1&&(i.total_units||0)>=1&&(i.total_units||0)<=500);
 return <Card><CardHeader><CardTitle className="text-lg flex gap-2 items-center">다음 주 계획 <Badge>{planState(status)}</Badge></CardTitle></CardHeader><CardContent className="space-y-3"><label className="text-sm">계획 주 (월요일)<Input aria-label="학생 계획 주" type="date" min={PROGRAM_START} max="2027-02-22" step="7" value={week} onChange={e=>{setDraft(null);setError('');setParams(prev=>{prev.set('rm_week',weekStart(e.target.value));return prev;});}}/></label><p className="text-xs text-muted-foreground">전주 금요일 오후 6시까지 제출해요. 첫 주는 1월 4일 등원 직후 제출할 수 있어요. 선생님 승인 후 오늘 할 일이 생겨요.</p>{query.data.plan?.reject_reason&&<p role="status" className="text-sm">반려 사유: {query.data.plan.reject_reason}</p>}{!planDeadlineOpen(week)&&<p className="text-sm">마감 후에는 선생님께 말씀드리세요</p>}<h3 className="font-semibold text-sm">선생님 과제 (읽기 전용)</h3>{!teachers.length&&<p className="text-sm text-muted-foreground">선생님이 주간 분량을 넣으면 보여요.</p>}{teachers.map((i,n)=><p key={i.id||n} className="text-sm">{i.subject} · {i.title} · {i.content} · {i.amount}</p>)}<h3 className="font-semibold text-sm">내 계획</h3>{editable?own.map((item,i)=><PlannerFields key={item.id||i} item={item} index={i+1} onChange={v=>setDraft(own.map((x,j)=>j===i?v:x))} onRemove={()=>setDraft(own.filter((_,j)=>j!==i))}/>):own.map((i,n)=><p key={i.id||n} className="text-sm">{i.subject} · {i.title} · {i.start_unit}강부터 {i.total_units}강</p>)}{editable&&<Button variant="outline" disabled={own.length>=30} onClick={()=>setDraft([...own,blankPlanItem('student')])}>자기 과목 추가</Button>}<PlannerGrid week={week} items={[...teachers,...own]} off={query.data.off_days.map(d=>d.date)}/>{error&&<p role="alert" className="text-destructive">{error}</p>}{editable&&<div className="flex gap-2"><Button variant="outline" disabled={mutation.isPending||!valid} onClick={()=>mutation.mutate(false)}>계획 임시 저장</Button><Button disabled={mutation.isPending||!valid||!own.length&&!teachers.length} onClick={()=>mutation.mutate(true)}>제출</Button></div>}{status==='submitted'&&<p className="text-sm">선생님 승인을 기다리고 있어요. 제출한 계획은 수정할 수 없어요.</p>}</CardContent></Card>;
}

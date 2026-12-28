import { handleRunningmate, RunningmateRequest } from './runningmate.ts';
function assert(value: unknown, message: string) { if(!value) throw new Error(message); }
const student='11111111-1111-4111-8111-111111111111';
const task='22222222-2222-4222-8222-222222222222';
function dbFor(member: boolean, owns = true) {
  const db = { from(table: string) {
    const response = table==='runningmate_members'?{data:member?{id:'member'}:null,error:null}:table==='study_session_tasks'?{data:{id:task,session_id:'session',status:'todo',proof_required:true},error:null}:owns?{data:{id:'session',status:'in_progress'},error:null}:{data:null,error:{message:'no own session'}};
    const q:any = { select:()=>q, eq:()=>q, lte:()=>q, gte:()=>q, maybeSingle:async()=>response, single:async()=>response };
    return q;
  }};
  return db;
}
Deno.test('non-member sees no runningmate session',async()=>{
  const result=await handleRunningmate(dbFor(false),student,'runningmate_day',{});
  assert(result.member===false && !('today' in result),'non-member exposed data');
});
Deno.test('non-member cannot write',async()=>{
  let rejected=false;try {await handleRunningmate(dbFor(false),student,'runningmate_start',{session_id:task});} catch {rejected=true;}
  assert(rejected,'non-member write accepted');
});
Deno.test('another student cannot submit a task',async()=>{
  let rejected=false;try {await handleRunningmate(dbFor(true,false),student,'runningmate_submit',{task_id:task,photos:[]});} catch(e) {rejected=String(e).includes('등원 후');}
  assert(rejected,'other student task accepted');
});
Deno.test('required photo cannot be omitted',async()=>{
  let rejected=false;try {await handleRunningmate(dbFor(true),student,'runningmate_submit',{task_id:task,photos:[]});} catch(e) {rejected=String(e).includes('1~3');}
  assert(rejected,'no-photo submission accepted');
});
Deno.test('missing or invalid stopwatch rejected before data access',()=>{
  assert(!RunningmateRequest.safeParse({action:'runningmate_end',session_id:task}).success,'missing minutes accepted');
  assert(!RunningmateRequest.safeParse({action:'runningmate_end',session_id:task,net_study_minutes:-1}).success,'negative accepted');
  assert(!RunningmateRequest.safeParse({action:'runningmate_end',session_id:task,net_study_minutes:1441}).success,'over a day accepted');
  assert(RunningmateRequest.safeParse({action:'runningmate_end',session_id:task,net_study_minutes:299}).success,'under-five-hours blocked');
});

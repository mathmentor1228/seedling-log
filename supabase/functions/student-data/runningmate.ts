import { z } from 'npm:zod@3.25.76';
import { seoulDate, weekStart, proofCountError } from '../_shared/runningmateRules.ts';
const id = z.string().uuid();
const photo = z.object({ content: z.string().min(1).max(7_000_000), content_type: z.enum(['image/jpeg','image/png','image/webp']) });
export const RunningmateRequest = z.discriminatedUnion('action', [
  z.object({ action: z.literal('runningmate_member') }),
  z.object({ action: z.literal('runningmate_day') }),
  z.object({ action: z.literal('runningmate_start'), session_id: id }),
  z.object({ action: z.literal('runningmate_end'), session_id: id, net_study_minutes: z.number().int().min(0).max(1440) }),
  z.object({ action: z.literal('runningmate_submit'), task_id: id, photos: z.array(photo).max(3) }),
]);
async function rows(query: any) {
  const all: any[] = [];
  for (;;) { const { data, error } = await query.range(all.length, all.length + 499); if(error) throw error; if (!data?.length) return all; all.push(...data); }
}
function imageBytes(encoded: string, mime: string) {
    let bytes: Uint8Array;
  try { bytes = Uint8Array.from(atob(encoded), c => c.charCodeAt(0)); } catch { throw new Error('사진을 읽지 못했습니다'); }
  const jpeg = bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255;
  const png = [137,80,78,71,13,10,26,10].every((v,i) => bytes[i] === v);
  const webp = new TextDecoder().decode(bytes.slice(0,4)) === 'RIFF' && new TextDecoder().decode(bytes.slice(8,12)) === 'WEBP';
  if (!bytes.length || bytes.length > 5 * 1024 * 1024 || !(mime === 'image/jpeg' ? jpeg : mime === 'image/png' ? png : webp)) throw new Error('JPG·PNG·WebP 사진을 장당 5MB 이하로 올려 주세요');
  return bytes;
}
export async function handleRunningmate(db: any, studentId: string, action: string, params: Record<string, unknown>) {
  const parsed = RunningmateRequest.safeParse({ ...params, action });
  if (!parsed.success) throw new Error('사진·과제·순공부시간 입력을 확인해 주세요');
  const req = parsed.data;
  const today = seoulDate();
  const {data: member,error: memberError} = await db.from('runningmate_members').select('id').eq('student_id',studentId).eq('active',true).lte('start_date',today).gte('end_date',today).maybeSingle();
  if(memberError) throw memberError;
  if(req.action === 'runningmate_member') return { member: !!member };
  if(!member) { if(req.action === 'runningmate_day') return {member:false}; throw new Error('러닝메이트 참여 기간이 아닙니다'); }
  if(req.action === 'runningmate_day') {
    const {error} = await db.rpc('prepare_runningmate_day',{p_student_id:studentId,p_date:today}); if(error) throw error;
    const sessions = await rows(db.from('study_sessions').select('id,student_id,session_date,status,actual_start_at,actual_end_at,net_study_minutes,duty_teacher_name,teacher_confirmed_at').eq('student_id',studentId).eq('session_type','runningmate').gte('session_date',weekStart(today)).lte('session_date',today).order('session_date').order('id'));
    const tasks = sessions.length ? await rows(db.from('study_session_tasks').select('id,session_id,content,subject,amount,proof_required,carry_over,carried_from,status,sort_order').in('session_id',sessions.map(s=>s.id)).order('sort_order').order('id')) : [];
    const photos = tasks.length ? await rows(db.from('study_task_photos').select('id,task_id,storage_path').in('task_id',tasks.map(t=>t.id)).order('id')) : [];
    for(const p of photos) { const {data,error} = await db.storage.from('runningmate-proofs').createSignedUrl(p.storage_path,600); if(error) throw error; p.url=data.signedUrl; delete p.storage_path; }
    const week=sessions.map(s=>({...s,tasks:tasks.filter(t=>t.session_id===s.id).map(t=>({...t,photos:photos.filter(p=>p.task_id===t.id).map(p=>({id:p.id,url:p.url}))}))}));
    return {member:true,today:week.find(s=>s.session_date===today),week};
  }
  if(req.action === 'runningmate_submit') {
    const {data:task,error} = await db.from('study_session_tasks').select('id,session_id,status,proof_required').eq('id',req.task_id).single(); if(error) throw new Error('과제를 찾지 못했습니다');
    const {data:s,error:se} = await db.from('study_sessions').select('id,status').eq('id',task.session_id).eq('student_id',studentId).eq('session_type','runningmate').eq('session_date',today).single();
    if(se || s.status !== 'in_progress' || !['todo','redo'].includes(task.status)) throw new Error('등원 후 오늘 할 일 또는 다시 하기 과제만 제출할 수 있습니다');
    const countError=proofCountError(req.photos.length,task.proof_required); if(countError) throw new Error(countError);
    const decoded=req.photos.map(p=>({bytes:imageBytes(p.content,p.content_type),mime:p.content_type}));
    const paths: string[]=[];
    try {
      for(const p of decoded) {
        const ext=p.mime==='image/png'?'png':p.mime==='image/webp'?'webp':'jpg';
        const path=`${studentId}/${task.id}/${Date.now()}-${crypto.randomUUID()}.${ext}`;
        const {error:uploadError}=await db.storage.from('runningmate-proofs').upload(path,p.bytes,{contentType:p.mime,upsert:false}); if(uploadError) throw uploadError; paths.push(path);
      }
      const {data:old,error:saveError}=await db.rpc('submit_runningmate_task',{p_student_id:studentId,p_task_id:task.id,p_paths:paths}); if(saveError) throw saveError;
      if(old?.length) await db.storage.from('runningmate-proofs').remove(old);
      return {success:true};
    } catch(e) { if(paths.length) await db.storage.from('runningmate-proofs').remove(paths); throw e; }
  }
  const {data:s,error} = await db.from('study_sessions').select('id,status').eq('id',req.session_id).eq('student_id',studentId).eq('session_type','runningmate').eq('session_date',today).single();
  if(error) throw new Error('오늘의 러닝메이트 기록을 찾지 못했습니다');
  const expected=req.action==='runningmate_start'?'scheduled':'in_progress';
  if(s.status!==expected) throw new Error('이미 처리되었거나 지금 사용할 수 없는 버튼입니다');
  const changes=req.action==='runningmate_start'?{status:'in_progress',actual_start_at:new Date().toISOString()}:{status:'completed',actual_end_at:new Date().toISOString(),net_study_minutes:req.net_study_minutes};
  const {data:changed,error:saveError}=await db.from('study_sessions').update({...changes,updated_at:new Date().toISOString()}).eq('id',s.id).eq('student_id',studentId).eq('status',expected).select('id');
  if(saveError) throw saveError; if(!changed?.length) throw new Error('기록이 변경되었습니다. 새로고침해 주세요');
  // Next opening carries unfinished tasks atomically; do not create a future day early.
  return {success:true};
}

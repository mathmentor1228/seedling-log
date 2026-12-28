import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Link } from 'react-router-dom';
export function RunningmateStaffShortcut() { const query=useQuery({queryKey:['runningmate-pending'],queryFn:async()=>{const {count,error}=await supabase.from('runningmate_week_plans').select('id',{count:'exact',head:true}).eq('status','submitted');if(error)throw error;return count||0;},refetchInterval:30000});return <Link className="inline-flex rounded-md border px-3 py-2 text-sm font-medium text-primary" to="/study-sessions?view=runningmate&rm_board=planner">겨울 러닝메이트 관리 {query.isError?'· 승인 대기 조회 실패':query.data?`· 승인 대기 ${query.data}건`:''} →</Link>; }

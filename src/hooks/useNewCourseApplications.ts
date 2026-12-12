// COURSE-APPLY-V1: 사이드바 "수강신청 현황" 배지 (상태가 '접수'인 건수). 원장만 센다.
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';

export const NEW_COURSE_APPLICATIONS_KEY = ['course-applications', 'new-count'] as const;

export function useNewCourseApplications(enabled: boolean) {
  const { data } = useQuery({
    queryKey: NEW_COURSE_APPLICATIONS_KEY,
    enabled,
    staleTime: 60_000,
    queryFn: async () => {
      const { count, error } = await supabase
        .from('course_applications')
        .select('id', { count: 'exact', head: true })
        .eq('status', '접수');
      if (error) throw error;
      return count ?? 0;
    },
  });
  return enabled ? data ?? 0 : 0;
}

REVOKE ALL ON public.runningmate_members,public.study_task_photos FROM anon;
REVOKE INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER ON public.study_task_photos FROM authenticated;
ALTER TABLE public.course_applications ADD COLUMN original_submission jsonb, ADD COLUMN added_by_admin boolean NOT NULL DEFAULT false;
GRANT INSERT ON public.course_applications TO authenticated;
CREATE POLICY "Admins insert course applications" ON public.course_applications FOR INSERT TO authenticated WITH CHECK ((SELECT public.has_role((SELECT auth.uid()), 'admin'::public.app_role)) AND added_by_admin AND original_submission IS NULL);
CREATE FUNCTION public.preserve_course_application_original() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  NEW.added_by_admin := OLD.added_by_admin;
  NEW.original_submission := OLD.original_submission;
  IF (to_jsonb(NEW) - ARRAY['status','admin_note','student_id','original_submission']) IS DISTINCT FROM (to_jsonb(OLD) - ARRAY['status','admin_note','student_id','original_submission']) AND OLD.original_submission IS NULL THEN
    NEW.original_submission := to_jsonb(OLD) - ARRAY['original_submission'];
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER preserve_course_application_original BEFORE UPDATE ON public.course_applications FOR EACH ROW EXECUTE FUNCTION public.preserve_course_application_original();
DROP POLICY IF EXISTS "Authenticated can read report_templates" ON public.report_templates;
CREATE POLICY "Staff can read report_templates" ON public.report_templates
  FOR SELECT TO authenticated USING ((SELECT public.is_staff()));
CREATE TABLE public.tuition_dday_exclusions (
 student_id uuid PRIMARY KEY REFERENCES public.students(id) ON DELETE CASCADE,
 created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, DELETE ON public.tuition_dday_exclusions TO authenticated;
GRANT ALL ON public.tuition_dday_exclusions TO service_role;
ALTER TABLE public.tuition_dday_exclusions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admin manages day-before exclusions" ON public.tuition_dday_exclusions FOR ALL TO authenticated USING (public.has_role(auth.uid(), 'admin')) WITH CHECK (public.has_role(auth.uid(), 'admin'));
COMMENT ON TABLE public.tuition_dday_exclusions IS 'Admin-only persistent exclusions from day-before tuition notices; does not affect overdue notices or billing.';
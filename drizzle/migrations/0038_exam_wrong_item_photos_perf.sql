CREATE INDEX IF NOT EXISTS exam_wrong_item_photos_student_idx ON public.exam_wrong_item_photos (student_id);
DROP POLICY "admin teacher delete exam_wrong_item_photos" ON public.exam_wrong_item_photos;
CREATE POLICY "admin teacher delete exam_wrong_item_photos" ON public.exam_wrong_item_photos
  FOR DELETE TO authenticated
  USING ((select public.has_role((select auth.uid()), 'admin'::app_role)) OR (select public.has_role((select auth.uid()), 'teacher'::app_role)));
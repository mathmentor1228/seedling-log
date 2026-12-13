type CounselStudent = {
  school_level: string | null;
  grade_year: number | null;
  school: string | null;
  grade: string | null;
  enrollment_status: string | null;
};

/** Current grade only; do not promote students to the next school year. */
export function isCounselRosterStudent(student: CounselStudent): boolean {
  if (!['재학', '재등원'].includes(student.enrollment_status || '')) return false;
  const level = student.school_level?.trim();
  const isHigh = level ? level.startsWith('고') : /고(?:등학교)?$/.test(student.school?.trim() || '') || /^고[123]/.test(student.grade || '');
  const grade = student.grade_year ?? Number(student.grade?.match(/^(?:고)?([123])(?:학년)?$/)?.[1]);
  return isHigh && (grade === 1 || grade === 2);
}
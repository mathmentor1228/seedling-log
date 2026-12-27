import { validateCourseApplication, type CourseApplication, type CourseApplicationInput } from './courseApplications';

export type ApplicationContactSource = 'parent' | 'student';

export function contactForStudent(
  student: { parent_phone?: string | null; student_phone?: string | null; phone?: string | null } | undefined,
  source: ApplicationContactSource,
): Pick<CourseApplicationInput, 'phone' | 'applicant'> {
  if (source === 'student') {
    return { phone: student?.student_phone || student?.phone || '', applicant: '학생' };
  }
  return { phone: student?.parent_phone || '', applicant: '학부모' };
}

export function validateAdminApplication(input: CourseApplicationInput) {
  const result = validateCourseApplication(input);
  if (result.ok === false) throw new Error(Object.values(result.errors).join('\n'));
  return result.data;
}

export function applicationContent(a: CourseApplicationInput | CourseApplication): CourseApplicationInput {
  return { student_name: a.student_name, phone: a.phone, applicant: a.applicant === '학부모' || a.applicant === '학생' ? a.applicant : null, grade: a.grade,
    regular: a.regular, special: a.special, running_mate: a.running_mate, sibling: a.sibling,
    monthly_total: a.monthly_total, special_total: a.special_total, summary_text: a.summary_text };
}

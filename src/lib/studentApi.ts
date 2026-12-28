// STUDENT-APP-V1: API helper for student app (uses edge function to bypass RLS)
import { supabase } from '@/integrations/supabase/client';
import type { ClassFeedback, GradeRow, GradeSystem, Retro, ReviewMethod } from '@/lib/examRetro';
import type { RunningmateData } from '@/lib/runningmate';

export type CounselSlot = { id: string; date: string; start: string; end: string; state: 'open' | 'full' | 'mine' };
export type CounselState = {
  cycle: { year: number; period: string } | null; eligible: boolean; needs_paper?: boolean; submitted: boolean; pending: number; redo: boolean; slots_open: boolean;
  booking: { id: string; slot_id: string; topics: string[]; topic_note: string | null; date: string; start: string; end: string; can_change: boolean } | null;
  no_time: string | null;
};

const STORAGE_KEY = 'student_session';

interface StudentSession {
  id: string;
  name: string;
  student_code: string;
  grade: string | null;
  school: string | null;
  token: string;
  expires_at: string;
}

function getStudentSession(): StudentSession | null {
  const stored = localStorage.getItem(STORAGE_KEY);
  if (!stored) return null;
  
  try {
    const session = JSON.parse(stored) as StudentSession;
    if (new Date(session.expires_at) > new Date()) {
      return session;
    }
    localStorage.removeItem(STORAGE_KEY);
    return null;
  } catch {
    localStorage.removeItem(STORAGE_KEY);
    return null;
  }
}

export async function studentApiCall<T = any>(
  action: string,
  params: Record<string, any> = {}
): Promise<{ data: T | null; error: string | null }> {
  const session = getStudentSession();
  
  if (!session) {
    return { data: null, error: 'No session' };
  }

  try {
    const { data, error } = await supabase.functions.invoke('student-data', {
      body: {
        action,
        student_id: session.id,
        student_token: session.token,
        ...params,
      },
    });

    if (error) {
      console.error('studentApiCall error:', error);
      // 서버가 이유를 적어 보낸 경우(예: "방금 마감됐어요")에는 그 문구를 그대로 보여 준다
      try { const body = await (error as any).context?.json?.(); if (body?.error) return { data: null, error: String(body.error) }; } catch { /* 본문 없음 */ }
      return { data: null, error: error.message };
    }

    if (data?.error) {
      return { data: null, error: data.error };
    }

    return { data, error: null };
  } catch (e) {
    console.error('studentApiCall exception:', e);
    return { data: null, error: 'Network error' };
  }
}

// STUDENT-UPLOAD-V2: base64 encode a File/Blob for secure server-side upload
export function fileToBase64(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const res = reader.result as string;
      resolve(res.includes(',') ? res.split(',')[1] : res);
    };
    reader.onerror = () => reject(new Error('READ_ERROR'));
    reader.readAsDataURL(file);
  });
}

// Convenience functions
export const studentApi = {
  uploadFile: (params: {
    bucket: string;
    homework_id?: string;
    content: string;
    content_type: string;
    ext?: string;
  }) => studentApiCall<{ path: string; url: string; bucket: string }>('upload_file', params),

  // EXAM-PAPER-STUDENT-V1: 학생이 자기 시험지(사진·PDF)를 올린다 — 서버가 시험지 저장소에 대신 저장한다
  uploadExamPaper: (params: { result_id?: string; subject?: string; exam_year?: number; semester?: '1' | '2'; exam_kind?: 'a' | 'b'; content: string; content_type: string; ext?: string }) =>
    studentApiCall<{ success: boolean; path: string; result_id: string }>('upload_exam_paper', params),

  deleteExamPaper: (pdfId: string) =>
    studentApiCall<{ success: boolean }>('delete_exam_paper', { pdf_id: pdfId }),

  signUrls: (urls: string[]) =>
    studentApiCall<{ signed: Record<string, string> }>('sign_urls', { urls }),


  getDashboard: () => studentApiCall<{
    total_points: number;
    /** EXAM-PARTICIPANTS-V1: 미응시로 확정된 시험이 남아 있으면 true → 시험 D-day 배너 숨김 */
    hide_exam_schedule?: boolean;
    /** EXAM-SELF-REVIEW-V1: 점수는 들어왔는데 셀프 피드백을 아직 안 낸 시험 수 */
    exam_self_review_pending?: number;
    exam_counsel?: CounselState | null;
    pending_homework: any[];
    upcoming_classes: any[];
    vocab_schedules?: any[];
    vocab_results?: any[];
    vocab_setting?: any;
    guerrilla_alerts?: any[];
    test_schedules?: any[];
    supplementary_lessons?: any[];
  }>('dashboard'),

  getHomeworkList: () => studentApiCall<{ homework: any[] }>('homework_list'),

  getHomeworkSubmission: (homeworkId: string) =>
    studentApiCall<{ submission: any | null }>('homework_submission', { homework_id: homeworkId }),

  submitHomework: (homeworkId: string, imageUrl: string | null, submissionText: string | null, audioUrl: string | null = null) =>
    studentApiCall<{ success: boolean }>('submit_homework', {
      homework_id: homeworkId,
      image_url: imageUrl,
      submission_text: submissionText,
      audio_url: audioUrl,
    }),

  getPointsHistory: () => studentApiCall<{
    total_points: number;
    history: any[];
  }>('points_history'),

  getSchedule: () => studentApiCall<{ schedule: any[] }>('schedule'),

  getFeedback: () => studentApiCall<{ feedback: any[] }>('feedback'),

  getWeeklyReports: () => studentApiCall<{ reports: any[] }>('weekly_reports'),

  /** EXAM-SELF-REVIEW-V1 (vault 19 §21): 내 시험 돌아보기 — 점수·시험지·틀린 번호·이유·다짐 */
  getExamSelfReviews: () => studentApiCall<{
    reviews: Array<{
      id: string; subject: string; exam_type: string | null; exam_date: string | null; exam_year: number | null; exam_period: string | null;
      actual_score: number | null; previous_score: number | null; school_name: string | null;
      pdfs: Array<{ id: string; title: string | null; url: string | null; source?: string | null }>;
      items: Array<{ item_number: number; reason: string | null; memo: string | null; source: 'student' | 'teacher' }>;
      total_items: number | null; student_reflection: string | null; student_submitted_at: string | null; counseled_at: string | null;
      published_at: string | null; final_text: string | null; academy_action_text: string | null; locked: boolean;
      counsel_subject?: boolean; retro?: Partial<Retro> | null; class_feedback?: Partial<ClassFeedback> | null; redo_requested?: boolean;
      /** EXAM-RETRO-NO-PAPER-V1: 돌아보기 방법과 그 방법으로 적은 것 */
      review_method?: ReviewMethod; summary?: string | null; summary_reasons?: string[]; reported_wrong_count?: number | null; self_score?: number | null;
      wrong_photos?: Array<{ id: string; url: string | null; item_number: number | null; reason: string | null; memo: string | null }>;
    }>;
    counsel?: CounselState;
    tags: Array<{ subject: string; code: string; label: string; sort_order: number }>;
  }>('exam_self_reviews'),

  submitExamSelfReview: (params: { result_id: string; items: Array<{ item_number: number; reason: string | null; memo?: string | null }>; reflection: string; total_items?: number | null; retro?: Partial<Retro>; class_feedback?: Partial<ClassFeedback>;
    method?: ReviewMethod; photos?: Array<{ id: string; item_number: number | null; reason: string | null; memo: string | null }>; no_wrong?: boolean;
    summary?: string; summary_reasons?: string[]; reported_wrong_count?: number | null; self_score?: number | null }) =>
    studentApiCall<{ success: boolean; wrong_count: number }>('submit_exam_self_review', params),

  /** EXAM-RETRO-NO-PAPER-V1 (요청 #43): 방법을 골라 돌아보기를 시작하거나(과목·시험), 열려 있는 돌아보기의 방법을 바꾼다(result_id) */
  startExamReview: (params: { method: ReviewMethod } & ({ result_id: string } | { subject: string; exam_year: number; semester: '1' | '2'; exam_kind: 'a' | 'b' })) =>
    studentApiCall<{ success: boolean; result_id: string; method: ReviewMethod; existing?: boolean }>('start_exam_review', params),
  uploadWrongItemPhoto: (params: { result_id: string; content: string; content_type: string; ext?: string }) =>
    studentApiCall<{ success: boolean; id: string }>('upload_wrong_item_photo', params),
  deleteWrongItemPhoto: (photoId: string) => studentApiCall<{ success: boolean }>('delete_wrong_item_photo', { photo_id: photoId }),

  // EXAM-RETRO-COUNSEL-V1 (요청 #42): 1:1 상담 신청 · 성적 올리기
  getExamCounselSlots: () => studentApiCall<CounselState & { slots: CounselSlot[] }>('exam_counsel_slots'),
  bookExamCounsel: (params: { slot_id: string; topics: string[]; topic_note: string | null }) => studentApiCall<{ success: boolean; changed: boolean }>('book_exam_counsel', params),
  cancelExamCounsel: () => studentApiCall<{ success: boolean }>('cancel_exam_counsel'),
  saveExamCounselNoTime: (note: string) => studentApiCall<{ success: boolean }>('exam_counsel_no_time', { note }),
  getSchoolGrades: () => studentApiCall<{ grades: Array<GradeRow & { grade_system: GradeSystem; source: string }>; desired_track: string | null; upload_count: number; grade_system: GradeSystem; school_level: string | null; grade_year: number | null }>('school_grades'),
  saveSchoolGrades: (params: { rows: GradeRow[]; grade_system: GradeSystem; source: 'photo' | 'manual'; desired_track: string | null }) => studentApiCall<{ success: boolean; count: number }>('save_school_grades', params),
  /** 성적표 사진·PDF를 올린다. 사진이면 읽은 표(rows)를 돌려주고, 읽지 못하면 rows 가 null 이다(원본은 저장됨). */
  uploadGradeSheet: async (params: { content: string; content_type: string; grade_system: GradeSystem }): Promise<{ data: { saved: boolean; rows: GradeRow[] | null; reason: string | null } | null; error: string | null }> => {
    const session = getStudentSession();
    if (!session) return { data: null, error: 'No session' };
    const { data, error } = await supabase.functions.invoke('student-grade-sheet', { body: { student_id: session.id, student_token: session.token, ...params } });
    if (error) {
      try { const body = await (error as any).context?.json?.(); if (body?.error) return { data: null, error: String(body.error) }; } catch { /* 본문 없음 */ }
      return { data: null, error: '올리지 못했어요. 다시 시도해 주세요' };
    }
    return { data, error: null };
  },

  getExamReviews: (examYear?: number | null) => studentApiCall<{
    reviews: any[];
    school_report?: any | null;
    deep_reports?: any[];
    available_years?: number[];
    selected_exam_year?: number | null;
  }>('exam_reviews', examYear ? { exam_year: examYear } : {}),

  saveExamSelfCheck: (reviewId: string, itemNumber: number, answers: {
    remembered: boolean | null;
    conceptConfused: boolean | null;
    academyHelped: boolean | null;
    needMore: string;
    customReason?: string;
    selfErrorTypes: string[];
  }) => studentApiCall<{ success: boolean }>('save_exam_self_check', {
    review_id: reviewId,
    item_number: itemNumber,
    answers,
  }),

  completeExamSelfCheck: (reviewId: string) =>
    studentApiCall<{ success: boolean; points_awarded: number }>('complete_exam_self_check', { review_id: reviewId }),

  getVocabCards: () => studentApiCall<{ sets: any[]; completions: any[]; test_level?: number; test_time_limit?: number | null; active_test_assignment?: any | null; enhanced_features_enabled?: boolean }>('vocab_cards'),

  // AUTOVOCA-SPRINT2-A2/A3: 단어별 숙련도 + "오늘 복습할 단어" 큐
  getVocabMastery: () => studentApiCall<{
    mastery: any[];
    total_words: number;
    mastered_count: number;
    due_count: number;
    due_words: { english: string; meaning: string | null; level: number }[];
    level_distribution: number[];
  }>('vocab_mastery'),

  submitVocabCompletion: (
    wordSetIds: string[],
    correctCount: number,
    wrongCount: number,
    totalCount: number,
    mode: string,
    isSelfTest: boolean = false,
    testSource: string = 'assigned',
    extra?: {
      startedAt?: string;
      finishedAt?: string;
      durationSeconds?: number;
      expectedSeconds?: number;
      options?: Record<string, any>;
      wordResults?: { english: string; meaning?: string | null; correct: boolean }[];
    }
  ) =>
    studentApiCall<{ success: boolean }>('submit_vocab_completion', {
      word_set_ids: wordSetIds,
      correct_count: correctCount,
      wrong_count: wrongCount,
      total_count: totalCount,
      mode,
      is_self_test: isSelfTest,
      test_source: testSource,
      started_at: extra?.startedAt ?? null,
      finished_at: extra?.finishedAt ?? null,
      duration_seconds: extra?.durationSeconds ?? null,
      expected_seconds: extra?.expectedSeconds ?? null,
      self_test_options: extra?.options ?? null,
      word_results: extra?.wordResults ?? null,
    }),

  getMathQuizzes: () => studentApiCall<{ quizzes: any[]; submissions: any[] }>('math_quizzes'),

  submitMathQuiz: (quizId: string, conceptId: string, imageUrls: string[]) =>
    studentApiCall<{ submission_id: string; grading: any; points_awarded: number }>('submit_math_quiz', {
      quiz_id: quizId,
      concept_id: conceptId,
      image_urls: imageUrls,
    }),

  getExamPrepSchedules: () => studentApiCall<any[]>('exam_prep_schedules'),

  confirmExamPrepSchedule: (scheduleId: string) =>
    studentApiCall<{ success: boolean }>('confirm_exam_prep', { schedule_id: scheduleId }),

  // Study sessions
  getRunningmateMember: () => studentApiCall<{ member: boolean }>('runningmate_member'),
  getRunningmateDay: () => studentApiCall<RunningmateData>('runningmate_day'),
  startRunningmate: (sessionId: string) => studentApiCall<{ success: boolean }>('runningmate_start', { session_id: sessionId }),
  endRunningmate: (sessionId: string, minutes: number) => studentApiCall<{ success: boolean }>('runningmate_end', { session_id: sessionId, net_study_minutes: minutes }),
  submitRunningmate: (taskId: string, photos: { content: string; content_type: string; kind?: string }[]) => studentApiCall<{ success: boolean }>('runningmate_submit', { task_id: taskId, photos }),
  getStudySessions: () => studentApiCall<{ sessions: any[]; vocab_assignments: any[] }>('study_sessions'),

  startStudySession: (sessionId: string) =>
    studentApiCall<{ success: boolean }>('start_study_session', { session_id: sessionId }),

  endStudySession: (sessionId: string) =>
    studentApiCall<{ success: boolean }>('end_study_session', { session_id: sessionId }),

  toggleStudyTask: (sessionId: string, taskId: string, completed: boolean) =>
    studentApiCall<{ success: boolean }>('toggle_study_task', { session_id: sessionId, task_id: taskId, completed }),

  // Math Question Room
  getMathQuestions: () => studentApiCall<{ questions: any[]; daily_count: number }>('math_questions_list'),

  submitMathQuestion: (params: {
    title: string;
    description: string | null;
    photo_problem_url: string;
    photo_solution_url: string;
    grade: string;
    subject: string;
    source_text: string;
  }) => studentApiCall<{ success: boolean; question_id: string }>('submit_math_question', params),
};

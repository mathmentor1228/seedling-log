import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { lazy, Suspense } from "react";
import { AuthProvider } from "@/lib/auth";
import { Loader2 } from "lucide-react";
import { StudentAuthProvider } from "@/lib/studentAuth";
import { CompatRedirect } from "@/components/CompatRedirect";

const Index = lazy(() => import("./pages/Index"));
const Auth = lazy(() => import("./pages/Auth"));

const VocabTestViewPage = lazy(() => import("./pages/VocabTestViewPage"));
const QuizPrintPage = lazy(() => import("./pages/QuizPrintPage"));
const QuizSubmitPage = lazy(() => import("./pages/QuizSubmitPage"));
const NotFound = lazy(() => import("./pages/NotFound"));
const TrialSignup = lazy(() => import("./pages/TrialSignup"));
const PublicReport = lazy(() => import("./pages/PublicReport"));
const IntensiveApplyPage = lazy(() => import("./pages/IntensiveApplyPage"));
const ClassSignupPage = lazy(() => import("./pages/ClassSignupPage"));
const ClassSignupAdminPage = lazy(() => import("./pages/ClassSignupAdminPage"));
const SignupHubPage = lazy(() => import("./pages/SignupHubPage"));
const ExamSchoolSettingsPage = lazy(() => import("./pages/ExamSchoolSettingsPage"));
const IntensiveApplicationsPage = lazy(() => import("./pages/IntensiveApplicationsPage"));
const CourseApplicationsPage = lazy(() => import("./pages/CourseApplicationsPage"));
const ParentPortal = lazy(() => import("./pages/ParentPortal"));
const PayInfo = lazy(() => import("./pages/PayInfo"));
const PayRequest = lazy(() => import("./pages/PayRequest"));
const ParentNotifications = lazy(() => import("./pages/ParentNotifications"));
const ParentSurveyPage = lazy(() => import("./pages/ParentSurveyPage"));
const MentorMapPublicPage = lazy(() => import("./pages/MentorMapPublicPage"));
const AdminMentorMapPage = lazy(() => import("./pages/AdminMentorMapPage"));
const ConsultationReservationPage = lazy(() => import("./pages/ConsultationReservationPage"));
const AutonomousStudySurveyPage = lazy(() => import("./pages/AutonomousStudySurveyPage"));
const AdminAutonomousStudySurveyPage = lazy(() => import("./pages/AdminAutonomousStudySurveyPage"));
const StudentLayout = lazy(() =>
  import("@/components/student/StudentLayout").then((m) => ({ default: m.StudentLayout }))
);


const DashboardPage = lazy(() => import("./pages/DashboardPage"));
const PrincipalDashboard = lazy(() => import("./pages/PrincipalDashboard"));
const TeacherDashboard = lazy(() => import("./pages/TeacherDashboard"));
const AssistantDashboardPage = lazy(() => import("./pages/AssistantDashboardPage"));
const ParentDashboardPage = lazy(() => import("./pages/ParentDashboardPage"));
const StudentsPage = lazy(() => import("./pages/StudentsPage"));
const StudentKartePage = lazy(() => import("./pages/StudentKartePage"));
const AdmissionsPipelinePage = lazy(() => import("./pages/AdmissionsPipelinePage"));
const UnclosedLessonsPage = lazy(() => import("./pages/UnclosedLessonsPage"));
const DataQualityPage = lazy(() => import("./pages/DataQualityPage"));
const TeacherChangesPage = lazy(() => import("./pages/TeacherChangesPage"));
const TeacherHandoverPage = lazy(() => import("./pages/TeacherHandoverPage"));

const ClassesPage = lazy(() => import("./pages/ClassesPage"));
const LessonsPage = lazy(() => import("./pages/LessonsPage"));
const ReportsPage = lazy(() => import("./pages/ReportsPage"));
const UserManagementPage = lazy(() => import("./pages/UserManagementPage"));
const TimetablePage = lazy(() => import("./pages/TimetablePage"));
const AssistantPage = lazy(() => import("./pages/AssistantPage"));
const StatsPage = lazy(() => import("./pages/StatsPage"));
const AttendanceBookPage = lazy(() => import("./pages/AttendanceBookPage"));
const AdminBriefingPage = lazy(() => import("./pages/AdminBriefingPage"));
const AdminReportPage = lazy(() => import("./pages/AdminReportPage"));
const AdminDailyOpsPage = lazy(() => import("./pages/AdminDailyOpsPage"));
const AdminOfficePage = lazy(() => import("./pages/AdminOfficePage"));
const AdminFeatureMapPage = lazy(() => import("./pages/AdminFeatureMapPage"));
const ParentLearningFeedbackPage = lazy(() => import("./pages/ParentLearningFeedbackPage"));
const TuitionPage = lazy(() => import("./pages/TuitionPage"));
const IncomeManagementPage = lazy(() => import("./pages/IncomeManagementPage"));
const TextbookPage = lazy(() => import("./pages/TextbookPage"));
const TextbookSettlementPage = lazy(() => import("./pages/TextbookSettlementPage"));
const ReportStatusPage = lazy(() => import("./pages/ReportStatusPage"));
const SchoolAnalysisPage = lazy(() => import("./pages/SchoolAnalysisPage"));
const VocabTestPage = lazy(() => import("./pages/VocabTestPage"));
const VocabTestGeneratorPage = lazy(() => import("./pages/VocabTestGeneratorPage"));
const SchoolExamArchivePage = lazy(() => import("./pages/SchoolExamArchivePage"));
const ExamBoardPage = lazy(() => import("./pages/ExamBoardPage"));
const ExamDirectionPage = lazy(() => import("./pages/ExamDirectionPage"));
const PlanPage = lazy(() => import("./pages/PlanPage"));
const PlanTodayPage = lazy(() => import("./pages/PlanTodayPage"));
const PlanPlannerPage = lazy(() => import("./pages/PlanPlannerPage"));
const PlanOverviewPage = lazy(() => import("./pages/PlanOverviewPage"));
const MathConceptPage = lazy(() => import("./pages/MathConceptPage"));
const ExamPrepPage = lazy(() => import("./pages/ExamPrepPage"));
const ExamHubPage = lazy(() => import("./pages/ExamHubPage"));
const StudySessionPage = lazy(() => import("./pages/StudySessionPage"));
const ExamReviewPage = lazy(() => import("./pages/ExamReviewPage"));
const ExamScoreTrendsPage = lazy(() => import("./pages/ExamScoreTrendsPage"));
const TestbankRecordsPage = lazy(() => import("./pages/TestbankRecordsPage"));
const QuizBulkUploadPage = lazy(() => import("./pages/QuizBulkUploadPage"));
const QuizLookupPage = lazy(() => import("./pages/QuizLookupPage"));
const LessonRecordPage = lazy(() => import("./pages/LessonRecordPage"));
const BatchLessonEntryPage = lazy(() => import("./pages/BatchLessonEntryPage"));
const QuickLessonEntryPage = lazy(() => import("./pages/QuickLessonEntryPage"));
const LessonCloseoutPage = lazy(() => import("./pages/LessonCloseoutPage"));
const SubjectMaterialPage = lazy(() => import("./pages/SubjectMaterialPage"));
const PrivateChannelPage = lazy(() => import("./pages/PrivateChannelPage"));
const ShareChannelPage = lazy(() => import("./pages/ShareChannelPage"));
const WorkLogsPage = lazy(() => import("./pages/WorkLogsPage"));
const StudentLogin = lazy(() => import("./pages/student/StudentLogin"));
const StudentDashboard = lazy(() => import("./pages/student/StudentDashboard"));
const StudentHomework = lazy(() => import("./pages/student/StudentHomework"));
const StudentPoints = lazy(() => import("./pages/student/StudentPoints"));
const StudentSchedule = lazy(() => import("./pages/student/StudentSchedule"));
const StudentFeedback = lazy(() => import("./pages/student/StudentFeedback"));
const StudentVocab = lazy(() => import("./pages/student/StudentVocab"));
const StudentMathQuiz = lazy(() => import("./pages/student/StudentMathQuiz"));
const StudentStudySession = lazy(() => import("./pages/student/StudentStudySession"));
const StudentExamReview = lazy(() => import("./pages/student/StudentExamReview"));

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      gcTime: 5 * 60_000,
      refetchOnWindowFocus: false,
      retry: 1,
    },
  },
});

const RouteLoading = () => (
  <div className="min-h-screen flex items-center justify-center bg-background">
    <Loader2 className="h-7 w-7 animate-spin text-primary" />
  </div>
);

const App = () => (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <Toaster />
      <Sonner />
      <BrowserRouter>
        <Suspense fallback={<RouteLoading />}>
        <Routes>
          {/* Public route - NO AuthProvider, accessible without login */}
          <Route path="/report/view" element={<PublicReport />} />
          <Route path="/summer-intensive" element={<IntensiveApplyPage />} />
          <Route path="/class-signup" element={<ClassSignupPage />} />
          <Route path="/parent" element={<ParentPortal />} />
          <Route path="/parent/survey" element={<ParentSurveyPage />} />
          <Route path="/parent-notify" element={<ParentNotifications />} />
          <Route path="/mentor-map" element={<MentorMapPublicPage />} />
          <Route path="/pay-info" element={<PayInfo />} />
          <Route path="/pay-request" element={<PayRequest />} />
          <Route path="/trial" element={<TrialSignup />} />
          <Route path="/vocab-test-view" element={<VocabTestViewPage />} />
          <Route path="/quiz-print" element={<QuizPrintPage />} />
          <Route path="/quiz-submit" element={<QuizSubmitPage />} />
          <Route path="/consultation" element={<ConsultationReservationPage />} />
          <Route path="/autonomous-study-survey" element={<AutonomousStudySurveyPage />} />


          {/* All authenticated routes */}
          <Route path="/*" element={
            <AuthProvider>
              <Suspense fallback={<RouteLoading />}>
                <Routes>
                  <Route path="/" element={<Index />} />
                  <Route path="/login" element={<Auth />} />
                  <Route path="/auth" element={<Navigate to="/login" replace />} />

                {/* Role-based dashboards */}
                <Route path="/principal" element={<PrincipalDashboard />} />
                <Route path="/teacher" element={<TeacherDashboard />} />
                <Route path="/assistant" element={<AssistantDashboardPage />} />
                <Route path="/parent-dashboard" element={<ParentDashboardPage />} />

                {/* Student App Routes */}
                <Route path="/student/login" element={
                  <StudentAuthProvider><StudentLogin /></StudentAuthProvider>
                } />
                <Route path="/student" element={
                  <StudentAuthProvider><StudentLayout><StudentDashboard /></StudentLayout></StudentAuthProvider>
                } />
                <Route path="/student/homework" element={
                  <StudentAuthProvider><StudentLayout><StudentHomework /></StudentLayout></StudentAuthProvider>
                } />
                <Route path="/student/homework/:homeworkId" element={
                  <StudentAuthProvider><StudentLayout><StudentHomework /></StudentLayout></StudentAuthProvider>
                } />
                <Route path="/student/points" element={
                  <StudentAuthProvider><StudentLayout><StudentPoints /></StudentLayout></StudentAuthProvider>
                } />
                <Route path="/student/schedule" element={
                  <StudentAuthProvider><StudentLayout><StudentSchedule /></StudentLayout></StudentAuthProvider>
                } />
                <Route path="/student/feedback" element={
                  <StudentAuthProvider><StudentLayout><StudentFeedback /></StudentLayout></StudentAuthProvider>
                } />
                <Route path="/student/vocab" element={
                  <StudentAuthProvider><StudentLayout><StudentVocab /></StudentLayout></StudentAuthProvider>
                } />
                <Route path="/student/math-quiz" element={
                  <StudentAuthProvider><StudentLayout><StudentMathQuiz /></StudentLayout></StudentAuthProvider>
                } />
                <Route path="/student/exam-review" element={
                  <StudentAuthProvider><StudentLayout><StudentExamReview /></StudentLayout></StudentAuthProvider>
                } />
                <Route path="/student/study" element={
                  <StudentAuthProvider><StudentLayout><StudentStudySession /></StudentLayout></StudentAuthProvider>
                } />

                {/* Admin App Routes */}
                <Route path="/dashboard" element={<DashboardPage />} />
                <Route path="/students" element={<StudentsPage />} />
                <Route path="/students/:studentId/karte" element={<StudentKartePage />} />
                <Route path="/admin/admissions" element={<AdmissionsPipelinePage />} />
                <Route path="/admin/unclosed" element={<UnclosedLessonsPage />} />
                <Route path="/admin/data-quality" element={<DataQualityPage />} />
                <Route path="/admin/teacher-changes" element={<TeacherChangesPage />} />
                <Route path="/admin/teacher-handover" element={<TeacherHandoverPage />} />

                <Route path="/admin/feature-map" element={<AdminFeatureMapPage />} />
                <Route path="/classes" element={<ClassesPage />} />
                <Route path="/lessons" element={<LessonsPage />} />
                <Route path="/lessons/batch" element={<BatchLessonEntryPage />} />
                <Route path="/lessons/quick" element={<QuickLessonEntryPage />} />
                <Route path="/lessons/close" element={<LessonCloseoutPage />} />
                <Route path="/lessons/record/new" element={<LessonRecordPage />} />
                <Route path="/lessons/record/:recordId" element={<LessonRecordPage />} />
                <Route path="/reports" element={<ReportsPage />} />
                
                <Route path="/admin/users" element={<UserManagementPage />} />
                <Route path="/timetable" element={<TimetablePage />} />
                {/* ASSISTANT-MERGE-V1: 대표 URL = /assistant-requests, /assistant-tasks 는 호환 주소 */}
                <Route path="/assistant-requests" element={<AssistantPage />} />
                <Route path="/assistant-tasks" element={<CompatRedirect to="/assistant-requests" />} />
                <Route path="/stats" element={<StatsPage />} />
                <Route path="/admin/attendance-book" element={<AttendanceBookPage />} />
                <Route path="/admin/briefing" element={<AdminBriefingPage />} />
                <Route path="/admin/report" element={<AdminReportPage />} />
                <Route path="/admin/daily" element={<AdminDailyOpsPage />} />
                <Route path="/admin/office" element={<AdminOfficePage />} />
                <Route path="/admin/parent-learning-feedback" element={<ParentLearningFeedbackPage />} />
                <Route path="/admin/mentor-map" element={<AdminMentorMapPage />} />
                <Route path="/admin/tuition" element={<TuitionPage />} />
                <Route path="/admin/income" element={<IncomeManagementPage />} />
                <Route path="/textbooks" element={<TextbookPage />} />
                <Route path="/admin/textbook-settlements" element={<TextbookSettlementPage />} />
                <Route path="/reports/status" element={<ReportStatusPage />} />
                <Route path="/school-analysis" element={<SchoolAnalysisPage />} />
                <Route path="/vocab-test" element={<VocabTestPage />} />
                <Route path="/plan" element={<PlanPage />} />
                <Route path="/plan/overview" element={<PlanOverviewPage />} />
                <Route path="/plan/:designId/today" element={<PlanTodayPage />} />
                <Route path="/plan/:designId/planner" element={<PlanPlannerPage />} />
                <Route path="/exam" element={<ExamHubPage />} />
                <Route path="/exam-board" element={<ExamBoardPage />} />
                <Route path="/exam-board/principal" element={<ExamDirectionPage />} />
                <Route path="/admin/intensive-applications" element={<IntensiveApplicationsPage />} />
                <Route path="/course-applications" element={<CourseApplicationsPage />} />
          <Route path="/admin/signup-hub" element={<SignupHubPage />} />
          <Route path="/admin/class-signups" element={<ClassSignupAdminPage />} />
          <Route path="/admin/autonomous-study-survey" element={<AdminAutonomousStudySurveyPage />} />

                <Route path="/admin/exam-schools" element={<ExamSchoolSettingsPage />} />
                <Route path="/exam-archive" element={<SchoolExamArchivePage />} />
                <Route path="/exam-review" element={<ExamReviewPage />} />
                <Route path="/exam-trends" element={<ExamScoreTrendsPage />} />
                <Route path="/testbank" element={<TestbankRecordsPage />} />
                <Route path="/vocab-generator" element={<VocabTestGeneratorPage />} />
                <Route path="/materials/:subject" element={<SubjectMaterialPage />} />
                <Route path="/math-concepts" element={<MathConceptPage />} />
                <Route path="/quiz-bulk-upload" element={<QuizBulkUploadPage />} />
                <Route path="/quiz-lookup" element={<QuizLookupPage />} />
                <Route path="/exam-prep" element={<ExamPrepPage />} />
                <Route path="/study-sessions" element={<StudySessionPage />} />
                <Route path="/private-channel" element={<PrivateChannelPage />} />
                <Route path="/share" element={<ShareChannelPage />} />
                <Route path="/work-logs" element={<WorkLogsPage />} />
                  <Route path="*" element={<NotFound />} />
                </Routes>
              </Suspense>
            </AuthProvider>
          } />
        </Routes>
        </Suspense>
      </BrowserRouter>
    </TooltipProvider>
  </QueryClientProvider>
);

export default App;

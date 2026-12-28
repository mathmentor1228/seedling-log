import { ProtectedRoute } from '@/components/ProtectedRoute';
import { StudySessionManager } from '@/components/StudySessionManager';
import { RunningmateManager } from '@/components/runningmate/RunningmateManager';

export default function StudySessionPage() {
  return (
    <ProtectedRoute allowedRoles={['admin', 'teacher', 'assistant']}>
      <div className="space-y-3">
        <RunningmateManager />
        <StudySessionManager />
    </div>
    </ProtectedRoute>
  );
}

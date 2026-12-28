# Runningmate

- Extend study_sessions and study_session_tasks; never change the existing self-study, clinic, or test behavior.
- All student reads and writes go through authenticated student-data runningmate actions; task proof paths remain private and are signed only after student ownership is checked.
- Shared date, duration and photo-count rules live in supabase/functions/_shared/runningmateRules.ts and are re-exported from src/lib/runningmate.ts to keep the two screens consistent.
- Membership edits are admin-only; staff can manage tasks and review submissions. Bulk tasks and carry-over use atomic database functions to prevent partial saves and duplicate carried tasks.

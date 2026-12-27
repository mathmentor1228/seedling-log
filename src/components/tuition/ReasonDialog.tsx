import { useEffect, useState } from 'react';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { Loader2 } from 'lucide-react';
import { ReasonField } from './ReasonField';

// Confirm + required reason. Render as a sibling of other dialogs, never inside one.
export function ReasonDialog({ open, title, description, presets, confirmLabel, onClose, onConfirm }: { open: boolean; title: string; description: string; presets?: string[]; confirmLabel: string; onClose: () => void; onConfirm: (reason: string) => Promise<void> }) {
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (open) setReason(''); }, [open]);
  async function confirm() {
    setBusy(true);
    try { await onConfirm(reason.trim()); } finally { setBusy(false); }
  }
  return <AlertDialog open={open} onOpenChange={next => { if (!next && !busy) onClose(); }}>
    <AlertDialogContent>
      <AlertDialogHeader><AlertDialogTitle>{title}</AlertDialogTitle><AlertDialogDescription>{description}</AlertDialogDescription></AlertDialogHeader>
      <ReasonField value={reason} onChange={setReason} presets={presets} />
      <AlertDialogFooter>
        <AlertDialogCancel disabled={busy}>취소</AlertDialogCancel>
        <AlertDialogAction disabled={busy || !reason.trim()} onClick={e => { e.preventDefault(); confirm(); }}>{busy && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}{confirmLabel}</AlertDialogAction>
      </AlertDialogFooter>
    </AlertDialogContent>
  </AlertDialog>;
}

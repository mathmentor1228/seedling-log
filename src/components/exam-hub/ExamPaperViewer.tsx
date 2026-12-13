import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { ChevronLeft, ChevronRight, Loader2, ZoomIn, ZoomOut } from 'lucide-react';
import { getCachedSignedUrl } from '@/lib/signedUrlCache';
import type { ResultPdf } from './examHubUtils';

/** Read-only viewer: navigation stays within the selected exam, never across students. */
export function ExamPaperViewer({ pdf, title, papers = [], onSelect, onClose }: {
  pdf: ResultPdf | null; title: string; papers?: ResultPdf[];
  onSelect?: (pdf: ResultPdf) => void; onClose: () => void;
}) {
  const [loaded, setLoaded] = useState<{ id: string; url: string; image: boolean } | null>(null);
  const [failed, setFailed] = useState(false);
  const [imageReady, setImageReady] = useState(false);
  const [zoom, setZoom] = useState(1);
  const group = pdf ? papers.filter(p => p.result_id === pdf.result_id) : [];
  const files = pdf && !group.some(p => p.id === pdf.id) ? [pdf, ...group] : group;
  const index = files.findIndex(p => p.id === pdf?.id);
  const current = loaded?.id === pdf?.id ? loaded : null;

  useEffect(() => {
    let cancelled = false;
    setLoaded(null); setFailed(false); setImageReady(false); setZoom(1);
    if (!pdf) return;
    (async () => {
      try {
        const url = await getCachedSignedUrl('exam-results', pdf.storage_path, 3600);
        if (!url) throw new Error('missing file');
        let image = /\.(jpe?g|png|webp|gif|heic|heif)$/i.test(pdf.storage_path);
        // Older staff uploads may have a .pdf path but an image MIME type.
        if (!image) {
          const response = await fetch(url, { method: 'HEAD' });
          if (!response.ok) throw new Error('unavailable file');
          image = (response.headers.get('content-type') || '').startsWith('image/');
        }
        if (!cancelled) setLoaded({ id: pdf.id, url, image });
      } catch { if (!cancelled) setFailed(true); }
    })();
    return () => { cancelled = true; };
  }, [pdf?.id, pdf?.storage_path]);

  return (
    <Dialog open={!!pdf} onOpenChange={open => { if (!open) onClose(); }}>
      <DialogContent className="w-[calc(100vw-1rem)] max-w-5xl h-[90dvh] p-0 flex flex-col gap-0 overflow-hidden">
        <DialogHeader className="px-4 pt-4 pb-3 pr-12 border-b shrink-0">
          <DialogTitle className="text-sm">{title}</DialogTitle>
          <DialogDescription className="text-xs">파일 {index + 1} / {files.length} · {pdf?.drive_file_name || pdf?.display_title || '시험지'} · PDF의 페이지는 문서 안에서 넘겨 주세요.</DialogDescription>
        </DialogHeader>
        <div className="flex flex-wrap items-center gap-2 px-3 py-2 border-b shrink-0">
          <Button variant="outline" size="sm" disabled={!onSelect || index <= 0} onClick={() => onSelect?.(files[index - 1])}><ChevronLeft className="w-4 h-4 mr-1" />이전 파일</Button>
          <span className="text-xs tabular-nums" aria-live="polite">{index + 1} / {files.length}</span>
          <Button variant="outline" size="sm" disabled={!onSelect || index >= files.length - 1} onClick={() => onSelect?.(files[index + 1])}>다음 파일<ChevronRight className="w-4 h-4 ml-1" /></Button>
          {current?.image && <div className="flex items-center gap-1 sm:ml-auto">
            <Button variant="outline" size="sm" aria-label="시험지 축소" disabled={zoom <= 1} onClick={() => setZoom(z => Math.max(1, z - 0.25))}><ZoomOut className="w-4 h-4" /></Button>
            <Button variant="outline" size="sm" onClick={() => setZoom(1)}>화면에 맞춤</Button>
            <Button variant="outline" size="sm" aria-label="시험지 확대" disabled={zoom >= 3} onClick={() => setZoom(z => Math.min(3, z + 0.25))}><ZoomIn className="w-4 h-4" /></Button>
          </div>}
        </div>
        <div className="flex-1 min-h-0 min-w-0 overflow-auto bg-muted p-2" data-testid="exam-paper-surface">
          {failed ? <p role="alert" className="p-4 text-sm text-destructive">시험지 파일을 불러오지 못했어요. 다시 열어 주세요.</p>
            : !current ? <p role="status" className="flex items-center gap-2 p-4 text-sm text-muted-foreground"><Loader2 className="w-4 h-4 animate-spin" />불러오는 중</p>
            : current.image ? <>
              {!imageReady && <p role="status" className="text-xs text-muted-foreground">사진 불러오는 중</p>}
              <div className="flex items-center justify-center" style={{ width: `${zoom * 100}%`, height: `${zoom * 100}%` }}>
                <img key={current.id} src={current.url} alt={`시험지 파일 ${index + 1}`} className="block max-w-full max-h-full object-contain" onLoad={() => setImageReady(true)} onError={() => setFailed(true)} />
              </div>
            </> : <iframe key={current.id} title="시험지 PDF" src={`${current.url}#view=Fit&toolbar=1&navpanes=1`} className="w-full h-full border-0" onError={() => setFailed(true)} />}
        </div>
        <div className="flex gap-1.5 overflow-x-auto px-3 py-2 border-t shrink-0" aria-label="같은 시험의 첨부 파일">
          {files.map((p, i) => <Button key={p.id} variant={p.id === pdf?.id ? 'default' : 'outline'} size="sm" className="shrink-0" aria-pressed={p.id === pdf?.id} onClick={() => onSelect?.(p)} disabled={!onSelect && p.id !== pdf?.id}>{i + 1}번 파일</Button>)}
        </div>
        {current && <div className="px-4 py-2 border-t text-right shrink-0"><a href={current.url} target="_blank" rel="noreferrer" className="text-xs text-primary hover:underline">새 창에서 열기</a></div>}
      </DialogContent>
    </Dialog>
  );
}
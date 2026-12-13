import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ExamPaperViewer } from './ExamPaperViewer';
import type { ResultPdf } from './examHubUtils';

vi.mock('@/lib/signedUrlCache', () => ({ getCachedSignedUrl: vi.fn(async (_bucket, path) => `https://example.test/${path}`) }));
const paper = (id: string, path = `${id}.jpg`, result = 'exam-1'): ResultPdf => ({ id, result_id: result, storage_path: path, display_title: id, source: 'student', drive_file_name: null, drive_modified_at: null });
afterEach(() => vi.unstubAllGlobals());
describe('시험지 보기', () => {
  it('사진은 이미지로 열고 같은 시험의 모든 파일만 넘긴다', async () => {
    const papers = [paper('1'), paper('2'), paper('3'), paper('other', 'other.jpg', 'exam-2')];
    const select = vi.fn();
    render(<ExamPaperViewer pdf={papers[0]} title="가상 시험" papers={papers} onSelect={select} onClose={() => {}} />);
    expect(await screen.findByRole('img', { name: '시험지 파일 1' })).toBeTruthy();
    expect(screen.getAllByRole('button', { name: /번 파일$/ })).toHaveLength(3);
    fireEvent.click(screen.getByRole('button', { name: '다음 파일' }));
    expect(select).toHaveBeenCalledWith(papers[1]);
    expect(screen.getByRole('button', { name: '이전 파일' })).toBeDisabled();
  });
  it('PDF 확장자로 저장된 사진도 MIME으로 구별한다', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, headers: new Headers({ 'content-type': 'image/jpeg' }) })));
    render(<ExamPaperViewer pdf={paper('legacy', 'legacy.pdf')} title="가상 사진" onClose={() => {}} />);
    expect(await screen.findByRole('img', { name: '시험지 파일 1' })).toBeTruthy();
  });
  it('PDF는 전체 페이지에 맞춰 문서 보기로 연다', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, headers: new Headers({ 'content-type': 'application/pdf' }) })));
    render(<ExamPaperViewer pdf={paper('pdf', 'paper.pdf')} title="가상 PDF" onClose={() => {}} />);
    await waitFor(() => expect(screen.getByTitle('시험지 PDF')).toHaveAttribute('src', expect.stringContaining('#view=Fit')));
  });
});
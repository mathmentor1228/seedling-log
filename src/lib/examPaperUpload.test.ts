import { describe, expect, it } from 'vitest';
import { examPaperSelection } from './examPaperUpload';

describe('시험지 다중 선택', () => {
  const files = (n: number) => Array.from({ length: n }, (_, i) => new File(['photo'], `${i + 1}.jpg`, { type: 'image/jpeg' }));
  it('6장부터 10장까지도 선택한 순서와 파일을 전부 유지한다', () => {
    for (const n of [6, 10]) { const chosen = files(n); expect(examPaperSelection(chosen)).toEqual(chosen); }
  });
  it('10개를 넘기면 일부만 보내지 않고 다시 선택하도록 거절한다', () => {
    expect(() => examPaperSelection(files(11))).toThrow('10개까지');
  });
});
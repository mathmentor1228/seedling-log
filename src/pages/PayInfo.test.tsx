import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import PayInfo from './PayInfo';
import { encodeTuitionPayData } from '@/lib/tuitionDday';

const textbook = () => btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify({ s: '김하늘', a: 20000, n: '김하늘' })))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const open = (d: string) => render(<MemoryRouter initialEntries={[`/pay-info?d=${d}`]}><PayInfo /></MemoryRouter>);

describe('입금 안내 페이지', () => {
  it('수강료 링크는 수강료 제목과 신한 계좌를 보여 준다', () => {
    open(encodeTuitionPayData('김하늘', 330000, '2026-12'));
    expect(screen.getByRole('heading', { name: '수강료 입금 안내' })).toBeInTheDocument();
    expect(screen.getByText('신한은행 110-265-698329')).toBeInTheDocument();
    expect(screen.getByText('예금주 황은지')).toBeInTheDocument();
    expect(screen.getByText('330,000원')).toBeInTheDocument();
    expect(screen.queryByText(/카카오뱅크/)).toBeNull();
  });
  it('교재비 링크는 제목과 카카오뱅크 계좌가 그대로다', () => {
    open(textbook());
    expect(screen.getByRole('heading', { name: '교재비 입금 안내' })).toBeInTheDocument();
    expect(screen.getByText('카카오뱅크 3333156191775')).toBeInTheDocument();
    expect(screen.getByText('예금주 최윤기')).toBeInTheDocument();
    expect(screen.queryByText(/신한은행/)).toBeNull();
  });
});

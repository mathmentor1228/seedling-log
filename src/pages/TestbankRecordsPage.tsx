/* eslint-disable @typescript-eslint/no-explicit-any -- mb_* 테이블은 아직 생성 타입에 없어서 느슨하게 다룬다 */
import { ProtectedRoute } from '@/components/ProtectedRoute';
// TESTBANK-RECORDS-V1: 취약유형 문제은행 학생별 기록(선생님용). 원본은 원장 맥의 로컬 도구이고, 승인된 채점 결과가 ingest-testbank로 들어온다.
// 문항 원문과 정답은 DB에 없다. 문항 id와 유형 이름만 보여 준다.
import { useEffect, useMemo, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { Search } from 'lucide-react';

type Ev = { id: string; student_id: string; src: string; unit: string; q_type: string; item_id: string | null; ref: string | null; n: number; event_date: string; resolved_issue: number | null };
type Sub = { id: string; student_id: string; unit: string; step: number; total: number; wrong_nos: number[]; nowork_nos: number[]; unread_nos: number[]; submitted_label: string | null; submitted_date: string };
type Iss = { id: string; student_id: string; issue_no: number; issue_date: string; mode: string; item_ids: string[]; reasons: string[]; graded: boolean; wrong_nos: number[] };
type Student = { id: string; name: string; school: string | null; grade_year: number | null };

const UNIT_NAME: Record<string, string> = {
  '1-1-01': '거듭제곱과 거듭제곱근', '1-1-02': '지수의 확장', '1-1-03': '로그', '1-1-04': '상용로그',
  '1-2-01': '지수함수', '1-2-02': '로그함수', '1-2-03': '지수함수와 로그함수의 활용',
  '2-1-01': '일반각과 호도법', '2-1-02': '삼각함수', '2-1-03': '삼각함수의 그래프',
  '2-2-01': '사인법칙과 코사인법칙', '2-2-02': '삼각형의 넓이',
};
const unitLabel = (u: string) => `${u} ${UNIT_NAME[u] ?? ''}`.trim();
const SRC_LABEL: Record<string, string> = { workbook: '워크북 숙제', book: '교재', test_wrong: '테스트 오답', test_right: '테스트 정답', nowork: '풀이 없이 맞힘' };

// 로컬 앱(engine.py)과 같은 공식: 오답 1점, 테스트 오답 1.5점, 재시험 정답 -1점, 3주마다 반감. 풀이 없이 맞힌 문항은 점수에 넣지 않는다.
const WEIGHT: Record<string, number> = { workbook: 1, book: 1, test_wrong: 1.5, test_right: -1 };
const HALF_LIFE_DAYS = 21;
function daysBetween(a: string, b: string) { return Math.max(0, Math.round((new Date(a).getTime() - new Date(b).getTime()) / 86400000)); }

type Weak = { unit: string; type: string; score: number; wrong: number; right: number; last: string };
function computeWeak(events: Ev[], today: string): Weak[] {
  const acc = new Map<string, Weak>();
  for (const e of events) {
    if (e.src === 'nowork') continue;
    const k = `${e.unit}|${e.q_type}`;
    const a = acc.get(k) ?? { unit: e.unit, type: e.q_type, score: 0, wrong: 0, right: 0, last: e.event_date };
    a.score += WEIGHT[e.src] * Math.pow(0.5, daysBetween(today, e.event_date) / HALF_LIFE_DAYS) * e.n;
    if (e.src === 'test_right') a.right += e.n; else a.wrong += e.n;
    if (e.event_date > a.last) a.last = e.event_date;
    acc.set(k, a);
  }
  return [...acc.values()].map(a => ({ ...a, score: Math.round(Math.max(a.score, 0) * 100) / 100 })).sort((x, y) => y.score - x.score);
}

function nos(a: number[]) { return a.length ? a.join(', ') : '없음'; }

function TestbankRecordsContent() {
  const [events, setEvents] = useState<Ev[]>([]);
  const [subs, setSubs] = useState<Sub[]>([]);
  const [issues, setIssues] = useState<Iss[]>([]);
  const [students, setStudents] = useState<Record<string, Student>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [sel, setSel] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      setLoading(true);
      const db = supabase as any;
      const [e, s, i] = await Promise.all([
        db.from('mb_wrong_events').select('*').order('event_date', { ascending: false }).limit(5000),
        db.from('mb_homework_submissions').select('*').order('submitted_date', { ascending: false }).limit(2000),
        db.from('mb_issues').select('*').order('issue_date', { ascending: false }).limit(2000),
      ]);
      const err = e.error || s.error || i.error;
      if (err) { setError(err.message); setLoading(false); return; }
      setEvents((e.data ?? []) as Ev[]); setSubs((s.data ?? []) as Sub[]); setIssues((i.data ?? []) as Iss[]);
      const ids = Array.from(new Set([...(e.data ?? []), ...(s.data ?? []), ...(i.data ?? [])].map((r: any) => r.student_id)));
      if (ids.length) {
        const { data } = await supabase.from('students').select('id,name,school,grade_year').in('id', ids);
        const m: Record<string, Student> = {};
        (data ?? []).forEach((x: any) => (m[x.id] = x));
        setStudents(m);
      }
      setLoading(false);
    })();
  }, []);

  const today = new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
  const list = useMemo(() => {
    const q = search.trim();
    return Object.values(students)
      .filter(s => !q || s.name.includes(q))
      .map(s => {
        const w = computeWeak(events.filter(e => e.student_id === s.id), today);
        return { s, top: w[0], nSub: subs.filter(x => x.student_id === s.id).length };
      })
      .sort((a, b) => a.s.name.localeCompare(b.s.name, 'ko'));
  }, [students, events, subs, search, today]);

  const cur = sel ? students[sel] : null;
  const curEv = useMemo(() => events.filter(e => e.student_id === sel), [events, sel]);
  const weak = useMemo(() => computeWeak(curEv, today), [curEv, today]);
  const pending = curEv.filter(e => e.src === 'nowork' && e.resolved_issue == null);
  const curSubs = subs.filter(x => x.student_id === sel);
  const curIss = issues.filter(x => x.student_id === sel);
  const maxScore = Math.max(1, ...weak.map(w => w.score));

  return (
    <div className="mx-auto max-w-6xl space-y-4 p-4">
      <div>
        <h1 className="text-xl font-bold">문제은행 학생 기록</h1>
        <p className="text-sm text-muted-foreground">카톡으로 받은 숙제의 채점 결과와 맞춤 테스트 출제 이력입니다. 문항 원문과 정답은 저장되지 않습니다.</p>
      </div>
      {error && <Card><CardContent className="p-4 text-sm text-destructive">기록을 불러오지 못했습니다: {error}</CardContent></Card>}
      {loading ? <Skeleton className="h-64 w-full" /> : (
        <div className="grid gap-4 md:grid-cols-[260px_1fr]">
          <Card>
            <CardHeader className="pb-2"><CardTitle className="text-base">학생</CardTitle></CardHeader>
            <CardContent className="space-y-2">
              <div className="relative"><Search className="absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" /><Input className="pl-8" placeholder="이름 검색" value={search} onChange={e => setSearch(e.target.value)} /></div>
              {list.length === 0 && <p className="text-sm text-muted-foreground">아직 기록이 없습니다.</p>}
              {list.map(({ s, top, nSub }) => (
                <button key={s.id} onClick={() => setSel(s.id)} className={`w-full rounded-md border p-2 text-left text-sm hover:bg-muted ${sel === s.id ? 'border-primary bg-muted' : ''}`}>
                  <div className="flex items-center justify-between"><b>{s.name}</b><span className="text-xs text-muted-foreground">제출 {nSub}</span></div>
                  <div className="text-xs text-muted-foreground">{top && top.score > 0 ? `취약 1위: ${top.type}` : '취약유형 없음'}</div>
                </button>
              ))}
            </CardContent>
          </Card>

          {!cur ? <Card><CardContent className="p-6 text-sm text-muted-foreground">왼쪽에서 학생을 고르세요.</CardContent></Card> : (
            <div className="space-y-3">
              <h2 className="text-lg font-bold">{cur.name} <span className="text-sm font-normal text-muted-foreground">{cur.school ?? ''} {cur.grade_year ? `${cur.grade_year}학년` : ''}</span></h2>
              {pending.length > 0 && (
                <Card className="border-amber-400"><CardContent className="p-3 text-sm">
                  <b>이해 확인 대기 {pending.length}건</b>: 풀이 없이 답만 맞힌 문항입니다. 다음 맞춤 테스트에 같은 유형의 다른 문항으로 들어갑니다.
                  <div className="mt-1 flex flex-wrap gap-1">{pending.map(p => <Badge key={p.id} variant="outline">{p.unit} {p.q_type}</Badge>)}</div>
                </CardContent></Card>
              )}
              <Tabs defaultValue="weak">
                <TabsList>
                  <TabsTrigger value="weak">취약유형</TabsTrigger>
                  <TabsTrigger value="sub">숙제 제출 ({curSubs.length})</TabsTrigger>
                  <TabsTrigger value="iss">맞춤 테스트 ({curIss.length})</TabsTrigger>
                  <TabsTrigger value="ev">오답 기록 ({curEv.filter(e => e.src !== 'nowork').length})</TabsTrigger>
                </TabsList>

                <TabsContent value="weak">
                  <Card><CardContent className="p-3">
                    <p className="mb-2 text-xs text-muted-foreground">최근 오답일수록 무겁게 세고(3주마다 절반), 재시험에서 맞히면 줄어듭니다.</p>
                    {weak.length === 0 ? <p className="text-sm text-muted-foreground">오답 기록이 없습니다.</p> : (
                      <table className="w-full text-sm"><thead><tr className="text-left text-xs text-muted-foreground"><th className="p-1">단원</th><th>유형</th><th>점수</th><th className="w-1/4"></th><th>오답</th><th>재시험 정답</th><th>마지막</th></tr></thead>
                        <tbody>{weak.map(w => (
                          <tr key={w.unit + w.type} className={`border-t ${w.score > 0 ? '' : 'opacity-40'}`}>
                            <td className="p-1">{unitLabel(w.unit)}</td><td><b>{w.type}</b></td><td>{w.score}</td>
                            <td><div className="h-2 rounded bg-amber-500" style={{ width: `${(w.score / maxScore) * 100}%`, minWidth: 2 }} /></td>
                            <td>{w.wrong}</td><td>{w.right}</td><td className="text-xs text-muted-foreground">{w.last}</td>
                          </tr>))}</tbody></table>
                    )}
                  </CardContent></Card>
                </TabsContent>

                <TabsContent value="sub">
                  <Card><CardContent className="space-y-2 p-3">
                    {curSubs.length === 0 && <p className="text-sm text-muted-foreground">제출 기록이 없습니다.</p>}
                    {curSubs.map(x => (
                      <div key={x.id} className="rounded-md border p-2 text-sm">
                        <div className="flex flex-wrap items-center gap-2"><b>{unitLabel(x.unit)}</b><Badge variant="secondary">{x.step === 1 ? '스텝 1' : '스텝 2,3'}</Badge>
                          <span className="text-xs text-muted-foreground">{x.submitted_label ?? x.submitted_date}</span>
                          <span className="ml-auto">맞은 수 <b>{x.total - x.wrong_nos.length - x.nowork_nos.filter(n => !x.wrong_nos.includes(n)).length}</b> / {x.total}</span></div>
                        <div className="mt-1 text-xs">오답 {nos(x.wrong_nos)}{x.nowork_nos.length ? ` | 풀이 없음 ${nos(x.nowork_nos)}` : ''}{x.unread_nos.length ? ` | 못 읽음 ${nos(x.unread_nos)}` : ''}</div>
                      </div>))}
                  </CardContent></Card>
                </TabsContent>

                <TabsContent value="iss">
                  <Card><CardContent className="space-y-2 p-3">
                    {curIss.length === 0 && <p className="text-sm text-muted-foreground">출제 기록이 없습니다.</p>}
                    {curIss.map(x => {
                      const types = Array.from(new Set(x.reasons.map(r => r.replace('풀이 확인 ', '').replace(/^\S+ /, ''))));
                      const verify = x.reasons.filter(r => r.startsWith('풀이 확인 ')).length;
                      return (
                        <div key={x.id} className="rounded-md border p-2 text-sm">
                          <div className="flex flex-wrap items-center gap-2"><b>출제 {x.issue_no}</b><Badge variant="secondary">{x.mode === 'daily' ? '일일' : '주간'}</Badge>
                            <span className="text-xs text-muted-foreground">{x.issue_date}</span><span>{x.item_ids.length}문항</span>
                            {verify > 0 && <Badge variant="outline">풀이 확인 {verify}</Badge>}
                            <span className="ml-auto text-xs">{x.graded ? `채점됨, 오답 ${nos(x.wrong_nos)}` : '채점 전'}</span></div>
                          <div className="mt-1 text-xs text-muted-foreground">{types.join(', ')}</div>
                        </div>);
                    })}
                  </CardContent></Card>
                </TabsContent>

                <TabsContent value="ev">
                  <Card><CardContent className="p-3">
                    <table className="w-full text-sm"><tbody>{curEv.filter(e => e.src !== 'nowork').slice(0, 200).map(e => (
                      <tr key={e.id} className="border-t"><td className="p-1 text-xs text-muted-foreground">{e.event_date}</td><td>{SRC_LABEL[e.src] ?? e.src}</td><td>{unitLabel(e.unit)}</td><td><b>{e.q_type}</b></td><td className="text-xs text-muted-foreground">{e.ref ?? ''}</td></tr>))}</tbody></table>
                  </CardContent></Card>
                </TabsContent>
              </Tabs>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default function TestbankRecordsPage() {
  return (
    <ProtectedRoute allowedRoles={['admin', 'teacher']} noLayout>
      <TestbankRecordsContent />
    </ProtectedRoute>
  );
}

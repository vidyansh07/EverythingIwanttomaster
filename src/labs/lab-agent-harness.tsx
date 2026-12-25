import { useMemo, useState } from 'react'
import type { Lab, LabProps } from './index'

export type Cfg = { workers: number; verifiers: number; p: number; caught: number; alarm: number; retries: number; budget: number }
export const TASKS = 24, RUNS = 400
/** Tokens in thousands, time in minutes. Made up, but fixed and shown to the learner. */
export const COST = { plan: 10, brief: 8, work: 6, check: 2 }, TIME = { plan: 4, work: 5, check: 2, merge: 1 }
export type Bar = { row: string; from: number; to: number; task: number; kind: 'plan' | 'good' | 'bad' | 'pass' | 'reject' | 'merge' }
export type Run = { quality: number; tokens: number; minutes: number; undone: number; cut: boolean; bars: Bar[] }
export function rng(seed: number) { let a = seed >>> 0; return () => { a = a + 0x6d2b79f5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 2 ** 32 } }

/** One discrete-event run. Workers take tasks from one queue, finished work waits for a free verifier, and rejected work goes to the front of the queue. */
export function simulate(c: Cfg, seed: number, keep = false): Run {
  const r = rng(seed), bars: Bar[] = [], luck = Array.from({ length: TASKS }, () => Array.from({ length: 8 }, r)), log = (b: Bar) => { if (keep) bars.push(b) }
  let spent = COST.plan + COST.brief * c.workers, end = TIME.plan; log({ row: 'Planner', from: 0, to: TIME.plan, task: -1, kind: 'plan' })
  if (spent > c.budget) return { quality: 0, tokens: Math.min(spent, c.budget), minutes: TIME.plan, undone: TASKS, cut: true, bars }
  const queue = Array.from({ length: TASKS }, (_, t) => ({ t, n: 0 })), wait: { t: number; n: number; ok: boolean }[] = [], final: (boolean | null)[] = Array(TASKS).fill(null), freeW = Array.from({ length: c.workers }, (_, i) => i), freeV = Array.from({ length: c.verifiers }, (_, i) => i)
  const events: { at: number; seq: number; run: () => void }[] = []; let now = TIME.plan, seq = 0, cut = false
  const later = (dt: number, run: () => void) => events.push({ at: now + dt, seq: seq++, run })
  const start = () => {
    while (freeV.length && wait.length) { if (spent + COST.check > c.budget) { cut = true; for (const x of wait.splice(0)) final[x.t] = x.ok; break }
      const v = freeV.shift()!, x = wait.shift()!; spent += COST.check; const bad = luck[x.t][x.n * 2 + 1] < (x.ok ? c.alarm : c.caught), again = bad && x.n < c.retries
      log({ row: `Check ${v + 1}`, from: now, to: now + TIME.check, task: x.t, kind: bad ? 'reject' : 'pass' })
      final[x.t] = x.ok; later(TIME.check, () => { freeV.push(v); freeV.sort((a, b) => a - b); if (again) queue.unshift({ t: x.t, n: x.n + 1 }) }) }
    while (freeW.length && queue.length && spent + COST.work <= c.budget) {
      const w = freeW.shift()!, x = queue.shift()!, ok = luck[x.t][x.n * 2] < c.p; spent += COST.work; log({ row: `Worker ${w + 1}`, from: now, to: now + TIME.work, task: x.t, kind: ok ? 'good' : 'bad' })
      later(TIME.work, () => { freeW.push(w); freeW.sort((a, b) => a - b); if (c.verifiers) wait.push({ ...x, ok }); else final[x.t] = ok }) }
  }
  start(); while (events.length) { events.sort((a, b) => a.at - b.at || a.seq - b.seq); now = events[0].at; while (events.length && events[0].at === now) events.shift()!.run(); start() }
  if (queue.length) cut = true
  end = now + TIME.merge * c.workers; log({ row: 'Planner', from: now, to: end, task: -1, kind: 'merge' })
  return { quality: final.filter(x => x === true).length / TASKS, tokens: spent, minutes: end, undone: final.filter(x => x === null).length, cut, bars }
}
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length
export function trials(c: Cfg, runs = RUNS) { const rs = Array.from({ length: runs }, (_, i) => simulate(c, i + 1)); return { quality: mean(rs.map(r => r.quality)), tokens: mean(rs.map(r => r.tokens)), minutes: mean(rs.map(r => r.minutes)), undone: mean(rs.map(r => r.undone)), cut: mean(rs.map(r => +r.cut)) } }
/** One agent, one context, no planner, no check, same tokens to spend. */
export function single(c: Cfg, runs = RUNS) { const n = Math.min(TASKS, Math.floor((c.budget - COST.brief) / COST.work)); return { quality: mean(Array.from({ length: runs }, (_, i) => { const r = rng(i + 1); let ok = 0; for (let t = 0; t < TASKS; t++) { const x = r(); for (let j = 1; j < 8; j++) r(); if (t < n && x < c.p) ok++ } return ok / TASKS })), tokens: COST.brief + n * COST.work, minutes: n * TIME.work } }
/** Fewest workers within 5% of the fastest time, among worker counts where the budget stops work in fewer than 1 run in 20. */
export function knee(c: Cfg) { const all = Array.from({ length: 16 }, (_, i) => ({ w: i + 1, ...trials({ ...c, workers: i + 1 }, 200) })).filter(x => x.cut < .05); if (!all.length) return null; const min = Math.min(...all.map(x => x.minutes)); return { need: all.find(x => x.minutes <= min * 1.05)!.w, all } }
export function judge(c: Cfg) {
  const h = trials(c), won: string[] = []; if (!c.verifiers) return won
  if (h.quality >= single(c).quality + .1) won.push('beat'); if (c.caught > c.alarm && h.quality <= trials({ ...c, verifiers: 0 }).quality - .05) won.push('worse'); return won
}

const S0: Cfg = { workers: 4, verifiers: 0, p: .7, caught: .8, alarm: .1, retries: 0, budget: 400 }
const FILL = { plan: '#dccdea', merge: '#dccdea', good: '#a9d3b8', bad: '#f2a48f', pass: '#c9d8ee', reject: '#f3cf7a' }, KEY: [Bar['kind'], string][] = [['plan', 'Plan and merge'], ['good', 'Correct work'], ['bad', 'Wrong work (×)'], ['pass', 'Check: accepted'], ['reject', 'Check: rejected']]
const pc = (x: number) => `${Math.round(x * 100)}%`, k = (x: number) => `${Math.round(x)}k`, others = (c: Cfg) => JSON.stringify({ ...c, workers: 0 })
function View({ win }: LabProps) {
  const [c, setC] = useState(S0), [seed, setSeed] = useState(1), [clock, setClock] = useState<number | null>(null), [tried, setTried] = useState<{ key: string; at: Record<number, number> }>({ key: others(S0), at: {} }), [claim, setClaim] = useState('')
  const sim = useMemo(() => ({ h: trials(c), none: trials({ ...c, verifiers: 0 }), one: single(c) }), [c]), run = useMemo(() => simulate(c, seed, true), [c, seed]), { h, none, one } = sim
  const pts: Record<number, number> = { ...(tried.key === others(c) ? tried.at : {}), [c.workers]: h.minutes }, ymax = Math.max(...Object.values(pts), 60), t = clock ?? run.minutes, stops = [...new Set(run.bars.map(b => b.to))].sort((a, b) => a - b)
  const set = (x: Partial<Cfg>) => { const n = { ...c, ...x }; setTried({ key: others(n), at: others(n) === others(c) ? pts : {} }); setC(n); setClock(null); setClaim(''); judge(n).forEach(win) }
  const test = () => {
    const a = knee(c), me = a?.all.find(x => x.w === c.workers); if (!a) return setClaim('The budget cuts work short at every worker count, so times are not comparable. Raise the budget first.')
    if (!me) return setClaim(`With ${c.workers} workers the budget often runs out before the work is done. Each extra worker costs ${COST.brief}k tokens just to brief.`)
    if (c.workers === a.need) { win('knee'); return setClaim(`Yes. ${c.workers} is enough. No other count is more than 5% faster.`) }
    const best = a.all.reduce((x, y) => y.minutes < x.minutes ? y : x); setClaim(me.minutes <= best.minutes * 1.05 ? 'Fast enough, but fewer workers would be too. Go lower.' : c.workers < a.need ? `Not yet. The best count is ${pc(1 - best.minutes / me.minutes)} faster.` : `Too many. Merging the work of ${c.workers} workers costs more time than they save.`)
  }
  const rows = ['Planner', ...Array.from({ length: c.workers }, (_, i) => `Worker ${i + 1}`), ...Array.from({ length: c.verifiers }, (_, i) => `Check ${i + 1}`)], num = (label: string, key: keyof Cfg, min: number, max: number, step: number, show: string) => <label key={key}>{label}: {show}<input type="range" min={min} max={max} step={step} value={c[key]} onChange={e => set({ [key]: +e.target.value })} /></label>
  const cmp: [string, number, number, number][] = [['Single agent', one.quality, one.tokens, one.minutes], ['Your workers, no checks', none.quality, none.tokens, none.minutes], ['Your harness', h.quality, h.tokens, h.minutes]]
  return <div className="stack" style={{ gap: 24 }}>
    <div className="two"><section className="panel stack"><h3>{TASKS} tasks, average of {RUNS} runs</h3><div role="status" className="stack">{cmp.map(([n, q, tok, m], i) => <div key={n} className="stack tight"><div className="row between"><b>{n}</b><span className="mute">{k(tok)} tokens, {Math.round(m)} min</span></div><div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) 62px', gap: 10, alignItems: 'center' }}><div style={{ height: 24, background: 'var(--well)', borderRadius: 3 }}><i style={{ display: 'block', height: '100%', width: `${q * 100}%`, background: i === 2 ? 'var(--act)' : 'var(--mute)', borderRadius: 3 }} /></div><b className="num mid">{pc(q)}</b></div></div>)}</div>
      <p>{!c.verifiers ? 'The bar is the share of tasks delivered correct. Splitting the work can make it faster. It does not make any one task more correct.' : h.quality < none.quality - .005 ? 'The checks make the result worse than no checks at all.' : !c.retries ? 'The checks may find mistakes, but with no retries nobody fixes them.' : `The checks add ${Math.round((h.quality - none.quality) * 100)} points and cost ${k(h.tokens - none.tokens)} tokens.`}{h.undone >= .05 ? ` On average ${h.undone.toFixed(1)} tasks are never done, because the budget runs out.` : ''}</p></section>
      <section className="panel stack">{num('Workers', 'workers', 1, 16, 1, `${c.workers}`)}{num('Verifiers', 'verifiers', 0, 6, 1, c.verifiers ? `${c.verifiers}` : 'none')}{num('Retries after a rejection', 'retries', 0, 3, 1, `${c.retries}`)}{num('Token budget', 'budget', 100, 600, 20, `${c.budget}k`)}</section></div>
    <section className="panel stack"><div style={{ display: 'grid', gap: 20, gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 240px), 1fr))' }}>{num('Worker gets a task right', 'p', .3, .95, .05, pc(c.p))}{num('Verifier catches wrong work', 'caught', 0, 1, .05, pc(c.caught))}{num('Verifier rejects right work', 'alarm', 0, 1, .05, pc(c.alarm))}</div>
      <p className="mute">Fixed costs: plan {COST.plan}k tokens and {TIME.plan} min. Brief each worker {COST.brief}k, and the single agent too. Checks need no briefing. One attempt {COST.work}k and {TIME.work} min. One check {COST.check}k and {TIME.check} min. Merge {TIME.merge} min per worker.</p></section>
    <section className="panel stack"><div className="row between"><h3>One run, minute by minute</h3><span className="num mid">{t} min</span></div>
      <div className="stack" style={{ gap: 3 }} role="img" aria-label={`Timeline of ${c.workers} workers and ${c.verifiers} verifiers over ${run.minutes} minutes`}>{rows.map(r => <div key={r} style={{ display: 'grid', gridTemplateColumns: '78px minmax(0,1fr)', alignItems: 'center' }}><small>{r}</small><div style={{ position: 'relative', height: 23, background: 'var(--well)' }}>{run.bars.filter(b => b.row === r && b.from < t).map((b, i) => { const w = Math.min(b.to, t) - b.from, wide = w / run.minutes > .062, done = b.to <= t; return <i key={i} style={{ position: 'absolute', top: 1, bottom: 1, left: `${b.from / run.minutes * 100}%`, width: `${w / run.minutes * 100}%`, background: done ? FILL[b.kind] : 'var(--mute)', color: '#14211d', borderRight: '1px solid var(--panel)', font: '600 13px/21px var(--head)', textAlign: 'center', overflow: 'hidden' }}>{!done || !wide ? '' : b.task < 0 ? '' : `${b.task + 1}${b.kind === 'bad' ? '×' : ''}`}</i> })}</div></div>)}</div>
      <div className="row" style={{ gap: '4px 16px' }}>{KEY.map(([a, n]) => <small key={a} className="row" style={{ gap: 6 }}><i style={{ width: 13, height: 13, background: FILL[a], borderRadius: 2 }} />{n}</small>)}</div>
      <label>Time<input type="range" min="0" max={run.minutes} value={t} onChange={e => setClock(+e.target.value)} /></label>
      <div className="row"><button className="main" onClick={() => setClock(clock === null || clock >= run.minutes ? stops[0] : stops.find(x => x > clock) ?? run.minutes)}>{clock === null ? 'Step from the start' : 'Next step'}</button><button onClick={() => setClock(null)}>Show whole run</button><button onClick={() => { setSeed(seed % RUNS + 1); setClock(null) }}>Show another run</button></div>
      <p>{clock === null ? `This run delivered ${Math.round(run.quality * TASKS)} of ${TASKS} tasks correct${run.cut ? ' and hit the token budget' : ''}. Numbers are tasks. A number that comes back is a retry.` : `${run.bars.filter(b => b.task >= 0 && b.row[0] === 'W' && b.to <= t).length} attempts and ${run.bars.filter(b => b.row[0] === 'C' && b.to <= t).length} checks are finished.`}</p></section>
    <section className="panel stack"><h3>Time against number of workers</h3><div className="two"><svg viewBox="0 0 340 210" style={{ width: '100%', maxWidth: 620 }} role="img" aria-label={`Tried so far: ${Object.entries(pts).map(([w, m]) => `${w} workers ${Math.round(m)} minutes`).join(', ')}`}>
      {[0, .5, 1].map(f => <g key={f}><path d={`M36 ${175 - f * 150}H330`} stroke="var(--line)" /><text x="30" y={180 - f * 150} textAnchor="end" fontSize="13" fill="var(--mute)">{Math.round(ymax * f)}</text></g>)}<text x="36" y="13" fontSize="13" fill="var(--mute)">minutes</text>{[1, 4, 8, 12, 16].map(w => <text key={w} x={32 + w * 18} y="193" textAnchor="middle" fontSize="13" fill="var(--mute)">{w}</text>)}<text x="183" y="208" textAnchor="middle" fontSize="13" fill="var(--mute)">workers</text>
      {Object.entries(pts).map(([w, m]) => { const x = 32 + +w * 18, y = 175 - m / ymax * 150, on = +w === c.workers; return <g key={w}><circle cx={x} cy={y} r={on ? 7 : 4.5} fill={on ? 'var(--red)' : 'var(--act)'} />{on && <text x={Math.min(x, 300)} y={y > 40 ? y - 12 : y + 24} textAnchor="middle" fontSize="15" fontWeight="600" fill="var(--ink)">{m.toFixed(0)} min</text>}</g> })}</svg>
      <div className="stack"><p>Move the workers slider to add dots. Then commit to an answer.</p>{num('Workers', 'workers', 1, 16, 1, `${c.workers}`)}<div className="row"><button className="main" onClick={test}>Check whether {c.workers} {c.workers === 1 ? 'worker is' : 'workers are'} enough</button></div>{claim && <p role="status" className="well">{claim}</p>}</div></div></section></div>
}

const lab: Lab = {
  id: 'agent-harness', title: 'When does a team of agents beat one?', track: 'agents', View,
  blurb: 'A planner splits 24 tasks between workers, and verifiers check the results. Every agent spends from one token budget. Find out what the extra agents really buy.',
  goals: [
    { id: 'beat', text: 'Beat the single agent by at least 10 points of quality, with the same token budget' },
    { id: 'knee', text: 'Find the fewest workers that finish within 5% of the fastest time, then check your answer' },
    { id: 'worse', text: 'Build a harness whose checks cost at least 5 points of quality, although the verifier catches a higher share of wrong work than it rejects of right work' },
  ],
  teach: 'Three things are easy to mix up. **Splitting** buys time. **Checking** finds mistakes. Only **checking plus retrying** buys quality, and it costs tokens.\n\nMore workers stop helping when the plan, the checks and the merge become the slow part. Each worker also has to be briefed, and that eats budget.\n\nA verifier can hurt in two ways. It may reject good work more often than bad work. Or it may be decent, but spend tokens that unfinished tasks needed.\n\nThe model: a seeded event simulation with real queues. After the last retry, the last attempt ships. If the budget cannot pay for a check or a retry, the work ships as it is. Simplified: tasks never depend on each other, attempts are independent, and the single agent does not slow down or degrade as its context grows. Real retries often repeat the same mistake, so they help less than here. The costs are invented.',
  ask: 'Your verifier is the same model as the worker, with the same prompt context. In tests it catches 80 percent of errors. In production, quality barely moves. Why?',
  answer: 'Their errors are **correlated**. If both misread the requirement in the same way, the verifier approves the mistake. An 80 percent catch rate measured on planted or easy errors says little about the errors this worker really makes.\n\nFix the independence first. Give the verifier evidence the worker did not produce: run the tests, query the database, check the schema, open the cited source. Give it a fresh context with the original request, not the worker’s reasoning. Then measure catch rate and false alarm rate on **real** worker output that people have labelled.\n\nAlso check what happens after a rejection. A retry without a specific reason often returns the same answer.',
}
export default lab

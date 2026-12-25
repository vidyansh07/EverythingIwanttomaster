import { useEffect, useMemo, useState } from 'react'
import type { Lab, LabProps } from './index'
import { Reveal } from '../ui'

export type Policy = 'LRU' | 'LFU' | 'FIFO' | 'OPT'
export const policies: Policy[] = ['LRU', 'LFU', 'FIFO', 'OPT']
/** held: contents after the request, safest first, so the last one is the next to be evicted. */
export type Step = { hit: boolean; out: string | null; held: string[] }
export function simulate(p: Policy, seq: string[], cap: number): { hits: number; steps: Step[] } {
  const next = new Array<number>(seq.length), seen = new Map<string, number>()
  for (let i = seq.length - 1; i >= 0; i--) { next[i] = seen.get(seq[i]) ?? Infinity; seen.set(seq[i], i) }
  const c = new Map<string, { born: number; used: number; n: number; next: number }>(), steps: Step[] = []; let hits = 0
  // Sort key: a smaller score is evicted earlier. LFU breaks ties by least recent use.
  const rank = () => [...c].sort(([, a], [, b]) => p === 'LRU' ? b.used - a.used : p === 'FIFO' ? b.born - a.born : p === 'LFU' ? b.n - a.n || b.used - a.used : a.next === b.next ? b.used - a.used : a.next - b.next).map(x => x[0])
  seq.forEach((k, i) => {
    const e = c.get(k); let out: string | null = null
    if (e) { hits++; e.used = i; e.n++; e.next = next[i] }
    else { if (c.size >= cap) { out = rank().at(-1)!; c.delete(out) } c.set(k, { born: i, used: i, n: 1, next: next[i] }) }
    steps.push({ hit: !!e, out, held: rank() })
  })
  return { hits, steps }
}
export type Work = 'loop' | 'zipf' | 'scan' | 'own'
export function rng(seed: number) { return () => { seed = seed + 0x6d2b79f5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 2 ** 32 } }
const LEN = 200, name = (i: number) => i < 26 ? String.fromCharCode(65 + i) : `${String.fromCharCode(65 + i % 26)}${Math.floor(i / 26)}`
export const loopSeq = (n: number) => Array.from({ length: LEN }, (_, i) => name(i % n))
/** 40 keys. The key of rank r is asked for in proportion to 1 / r^s. */
export function zipfSeq(s: number) { const w = Array.from({ length: 40 }, (_, i) => 1 / (i + 1) ** s), sum = w.reduce((a, b) => a + b), r = rng(11); return Array.from({ length: LEN }, () => { let x = r() * sum, i = 0; while (i < 39 && (x -= w[i]) > 0) i++; return name(i) }) }
/** Four hot keys, each asked for twice, then a scan over keys that never come back. */
export function scanSeq(n: number) { const out: string[] = []; for (let c = 1; out.length < LEN;) { out.push(...'ABCDABCD'); for (let i = 0; i < n; i++) out.push(`s${c++}`) } return out.slice(0, LEN) }
export const parseSeq = (t: string) => { const p = t.trim().split(/[\s,]+/).filter(Boolean); return (p.length === 1 ? [...p[0]] : p).slice(0, LEN) }
export const rate = (hits: number, n: number) => n ? hits / n * 100 : 0
export function reached(work: Work, seq: string[], cap: number) {
  const n = seq.length, r = (p: Policy, c = cap) => rate(simulate(p, seq, c).hits, n)
  return [work === 'loop' && r('LRU') === 0 && r('OPT') >= 70 && 'zero', r('LFU') - r('LRU') >= 15 && n >= 40 && 'lfu', work === 'own' && r('FIFO', cap + 1) < r('FIFO') && 'worse'].filter(Boolean) as string[]
}

const MAXC = 12, LINE: Record<Policy, { c: string; d?: string; w: number }> = { OPT: { c: 'var(--good)', w: 7 }, LRU: { c: 'var(--red)', w: 4.5 }, LFU: { c: 'var(--blue)', d: '9 5', w: 3 }, FIFO: { c: 'var(--ink)', d: '2 5', w: 2.5 } }
const FULL: Record<Policy, string> = { LRU: 'LRU: drop the least recently used', LFU: 'LFU: drop the least often used', FIFO: 'FIFO: drop the oldest arrival', OPT: 'Optimal: drop the one needed furthest ahead' }
const tile = (bg?: string) => ({ minWidth: 34, padding: '5px 6px', textAlign: 'center' as const, borderRadius: 4, border: '1px solid var(--line)', background: bg ?? 'var(--panel)', color: bg ? '#14211d' : 'var(--ink)', fontSize: 16, maxWidth: 110, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' as const })

function View({ win }: LabProps) {
  const [work, setWork] = useState<Work>('loop'), [cap, setCap] = useState(5), [loop, setLoop] = useState(5), [skew, setSkew] = useState(0.8), [scan, setScan] = useState(2), [own, setOwn] = useState('A B C A D A B C A D'), [at, setAt] = useState(0), [run, setRun] = useState(false)
  const seq = useMemo(() => work === 'loop' ? loopSeq(loop) : work === 'zipf' ? zipfSeq(skew) : work === 'scan' ? scanSeq(scan) : parseSeq(own), [work, loop, skew, scan, own])
  const sims = useMemo(() => policies.map(p => ({ p, ...simulate(p, seq, cap) })), [seq, cap])
  const curves = useMemo(() => policies.map(p => ({ p, y: Array.from({ length: MAXC + 1 }, (_, i) => rate(simulate(p, seq, i + 1).hits, seq.length)) })), [seq])
  // Wait until the sliders rest, so that dragging past an answer does not count.
  useEffect(() => { const id = setTimeout(() => { for (const g of reached(work, seq, cap)) win(g) }, 600); return () => clearTimeout(id) }, [seq, cap, work]) // eslint-disable-line
  const last = Math.max(0, seq.length - 1), t = Math.min(at, last), key = seq[t]
  useEffect(() => { if (!run) return; const id = setInterval(() => setAt(a => Math.min(a + 1, last)), 450); return () => clearInterval(id) }, [run, last])
  useEffect(() => { if (run && at >= last) setRun(false) }, [run, at, last])
  const reset = () => { setAt(0); setRun(false) }, pick = (w: Work, c: number) => { setWork(w); setCap(c); reset() }
  const X = (c: number) => 34 + (c - 1) / (MAXC - 1) * 276, Y = (r: number) => 172 - r * 1.55, fifo = curves[2].y
  return <div className="stack" style={{ gap: 24 }}>
    <div className="two"><section className="panel stack">
      <div className="tabs" style={{ flexWrap: 'wrap' }} role="group" aria-label="Request pattern">{([['loop', 'Loop', 5], ['zipf', 'Zipf', 5], ['scan', 'Hot set plus scan', 8], ['own', 'Your own', 3]] as const).map(([w, n, c]) => <button key={w} aria-pressed={work === w} onClick={() => pick(w, c)}>{n}</button>)}</div>
      {work === 'loop' && <label>Keys in the loop: {loop}<input type="range" min="2" max="13" value={loop} onChange={e => { setLoop(+e.target.value); reset() }} /></label>}
      {work === 'zipf' && <label>Skew: {skew.toFixed(1)}. A higher value makes the popular keys more popular.<input type="range" min="0" max="2" step="0.1" value={skew} onChange={e => { setSkew(+e.target.value); reset() }} /></label>}
      {work === 'scan' && <label>Scan length: {scan} one-time {scan === 1 ? 'key' : 'keys'} after each two passes over hot keys A to D<input type="range" min="0" max="20" value={scan} onChange={e => { setScan(+e.target.value); reset() }} /></label>}
      {work === 'own' && <><label>Your requests, with a space between keys (up to {LEN})<textarea value={own} style={{ minHeight: 80 }} onChange={e => { setOwn(e.target.value); reset() }} /></label><Reveal label="Show a hint for the third goal"><p className="well">Five keys and twelve requests are enough. Ask for A B C D, then A B, then a new key E. Then ask for all five in order. Compare 3 slots with 4.</p></Reveal></>}
      <label>Cache size: {cap} {cap === 1 ? 'slot' : 'slots'}<input type="range" min="1" max={MAXC} value={cap} onChange={e => setCap(+e.target.value)} /></label>
      <h3>Hit rate over {seq.length} requests</h3>
      {sims.map(s => <div key={s.p} className="stack tight"><div className="row between" style={{ flexWrap: 'nowrap' }}><span>{FULL[s.p]}</span><b className="num mid" style={{ flex: 'none' }}>{rate(s.hits, seq.length).toFixed(0)}%</b></div>
        <div style={{ height: 14, background: 'var(--well)', borderRadius: 3 }}><div style={{ height: '100%', borderRadius: 3, width: `${rate(s.hits, seq.length)}%`, background: LINE[s.p].c }} /></div></div>)}</section>
      <section className="panel stack"><h3>Would a bigger cache help?</h3><svg viewBox="0 0 320 214" role="img" aria-label={`Hit rate for each cache size. FIFO gets ${fifo[cap - 1].toFixed(0)} percent with ${cap} slots and ${fifo[cap].toFixed(0)} percent with ${cap + 1}.`}>
        {[0, 50, 100].map(r => <g key={r}><line x1="34" x2="312" y1={Y(r)} y2={Y(r)} stroke="var(--line)" /><text x="29" y={Y(r) + 5} textAnchor="end" fontSize="13" fill="currentColor">{r}</text></g>)}
        <rect x={X(cap) - 9} y={Y(100)} width="18" height={Y(0) - Y(100)} fill="var(--line)" opacity=".6" />
        {[...curves].reverse().map(({ p, y }) => <polyline key={p} points={y.slice(0, MAXC).map((v, i) => `${X(i + 1)},${Y(v)}`).join(' ')} fill="none" stroke={LINE[p].c} strokeWidth={LINE[p].w} strokeDasharray={LINE[p].d} opacity={p === 'OPT' ? .55 : 1} />)}
        {[1, 4, 8, 12].map(c => <text key={c} x={X(c)} y="190" textAnchor="middle" fontSize="13" fill="currentColor">{c}</text>)}<text x="172" y="209" textAnchor="middle" fontSize="13" fill="currentColor">slots in the cache</text></svg>
        <div className="row" style={{ gap: 14 }}>{policies.map(p => <span key={p} className="row" style={{ gap: 6 }}><svg width="30" height="10" aria-hidden><line x1="0" x2="30" y1="5" y2="5" stroke={LINE[p].c} strokeWidth={LINE[p].w} strokeDasharray={LINE[p].d} opacity={p === 'OPT' ? .55 : 1} /></svg>{p === 'OPT' ? 'Optimal' : p}</span>)}</div>
        <p>The band marks your size. FIFO gets <b>{(fifo[cap - 1] * seq.length / 100).toFixed(0)} hits</b> with {cap} {cap === 1 ? 'slot' : 'slots'} and <b>{(fifo[cap] * seq.length / 100).toFixed(0)}</b> with {cap + 1}.</p></section></div>
    <section className="panel stack"><h2>One request at a time</h2>{key === undefined ? <p>Type at least one key above.</p> : <>
      <div style={{ display: 'flex', gap: 4, overflow: 'hidden' }} aria-hidden>{seq.slice(Math.max(0, t - 3), t + 12).map((k, i) => { const now = i === Math.min(3, t); return <b key={i} className="num" style={{ ...tile(now ? '#f3cf7a' : undefined), flex: 'none', opacity: i < Math.min(3, t) ? .55 : 1, lineHeight: 1.3 }}>{k}</b> })}</div>
      <p>Request {t + 1} of {seq.length} asks for <b>{key}</b>.</p>
      <div className="row"><button className="main" disabled={t >= last} onClick={() => { setRun(false); setAt(t + 1) }}>Step</button><button disabled={t >= last && !run} onClick={() => setRun(!run)}>{run ? 'Pause' : 'Run'}</button><button disabled={!t} onClick={reset}>Back to the start</button></div>
      <label>Position<input type="range" min="0" max={last} value={t} onChange={e => { setRun(false); setAt(+e.target.value) }} /></label>
      <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 420px), 1fr))' }}>{sims.map(s => { const st = s.steps[t]; return <div key={s.p} className="well stack tight"><div className="row between"><h4>{s.p === 'OPT' ? 'Optimal' : s.p}</h4><span className={st.hit ? 'good' : 'bad'}><b>{st.hit ? 'Hit' : 'Miss'}</b>{st.out ? `, dropped ${st.out}` : ''}</span></div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>{Array.from({ length: cap }, (_, i) => { const k = st.held[i]; return <span key={i} className="num" style={{ ...tile(k === undefined ? undefined : k === key ? '#f3cf7a' : '#cfe3d6'), minHeight: 30, ...(st.held.length === cap && i === cap - 1 ? { boxShadow: '0 0 0 2px var(--red)' } : {}) }}>{k ?? ''}</span> })}</div></div> })}</div>
      <p className="mute">Yellow is the requested key. A red outline marks the key that goes next if a miss comes now.</p></>}</section></div>
}

const lab: Lab = {
  id: 'cache-eviction', title: 'Which key should a full cache throw away?', track: 'caching', View,
  blurb: 'Four eviction rules see the same requests. Choose the traffic, change the cache size, and find where each rule fails.',
  goals: [
    { id: 'zero', text: 'On a loop, make LRU score 0% while the optimal policy still scores 70% or more' },
    { id: 'lfu', text: 'Find traffic of 40 or more requests where LFU beats LRU by at least 15 points' },
    { id: 'worse', text: 'Write your own requests so that FIFO gets fewer hits with one more slot than it has now' },
  ],
  teach: '**LRU** bets that a key used recently will be used again soon. A loop one key larger than the cache breaks that bet every time: LRU drops exactly the key that comes next.\n\n**LFU** counts uses, so a scan of one-time keys cannot push out a hot set. Its weakness is memory of the past: keys that were popular yesterday stay too long.\n\n**FIFO** can get worse with more space. This is Belady\'s anomaly. LRU and the optimal policy cannot, because a larger cache always holds everything a smaller one holds.\n\nThe **optimal** policy needs the future, so it is only a yardstick: it shows how much a better rule could still win.\n\n**Simplified here:** all items have the same size, LFU forgets the count of a dropped key, and ties go to the least recently used key.',
  ask: 'Every night at 02:00 a report reads the whole product table through your LRU cache, and the hit rate stays low until morning traffic fills the cache again. You may not make the cache larger. What do you do?',
  answer: 'The report is a scan: each row is read once and pushes out the hot set. First, let the report **bypass the cache**, or read without inserting. That is the smallest change.\n\nIf you cannot change the caller, use a policy that **resists scans**. The InnoDB buffer pool splits its LRU list: new pages enter an "old" part, and move to the "young" part only if they are used again after a short delay. W-TinyLFU admits a new key only if its estimated frequency is higher than that of the key it would evict. In Redis, `allkeys-lfu` helps, and its counters decay, so old favourites do not stay for ever.\n\nProve it by replaying a recorded trace against each policy before you ship.',
}
export default lab

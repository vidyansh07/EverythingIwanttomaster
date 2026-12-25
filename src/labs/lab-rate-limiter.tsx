import { useEffect, useMemo, useState } from 'react'
import type { Lab, LabProps } from './index'

export const LIMIT = 20, WINDOW = 10, SPAN = 40
export type Shape = { steady: number; size: number; start: number; bursts: number; gap: number }
export type Req = { t: number; burst: number }
/** Steady requests are evenly spaced. Each burst spreads its requests over one second. */
export function stream(p: Shape): Req[] {
  const out: Req[] = []
  for (let i = 0; i < p.steady * SPAN; i++) out.push({ t: (i + .5) / p.steady, burst: -1 })
  for (let b = 0; b < p.bursts; b++) for (let i = 0; i < p.size; i++) { const t = p.start + b * p.gap + (i + .5) / p.size; if (t < SPAN) out.push({ t, burst: b }) }
  return out.sort((a, b) => a.t - b.t)
}
export type Run = { ok: boolean[]; note: (t: number) => string }
export function fixedWindow(reqs: Req[]): Run {
  const used: number[] = Array(SPAN / WINDOW).fill(0), at: number[] = []
  const ok = reqs.map(r => { const w = Math.floor(r.t / WINDOW), yes = used[w] < LIMIT; if (yes) { used[w]++; at.push(r.t) } return yes })
  return { ok, note: t => `counter ${at.filter(x => x <= t && Math.floor(x / WINDOW) === Math.floor(t / WINDOW)).length} of ${LIMIT}` }
}
/** Two counters. The previous window is weighted by how much of it the sliding window still covers. */
export function slidingCounter(reqs: Req[]): Run {
  const used: number[] = Array(SPAN / WINDOW + 1).fill(0), at: number[] = []
  const guess = (t: number, count: (w: number) => number) => { const w = Math.floor(t / WINDOW), into = t / WINDOW - w; return (w ? count(w - 1) * (1 - into) : 0) + count(w) }
  const ok = reqs.map(r => { const yes = guess(r.t, w => used[w]) + 1 <= LIMIT; if (yes) { used[Math.floor(r.t / WINDOW)]++; at.push(r.t) } return yes })
  return { ok, note: t => `estimate ${guess(t, w => at.filter(x => x <= t && Math.floor(x / WINDOW) === w).length).toFixed(1)} of ${LIMIT}` }
}
export function tokenBucket(reqs: Req[], size: number, refill: number): Run {
  let tokens = size, last = 0; const trail: { t: number; left: number }[] = [{ t: 0, left: size }]
  const ok = reqs.map(r => { tokens = Math.min(size, tokens + (r.t - last) * refill); last = r.t; const yes = tokens >= 1 - 1e-9; if (yes) tokens--; trail.push({ t: r.t, left: tokens }); return yes })
  return { ok, note: t => { const p = trail.findLast(x => x.t <= t)!; return `${Math.min(size, p.left + (t - p.t) * refill).toFixed(1)} tokens of ${size}` } }
}
/** The largest number of accepted requests in any span of WINDOW seconds. */
export function worst(reqs: Req[], ok: boolean[]) {
  const t = reqs.filter((_, i) => ok[i]).map(r => r.t); let lo = 0, best = { n: 0, from: 0 }
  for (let hi = 0; hi < t.length; hi++) { while (t[hi] - t[lo] >= WINDOW - 1e-9) lo++; if (hi - lo + 1 > best.n) best = { n: hi - lo + 1, from: t[lo] } }
  return best
}
export function bucketGoal(reqs: Req[], ok: boolean[], p: Shape) {
  const n = ok.filter(Boolean).length, first = reqs.map((r, i) => [r, ok[i]] as const).filter(([r]) => r.burst === 0)
  return { whole: p.size >= 30 && first.length === p.size && first.every(([, y]) => y), avg: n / SPAN, demand: reqs.length / SPAN }
}

function Chart({ title, reqs, run, at, top, windows }: { title: string; reqs: Req[]; run?: Run; at: number; top: number; windows?: boolean }) {
  const yes = Array(SPAN).fill(0), no = Array(SPAN).fill(0); reqs.forEach((r, i) => (run && !run.ok[i] ? no : yes)[Math.floor(r.t)]++)
  const w = run && worst(reqs, run.ok), pass = run ? run.ok.filter(Boolean).length : reqs.length, H = 100
  return <div className="stack tight"><div className="row between" style={{ gap: '2px 12px' }}><h4>{title}</h4>{w ? <span>busiest 10 s: <b className={w.n > LIMIT * 1.2 ? 'bad' : ''}>{w.n} ({(w.n / LIMIT).toFixed(2)}× the limit)</b></span> : <span className="mute">{pass} requests in {SPAN} s</span>}</div>
    <svg viewBox={`0 0 ${SPAN} ${H}`} preserveAspectRatio="none" style={{ width: '100%', height: 84, display: 'block', background: 'var(--well)', borderRadius: 4 }} role="img" aria-label={`${title}: ${pass} accepted, ${reqs.length - pass} refused`}>
      {w && w.n > 0 && <rect x={w.from} y="0" width={Math.min(WINDOW, SPAN - w.from)} height={H} fill="var(--warn)" opacity=".22" />}
      {yes.map((y, i) => <g key={i}><rect x={i + .08} width=".84" y={H - y / top * H} height={y / top * H} fill={run ? 'var(--good)' : 'var(--blue)'} /><rect x={i + .08} width=".84" y={H - (y + no[i]) / top * H} height={no[i] / top * H} fill="var(--red)" opacity=".5" /></g>)}
      {windows && [10, 20, 30].map(x => <line key={x} x1={x} x2={x} y1="0" y2={H} stroke="var(--ink)" strokeWidth="1.5" strokeDasharray="5 4" vectorEffect="non-scaling-stroke" />)}
      <line x1={at} x2={at} y1="0" y2={H} stroke="var(--blue)" strokeWidth="2" vectorEffect="non-scaling-stroke" /></svg>
    {run && <div className="row between mute" style={{ gap: '2px 12px' }}><span>{pass} accepted, {reqs.length - pass} refused</span><span>at {at.toFixed(1)} s: {run.note(at)}</span></div>}</div>
}
const Slide = ({ label, value, min, max, step = 1, set }: { label: string; value: number; min: number; max: number; step?: number; set: (n: number) => void }) => <label>{label}<input type="range" min={min} max={max} step={step} value={value} onChange={e => set(+e.target.value)} /></label>

function View({ win }: LabProps) {
  const [p, setP] = useState<Shape>({ steady: 1, size: 30, start: 3, bursts: 2, gap: 12 }), [size, setSize] = useState(20), [refill, setRefill] = useState(2), [at, setAt] = useState(4)
  const reqs = useMemo(() => stream(p), [p]), fw = fixedWindow(reqs), sw = slidingCounter(reqs), tb = tokenBucket(reqs, size, refill), g = bucketGoal(reqs, tb.ok, p)
  const edge = worst(reqs, fw.ok).n >= 1.9 * LIMIT, fooled = worst(reqs, sw.ok).n >= 1.5 * LIMIT, tuned = g.whole && g.demand > 2 && g.avg <= 2 && g.avg >= 1.7
  useEffect(() => { if (edge) win('edge'); if (fooled) win('fooled'); if (tuned) win('tuned') }, [edge, fooled, tuned]) // eslint-disable-line
  const top = Math.max(12, ...Array.from({ length: SPAN }, (_, i) => reqs.filter(r => Math.floor(r.t) === i).length)), set = (k: keyof Shape) => (n: number) => setP({ ...p, [k]: n })
  return <div className="two"><section className="panel stack" style={{ gap: 20 }}>
    <p><b>The rule: {LIMIT} requests in {WINDOW} seconds.</b> <span className="mute">Each bar is one second. <span className="good">Green</span> passed, <span className="bad">red</span> was refused. The shaded band is the busiest 10 seconds.</span></p>
    <Chart title="Incoming requests" reqs={reqs} at={at} top={top} /><Chart title="Fixed window" reqs={reqs} run={fw} at={at} top={top} windows /><Chart title="Sliding window counter" reqs={reqs} run={sw} at={at} top={top} windows /><Chart title="Token bucket" reqs={reqs} run={tb} at={at} top={top} />
    <div className="row between mute num" aria-hidden="true" style={{ marginTop: -10 }}>{[0, 10, 20, 30, 40].map(x => <span key={x}>{x} s</span>)}</div>
    <Slide label={`Look inside at ${at.toFixed(1)} s (blue line)`} value={at} min={0} max={39.5} step={.5} set={setAt} /></section>
    <section className="panel stack"><h3>Shape the traffic</h3>
      <Slide label={`Steady traffic: ${p.steady} per second`} value={p.steady} min={0} max={4} step={.5} set={set('steady')} />
      <Slide label={`Burst size: ${p.size} requests in one second`} value={p.size} min={0} max={60} step={5} set={set('size')} />
      <Slide label={`First burst starts at ${p.start.toFixed(1)} s`} value={p.start} min={0} max={20} step={.5} set={set('start')} />
      <Slide label={`Number of bursts: ${p.bursts}`} value={p.bursts} min={1} max={4} set={set('bursts')} />
      <Slide label={`Time between bursts: ${p.gap} s`} value={p.gap} min={1} max={20} set={set('gap')} />
      <h3>Tune the token bucket</h3>
      <Slide label={`Bucket size: ${size} tokens`} value={size} min={5} max={60} set={setSize} />
      <Slide label={`Refill: ${refill.toFixed(2)} tokens per second`} value={refill} min={.25} max={4} step={.25} set={setRefill} />
      <div className="well stack tight" role="status"><p>First burst: <b className={g.whole ? 'good' : 'bad'}>{p.size < 30 ? 'smaller than 30' : g.whole ? 'all accepted' : 'some refused'}</b></p><p>Accepted average: <b className={g.avg <= 2 && g.avg >= 1.7 ? 'good' : 'bad'}>{g.avg.toFixed(2)} per second</b></p><p>Demand: <b>{g.demand.toFixed(2)} per second</b></p></div></section></div>
}

const lab: Lab = {
  id: 'rate-limiter', title: 'Beat three rate limiters with one stream', track: 'system-design', View,
  blurb: 'The same requests go through a fixed window, a sliding window counter and a token bucket. Shape the traffic, and find where each one leaks.',
  goals: [
    { id: 'edge', text: 'Get at least 1.9× the limit through the fixed window inside some 10-second span' },
    { id: 'fooled', text: 'Fool the sliding window counter too: get at least 1.5× the limit through it inside some 10-second span' },
    { id: 'tuned', text: 'While demand is above 2 per second, tune the token bucket so that the whole first burst (30 or more) passes, and the accepted average over the 40 seconds stays between 1.7 and 2.0 per second' },
  ],
  teach: 'A **fixed window** resets its counter at a set time. A client can spend one full limit just before the reset and another just after it.\n\nA **sliding window counter** keeps two counters. It assumes that the previous window\'s requests were spread evenly. If they all came at the end of the window, it forgets them too early. A sliding **log** of timestamps is exact, but costs memory.\n\nA **token bucket** has two separate settings: size is the largest burst, and refill is the long-term rate. Over a period of T seconds it can pass up to `size + refill × T`. The full bucket at the start counts too.\n\nThis model runs on one machine with a perfect clock. Refused requests are not retried.',
  ask: 'You run this limiter on 20 API servers with the counters in Redis. What goes wrong, and what do you do when Redis is down?',
  answer: 'If each server reads the counter, checks it and then writes it, two servers can both see 19 and both allow a request. Do the check and the update in **one atomic step**, usually a Lua script, and use Redis time instead of each server\'s clock.\n\nIt also adds a network round trip to every request. To avoid that, let each server take tokens in small batches, and accept that the limit becomes slightly loose.\n\nWhen Redis is down, choose for each endpoint. **Fail open** with a rough local limit for normal traffic, so that a limiter outage does not become a full outage. **Fail closed** where extra calls cost money or help an attacker, such as login attempts.',
}
export default lab

import { useEffect, useRef, useState } from 'react'
import type { Lab, LabProps } from './index'

export type Params = { rate: number; serviceMs: number; workers: number; limit: number; timeout: number; retries: number }
type Attempt = { tries: number; joined: number; done: boolean; dead: boolean }
type Event = { at: number; run: () => void }
export type Second = { t: number; fresh: number; attempts: number; good: number; wasted: number; refused: number; waitSum: number; started: number; busy: number; queue: number; capacity: number }
export type Sim = { now: number; seed: number; /** Entries before head have already gone to a worker. */ queue: Attempt[]; head: number; busy: number; heap: Event[]; spikeUntil: number; secs: Second[]; calm: number; overloaded: number; lowSince: number; storm: Params | null; flags: { knee: boolean; storm: boolean; recovered: boolean } }

export const SPIKE = 2.5, REFUSED_RETRY = .5
export const waiting = (s: Sim) => s.queue.length - s.head
export const capacity = (p: Params) => p.workers * 1000 / p.serviceMs
export const rateNow = (s: Sim, p: Params) => p.rate * (s.now < s.spikeUntil - 1e-9 ? SPIKE : 1)
export const create = (seed = 11): Sim => ({ now: 0, seed, queue: [], head: 0, busy: 0, heap: [], spikeUntil: 0, secs: [], calm: 0, overloaded: 0, lowSince: 0, storm: null, flags: { knee: false, storm: false, recovered: false } })

function push(h: Event[], e: Event) { let i = h.push(e) - 1; while (i) { const p = (i - 1) >> 1; if (h[p].at <= h[i].at) break; [h[p], h[i]] = [h[i], h[p]]; i = p } }
function pop(h: Event[]) { const top = h[0], end = h.pop()!; if (h.length) { h[0] = end; for (let i = 0; ;) { let c = 2 * i + 1; if (c >= h.length) break; if (c + 1 < h.length && h[c + 1].at < h[c].at) c++; if (h[i].at <= h[c].at) break; [h[c], h[i]] = [h[i], h[c]]; i = c } } return top }
/** Seeded exponential draw, for random arrivals and service times. */
function exp(s: Sim, mean: number) { s.seed = (s.seed + 0x6d2b79f5) >>> 0; let t = s.seed; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return -mean * Math.log(1 - ((t ^ (t >>> 14)) >>> 0) / 2 ** 32) }

export const over = (s: Sim, n = 10) => {
  const w = s.secs.slice(-n - 1, -1).slice(-n), sum = (k: keyof Second) => w.reduce((a, x) => a + x[k], 0), d = Math.max(1, w.length)
  return { n: w.length, fresh: sum('fresh') / d, attempts: sum('attempts') / d, good: sum('good') / d, wasted: sum('wasted') / d, refused: sum('refused') / d, wait: sum('started') ? sum('waitSum') / sum('started') : 0, busy: sum('capacity') ? sum('busy') / sum('capacity') : 0 }
}
/** Event-driven simulation of a FIFO queue. It advances s in place, a tenth of a second at a time. */
export function advance(s: Sim, p: Params, seconds: number) {
  for (let k = Math.round(seconds * 10); k > 0; k--) {
    const end = Math.round(s.now * 10 + 1) / 10
    const rate = rateNow(s, p), cap = capacity(p), second = Math.floor(s.now + 1e-6)
    if (s.secs.at(-1)?.t !== second) s.secs = [...s.secs, { t: second, fresh: 0, attempts: 0, good: 0, wasted: 0, refused: 0, waitSum: 0, started: 0, busy: 0, queue: 0, capacity: 0 }].slice(-61)
    const b = s.secs.at(-1)!
    if (rate > cap) { s.overloaded += .1; s.calm = Infinity }
    if (rate > .8 * cap) s.lowSince = end
    const start = () => {
      while (s.busy < p.workers && waiting(s)) {
        const a = s.queue[s.head++]; s.busy++; if (s.head > 999 && s.head * 2 > s.queue.length) { s.queue = s.queue.slice(s.head); s.head = 0 } b.waitSum += s.now - a.joined; b.started++
        // The worker cannot see that the client has gone, so it does the work anyway.
        push(s.heap, { at: s.now + exp(s, p.serviceMs / 1000), run: () => { s.busy--; const x = s.secs.at(-1)!; if (a.dead) x.wasted++; else { a.done = true; x.good++ } } })
      }
      if (!waiting(s) && rate <= cap && s.calm === Infinity) s.calm = s.now
    }
    const arrive = (tries: number) => {
      const x = s.secs.at(-1)!; x.attempts++
      if (s.busy >= p.workers && waiting(s) >= p.limit) { x.refused++; if (tries < p.retries) push(s.heap, { at: s.now + REFUSED_RETRY, run: () => current.arrive(tries + 1) }); return }
      const a: Attempt = { tries, joined: s.now, done: false, dead: false }; s.queue.push(a)
      push(s.heap, { at: s.now + p.timeout, run: () => { if (a.done) return; a.dead = true; if (a.tries < current.p.retries) current.arrive(a.tries + 1) } })
      start()
    }
    current = { arrive, p }
    if (waiting(s) > p.limit) { b.refused += waiting(s) - p.limit; s.queue.length = s.head + p.limit }
    start()
    let next = rate > 0 ? s.now + exp(s, 1 / rate) : Infinity
    for (;;) {
      const ev = s.heap[0]?.at ?? Infinity, to = Math.min(next, ev, end)
      b.busy += Math.min(s.busy, p.workers) * (to - s.now); s.now = to
      if (to === end) break
      if (next <= ev) { b.fresh++; arrive(0); next = to + exp(s, 1 / rate) } else { pop(s.heap).run(); start() }
    }
    b.capacity += p.workers * .1; b.queue = waiting(s)
  }
  judge(s, p)
}
// Events outlive the tenth of a second that created them, so they reach the latest settings through this.
let current: { arrive: (tries: number) => void; p: Params }

function judge(s: Sim, p: Params) {
  const w = over(s), cap = capacity(p); if (w.n < 10) return
  if (s.now - s.calm >= 11 && rateNow(s, p) < cap && w.fresh < cap && w.wait > 3 * p.serviceMs / 1000 && w.attempts - w.fresh < .01) s.flags.knee = true
  const low = s.now - s.lowSince
  if (low >= 20 && s.overloaded >= 1 && w.good < .5 * w.fresh && w.attempts > cap) { s.flags.storm = true; s.storm ??= { ...p } }
  if (s.storm && !changed(s.storm, p) && p.limit < s.storm.limit && w.good >= .9 * w.fresh && rateNow(s, p) > 0) s.flags.recovered = true
  // The storm ended in some other way, so goal 3 needs a new one.
  else if (s.storm && w.good >= .5 * w.fresh && (changed(s.storm, p) || p.limit >= s.storm.limit)) s.storm = null
}
/** Goal 3 allows only the queue limit to do the work. */
export const changed = (a: Params, b: Params) => b.rate < a.rate || capacity(b) > capacity(a) + 1e-9 || b.retries < a.retries || b.timeout > a.timeout

const LIMITS = [5, 10, 20, 50, 100, 200, 500, 1000, Infinity], first: Params = { rate: 60, serviceMs: 100, workers: 10, limit: Infinity, timeout: 1, retries: 0 }
const Slide = ({ label, value, min, max, step = 1, set }: { label: string; value: number; min: number; max: number; step?: number; set: (n: number) => void }) => <label>{label}<input type="range" min={min} max={max} step={step} value={value} onChange={e => set(+e.target.value)} /></label>
const pct = (x: number) => `${Math.round(x * 100)}%`, secs = (x: number) => x < 1 ? `${Math.round(x * 1000)} ms` : `${x.toFixed(1)} s`

function View({ win }: LabProps) {
  const sim = useRef<Sim>(null as unknown as Sim), [, redraw] = useState(0), [p, setP] = useState(first), [running, setRun] = useState(false), live = useRef(p)
  if (!sim.current) sim.current = create()
  const s = sim.current
  const go = (n: number) => { const x = sim.current; advance(x, live.current, n); if (x.flags.knee) win('knee'); if (x.flags.storm) win('storm'); if (x.flags.recovered) win('shed'); redraw(k => k + 1) }
  const goRef = useRef(go); useEffect(() => { goRef.current = go })
  useEffect(() => { if (!running) return; const t = setInterval(() => goRef.current(.4), 100); return () => clearInterval(t) }, [running])
  const set = (k: keyof Params) => (n: number) => { live.current = { ...live.current, [k]: n }; setP(live.current); sim.current.calm = Math.max(sim.current.calm, sim.current.now) }
  const cap = capacity(p), rate = rateNow(s, p), w = over(s), long = waiting(s), dead = s.queue.reduce((n, a, i) => n + +(i >= s.head && a.dead), 0), unit = Math.max(1, Math.ceil(long / 80)), deadCells = Math.round(dead / unit), cells = Math.ceil(long / unit)
  const hist = s.secs.filter(h => h.t + 1 <= s.now + 1e-6).slice(-60), top = Math.max(cap, ...hist.map(h => Math.max(h.fresh, h.good + h.wasted))) * 1.1, topQ = Math.max(20, ...hist.map(h => h.queue)), low = s.now - s.lowSince
  const state = !s.now ? 'Press Run to start the clock.' : rate > cap ? `Overloaded: ${Math.round(rate)} requests arrive each second, and the workers can finish ${Math.round(cap)}.` : w.n >= 5 && w.good < .5 * w.fresh ? `Collapsed: load is only ${pct(rate / cap)} of capacity, but most answers come too late.` : 'Healthy: most answers arrive in time.'
  const stat = (label: string, value: string, bad = false) => <div><p className={`num mid ${bad ? 'bad' : ''}`}>{value}</p><p className="mute">{label}</p></div>
  return <div className="two"><section className="panel stack">
    <div className="row between"><b role="status" className={state.startsWith('Healthy') || !s.now ? '' : 'bad'} style={{ flex: '1 1 240px' }}>{state}</b><span className="mute num">{Math.round(s.now)} s</span></div>
    <div className="stack tight"><div className="row between"><h4>Queue: {long} waiting</h4><span className="mute">{p.limit === Infinity ? 'no limit' : `limit ${p.limit}`}{unit > 1 && `, 1 box = ${unit}`}</span></div>
      <div className="well" role="img" aria-label={`${long} requests wait, and ${dead} of them have no client waiting any more`} style={{ display: 'flex', flexWrap: 'wrap', alignContent: 'start', gap: 3, height: 104, overflow: 'hidden', padding: 10 }}>{Array.from({ length: cells }, (_, i) => <i key={i} style={{ width: 13, height: 13, borderRadius: 2, background: i < deadCells ? 'var(--red)' : 'var(--good)' }} />)}{!cells && <span className="mute">empty</span>}</div>
      <p className="mute"><span className="good">Green</span>: a client is still waiting. <span className="bad">Red</span>: the client gave up, but a worker will do the job anyway. Now {dead} of {long}.</p></div>
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))', gap: 14 }}>{stat('workers busy', pct(w.busy), w.busy > .9)}{stat('average wait in queue', secs(w.wait), w.wait > p.timeout)}{stat('useful answers each second', w.good.toFixed(0), w.n >= 5 && w.good < .5 * w.fresh)}{stat('tries each second, with retries', w.attempts.toFixed(0), w.attempts > cap)}</div>
    <div className="stack tight"><h4>Work finished each second</h4><svg viewBox="0 0 60 100" preserveAspectRatio="none" style={{ width: '100%', height: 150, display: 'block', background: 'var(--well)', borderRadius: 4 }} role="img" aria-label={`Useful answers ${w.good.toFixed(0)} each second, wasted ${w.wasted.toFixed(0)}, capacity ${cap.toFixed(0)}`}>
      {hist.map((h, i) => <g key={h.t}><rect x={i + .06} width=".88" y={100 - h.good / top * 100} height={h.good / top * 100} fill="var(--good)" /><rect x={i + .06} width=".88" y={100 - (h.good + h.wasted) / top * 100} height={h.wasted / top * 100} fill="var(--red)" /></g>)}
      <polyline points={hist.map((h, i) => `${i + .5},${100 - h.fresh / top * 100}`).join(' ')} fill="none" stroke="var(--blue)" strokeWidth="2.5" vectorEffect="non-scaling-stroke" /><line x1="0" x2="60" y1={100 - cap / top * 100} y2={100 - cap / top * 100} stroke="var(--ink)" strokeWidth="1.5" strokeDasharray="6 4" vectorEffect="non-scaling-stroke" /></svg>
      <p className="mute"><span className="good">Green</span>: in time. <span className="bad">Red</span>: too late, wasted. <span style={{ color: 'var(--blue)' }}>Blue line</span>: new requests. Dashed: capacity, {Math.round(cap)} each second.</p></div>
    <div className="stack tight"><h4>Queue length, up to {topQ}</h4><svg viewBox="0 0 60 100" preserveAspectRatio="none" style={{ width: '100%', height: 60, display: 'block', background: 'var(--well)', borderRadius: 4 }} role="img" aria-label={`Queue length over the last minute, now ${long}`}>{hist.map((h, i) => <rect key={h.t} x={i} width="1.02" y={100 - h.queue / topQ * 100} height={h.queue / topQ * 100} fill="var(--act)" />)}</svg></div></section>
    <section className="panel stack"><div className="row"><button className="main" onClick={() => setRun(!running)}>{running ? 'Pause' : 'Run'}</button><button onClick={() => { setRun(false); go(1) }}>Step 1 s</button><button onClick={() => { setRun(false); go(10) }}>Skip 10 s</button></div>
      <button className="lamp" disabled={s.now < s.spikeUntil} onClick={() => { s.spikeUntil = s.now + 10; redraw(k => k + 1) }}>{s.now < s.spikeUntil ? `Spike: ${Math.ceil(s.spikeUntil - s.now)} s left` : `Send ${SPIKE}× load for 10 s`}</button>
      {s.flags.storm && <p className={`result ${s.flags.recovered ? 'ok' : 'no'}`}>{s.flags.recovered ? 'The queue recovered under the same load. Shedding did it.' : !s.storm ? 'That storm ended for another reason. For goal 3, start a new one, then change only the queue limit.' : changed(s.storm, p) ? 'For goal 3, put the arrival rate, workers, service time, timeout and retries back. Only the queue limit may help.' : 'The storm feeds itself. For goal 3, change only the queue limit. A limit that is too high will not help.'}</p>}
      {!s.flags.storm && s.overloaded >= 1 && low > 0 && w.good < .5 * w.fresh && w.attempts > cap && <p className="well">The load has been back below 80% for {Math.floor(low)} s. Does the queue recover?</p>}
      <Slide label={`Arrivals: ${p.rate} each second (${pct(p.rate / cap)} of capacity)`} value={p.rate} min={1} max={200} set={set('rate')} />
      <Slide label={`Service time: ${p.serviceMs} ms on average`} value={p.serviceMs} min={20} max={200} step={10} set={set('serviceMs')} />
      <Slide label={`Workers: ${p.workers}`} value={p.workers} min={1} max={20} set={set('workers')} />
      <Slide label={`Queue limit: ${p.limit === Infinity ? 'none' : p.limit}`} value={LIMITS.indexOf(p.limit)} min={0} max={LIMITS.length - 1} set={i => set('limit')(LIMITS[i])} />
      <Slide label={`Client gives up after ${p.timeout.toFixed(1)} s`} value={p.timeout} min={.5} max={5} step={.5} set={set('timeout')} />
      <Slide label={`Retries for each request: ${p.retries}`} value={p.retries} min={0} max={5} set={set('retries')} />
      <button className="plain" onClick={() => { setRun(false); sim.current = create(); live.current = first; setP(first); redraw(k => k + 1) }}>Start again</button></section></div>
}

const lab: Lab = {
  id: 'queue-backpressure', title: 'A queue that stays broken after the spike', track: 'async-systems', View,
  blurb: 'Clients send work, a queue holds it, and workers do it. Cause an overload that does not end when the load drops, then fix it.',
  goals: [
    { id: 'knee', text: 'With arrivals below capacity and no retries, make the average wait more than 3× the service time' },
    { id: 'storm', text: 'Cause a retry storm: after a spike, load is below 80% of capacity for 20 seconds, but less than half of the requests get a useful answer' },
    { id: 'shed', text: 'Recover from that storm by changing only the queue limit, until 90% of requests get a useful answer' },
  ],
  teach: 'Wait time does not grow in a straight line. As workers get close to 100% busy, a small random burst has no spare time to clear, so the queue climbs steeply.\n\nOnce the wait is longer than the client timeout, every answer comes too late. Workers stay 100% busy on work that nobody wants. **Retries** multiply the load, so the queue stays full after the spike ends. This is a **metastable failure**.\n\nA short queue fixes it. Refusing work costs little, and accepted work still finishes in time. The limit must be below about `capacity × timeout`. A longer limit only stores requests that will expire.\n\nIn this model, arrivals and service times are random (exponential), the queue is first in, first out, and refusal is free. A client retries at once after a timeout, and after half a second when refused. Real refusals still cost some CPU.',
  ask: 'The service is in a retry storm right now, and you cannot change the clients. What do you do first, and what do you change afterwards?',
  answer: 'First, cut the work that reaches the workers. **Shed load** at the edge or put a short limit on the queue, and drop the old backlog, because nobody is waiting for it. Adding workers helps only if capacity rises above the load **with** retries. Let traffic back in slowly, because cold caches lower capacity.\n\nAfterwards, make it hard to repeat. Pass a **deadline** with each request, so that workers skip expired jobs. Limit the queue by expected wait, not by a large round number. Ask clients to use exponential backoff with jitter and a **retry budget**, such as retries at no more than 10% of normal traffic. Alert on useful answers and on the age of the oldest job, because CPU and throughput look busy and normal in a collapse.',
}
export default lab

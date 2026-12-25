import { useEffect, useMemo, useState } from 'react'
import type { Lab, LabProps } from './index'

export type Pt = [number, number]
type Surface = { name: string; dim: 1 | 2; f: (p: Pt) => number; grad: (p: Pt) => Pt; start: Pt; best: Pt; x: Pt; y: Pt; about: string }
export const KAPPA = 40
/** For one-dimensional surfaces, the second coordinate is always 0, and y is the range of the loss axis. */
export const SURFACES: Record<string, Surface> = {
  bowl: { name: 'Bowl', dim: 1, f: ([x]) => x * x, grad: ([x]) => [2 * x, 0], start: [2.6, 0], best: [0, 0], x: [-3, 3], y: [-.8, 9], about: 'loss = x². One minimum, at 0.' },
  valleys: { name: 'Two valleys', dim: 1, f: ([x]) => x ** 4 / 4 - x * x + .3 * x, grad: ([x]) => [x ** 3 - 2 * x + .3, 0], start: [2.4, 0], best: [-1.48397, 0], x: [-2.6, 2.6], y: [-1.9, 4.2], about: 'loss = x⁴/4 − x² + 0.3x. The left valley is deeper.' },
  ravine: { name: 'Ravine', dim: 2, f: ([x, y]) => (x * x + KAPPA * y * y) / 2, grad: ([x, y]) => [x, KAPPA * y], start: [-9, 1.6], best: [0, 0], x: [-10, 10], y: [-3, 3], about: `loss = (x² + ${KAPPA}y²) / 2. It is ${KAPPA} times steeper across than along.` },
  curved: { name: 'Curved valley', dim: 2, f: ([x, y]) => (1 - x) ** 2 + 10 * (y - x * x) ** 2, grad: ([x, y]) => [-2 * (1 - x) - 40 * x * (y - x * x), 20 * (y - x * x)], start: [-1.4, 2.6], best: [1, 1], x: [-2, 2], y: [-1, 3], about: 'loss = (1 − x)² + 10(y − x²)², a mild form of the Rosenbrock function.' },
}
export type Frame = { p: Pt; v: Pt; loss: number }
const MAX = 200
function normals(seed: number) { let a = seed >>> 0; const u = () => { a = a + 0x6d2b79f5 >>> 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 2 ** 32 }; return () => Math.sqrt(-2 * Math.log(1 - u())) * Math.cos(2 * Math.PI * u()) }
/** Gradient descent with heavy-ball momentum: v = beta*v + g, then p = p - lr*v. Stops early once it has diverged. */
export function descend(s: Surface, lr: number, beta: number, noise: number, seed: number): Frame[] {
  const rnd = normals(seed), out: Frame[] = [{ p: s.start, v: [0, 0], loss: s.f(s.start) }]
  while (out.length <= MAX) {
    const { p, v } = out[out.length - 1], g = s.grad(p)
    const nv: Pt = [beta * v[0] + g[0] + noise * rnd(), s.dim === 2 ? beta * v[1] + g[1] + noise * rnd() : 0], np: Pt = [p[0] - lr * nv[0], p[1] - lr * nv[1]], loss = s.f(np)
    out.push({ p: np, v: nv, loss }); if (!(loss < 1000 * out[0].loss)) break
  }
  return out
}
export const diverged = (r: Frame[]) => !(r[r.length - 1].loss < 1000 * r[0].loss)
/** First step from which the loss stays under the target to the end of the run, or -1. */
export function settles(r: Frame[], target = 1e-3) { if (diverged(r)) return -1; let i = r.length; while (i > 0 && r[i - 1].loss < target) i--; return i < r.length ? i : -1 }
/** Contour lines by marching squares: an SVG path for one level. */
export function contour(s: Surface, level: number, n = 110) {
  const at = (i: number, j: number): Pt => [s.x[0] + (s.x[1] - s.x[0]) * i / n, s.y[0] + (s.y[1] - s.y[0]) * j / n]; let d = ''
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const c = [at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)], z = c.map(s.f), hit: Pt[] = []
    for (let k = 0; k < 4; k++) { const a = z[k], b = z[(k + 1) % 4]; if (a < level !== b < level) { const t = (level - a) / (b - a), q = c[(k + 1) % 4]; hit.push([c[k][0] + t * (q[0] - c[k][0]), c[k][1] + t * (q[1] - c[k][1])]) } }
    for (let k = 0; k + 1 < hit.length; k += 2) d += `M${pos(s, hit[k])}L${pos(s, hit[k + 1])}`
  }
  return d
}
const PW = 360, PH = 230, AXIS: [number, string][] = [[1e6, '10⁶'], [1e3, '1,000'], [1, '1'], [1e-3, '0.001'], [1e-6, '10⁻⁶']]
const pos = (s: Surface, [x, y]: Pt) => [(x - s.x[0]) / (s.x[1] - s.x[0]) * PW, PH - (y - s.y[0]) / (s.y[1] - s.y[0]) * PH].map(v => +Math.max(-900, Math.min(900, v)).toFixed(1))
const sig = (n: number) => !Number.isFinite(n) ? 'infinite' : Math.abs(n) >= 1e5 ? n.toExponential(1) : Math.abs(n) >= 100 ? n.toFixed(0) : Math.abs(n) < 1e-3 && n !== 0 ? n.toExponential(1) : `${+n.toPrecision(3)}`

/** Text over an SVG stays the same size on a phone and on a wide screen. x and y are in SVG units. */
const Tag = ({ x, y, h, c = 'var(--mute)', shift = '-50%', bg, children }: { x: number; y: number; h: number; c?: string; shift?: string; bg?: boolean; children: React.ReactNode }) => <span aria-hidden style={{ position: 'absolute', left: `${x / PW * 100}%`, top: `${y / h * 100}%`, transform: `translate(${shift}, -50%)`, color: c, background: bg ? 'var(--code)' : undefined, padding: bg ? '0 5px' : 0, borderRadius: 3, fontSize: 14, lineHeight: 1.3, whiteSpace: 'nowrap', pointerEvents: 'none' }}>{children}</span>

function View({ win }: LabProps) {
  const [id, setId] = useState('bowl'), [lp, setLp] = useState(-1.5), [beta, setBeta] = useState(0), [noise, setNoise] = useState(0), [seed, setSeed] = useState(1), [step, setStep] = useState(0), [run, setRun] = useState(false)
  const s = SURFACES[id], lr = 10 ** lp, r = useMemo(() => descend(s, lr, beta, noise, seed), [s, lr, beta, noise, seed]), at = Math.min(step, r.length - 1), end = at === r.length - 1, now = r[at]
  useEffect(() => { if (!run) return; if (end) { setRun(false); setStep(Infinity); return } const t = setTimeout(() => setStep(at + 1), 60); return () => clearTimeout(t) }, [run, at, end])
  const boom = diverged(r), ok = settles(r), deep = id === 'valleys' && !boom && r.slice(-10).every(f => Math.abs(f.p[0] - s.best[0]) < .1)
  // The claim "momentum did it" needs the same run without momentum to stay in the shallow valley.
  const escaped = useMemo(() => { if (!deep || beta === 0 || noise > 0) return false; const plain = descend(s, lr, 0, 0, seed); return !diverged(plain) && plain[plain.length - 1].p[0] > .5 }, [deep, beta, noise, lr, s, seed])
  useEffect(() => { if (!end) return; if (boom) win('diverge'); if (escaped) win('escape'); if (id === 'ravine' && noise === 0 && ok >= 0 && ok < 40) win('ravine') }, [end, boom, escaped, ok, id, noise]) // eslint-disable-line
  const lines = useMemo(() => s.dim === 2 ? (id === 'ravine' ? [.5, 3, 10, 25, 50, 90, 150] : [.6, 2, 5, 12, 30, 70, 140]).map(l => contour(s, l)) : [], [s, id])
  const spot = (p: Pt) => pos(s, s.dim === 1 ? [p[0], s.f(p)] : p), here = spot(now.p), off = here[0] < 0 || here[0] > PW || here[1] < 0 || here[1] > PH, trail = r.slice(0, at + 1).map(f => spot(f.p))
  const curve = useMemo(() => s.dim === 1 ? Array.from({ length: 121 }, (_, i) => spot([s.x[0] + (s.x[1] - s.x[0]) * i / 120, 0]).join()).join(' ') : '', [s]) // eslint-disable-line
  const lo = -6, hi = 6, ly = (l: number) => 100 - (Math.max(lo, Math.min(hi, Math.log10(Math.max(Number.isFinite(l) ? Math.abs(l) : 1e6, 1e-6)))) - lo) / (hi - lo) * 92, gap = (f: Frame) => f.loss - s.f(s.best), best = spot(s.best), begin = spot(s.start)
  const pick = (k: string) => { setId(k); setStep(0); setRun(false) }
  const verdict = !end ? `Step ${at} of up to ${MAX}.` : boom ? `Diverged at step ${at}. The loss passed 1,000 times its first value.` : id === 'valleys' && !deep ? now.p[0] > .5 ? 'It is in the shallow right valley. The deeper one is on the left.' : 'It has not settled in the deep valley.' : id === 'valleys' ? `It settled in the deep left valley.${beta > 0 && !escaped && noise === 0 ? ' But it gets there without momentum too.' : ''}` : ok >= 0 ? `The loss is under 0.001 from step ${ok} on.` : 'After 200 steps, the loss still does not stay under 0.001.'
  return <div className="two"><section className="panel stack">
    <div className="tabs" style={{ flexWrap: 'wrap' }} role="group" aria-label="Loss surface">{Object.entries(SURFACES).map(([k, v]) => <button key={k} aria-pressed={k === id} onClick={() => pick(k)}>{v.name}</button>)}</div><p className="mute">{s.about}</p>
    <div style={{ position: 'relative' }}><svg viewBox={`0 0 ${PW} ${PH}`} role="img" aria-label={`${s.name}. Step ${at}, loss ${sig(now.loss)}.`} style={{ display: 'block', width: '100%', background: 'var(--code)', border: '1px solid var(--line)', borderRadius: 6 }}>
      {s.dim === 1 ? <polyline points={curve} fill="none" stroke="var(--mute)" strokeWidth="2.5" /> : lines.map((d, i) => <path key={i} d={d} fill="none" stroke="var(--mute)" strokeWidth="1" opacity={.95 - i * .08} />)}
      <g stroke="var(--good)" strokeWidth="2.5"><path d={`M${best[0] - 6} ${best[1]}h12M${best[0]} ${best[1] - 6}v12`} /></g>
      <polyline points={trail.map(p => p.join()).join(' ')} fill="none" stroke="var(--red)" strokeWidth="1.3" opacity=".75" />{trail.map((p, i) => <circle key={i} cx={p[0]} cy={p[1]} r="2.4" fill="var(--red)" />)}
      {!off && <circle cx={here[0]} cy={here[1]} r="6.5" fill="var(--red)" stroke="var(--code)" strokeWidth="2" />}</svg>
      <Tag x={PW / 2} y={s.dim === 1 ? 14 : PH - 14} h={PH} bg>{s.dim === 1 ? 'height = loss, across = x' : 'each line joins points of equal loss'}</Tag><Tag x={best[0]} y={best[1] - 20} h={PH} c="var(--good)" bg><b>lowest</b></Tag><Tag x={begin[0]} y={begin[1] + 18} h={PH} c="var(--ink)" shift={begin[0] > PW / 2 ? '-115%' : '-10%'} bg>start</Tag>{off && <Tag x={PW / 2} y={PH / 2} h={PH} c="var(--red)" bg><b>It has left the picture</b></Tag>}</div>
    <div className="row"><button className="main" onClick={() => { if (run) setRun(false); else { if (end) setStep(0); setRun(true) } }}>{run ? 'Pause' : 'Run'}</button><button disabled={end} onClick={() => { setRun(false); setStep(at + 1) }}>Take one step</button><button disabled={end} onClick={() => { setRun(false); setStep(Infinity) }}>Skip to the end</button><button disabled={!at} onClick={() => { setRun(false); setStep(0) }}>Start again</button></div>
    <h3>Distance above the lowest loss, step by step</h3>
    <div style={{ position: 'relative', paddingBottom: 20 }}><div style={{ position: 'relative' }}><svg viewBox={`0 0 ${PW} 106`} role="img" aria-label="Loss at each step, on a log scale" style={{ display: 'block', width: '100%' }}>
      {AXIS.map(([v, t]) => <line key={t} x1="48" x2={PW} y1={ly(v)} y2={ly(v)} stroke={v === 1e-3 ? 'var(--good)' : 'var(--line)'} strokeDasharray={v === 1e-3 ? '5 4' : undefined} />)}
      {id === 'ravine' && <line x1={48 + 40 / MAX * (PW - 48)} x2={48 + 40 / MAX * (PW - 48)} y1="6" y2="100" stroke="var(--good)" strokeDasharray="5 4" />}
      <polyline points={r.slice(0, at + 1).map((f, i) => `${(48 + i / MAX * (PW - 48)).toFixed(1)},${ly(gap(f)).toFixed(1)}`).join(' ')} fill="none" stroke="var(--red)" strokeWidth="2" /></svg>
      {AXIS.map(([v, t]) => <Tag key={t} x={43} y={ly(v)} h={106} shift="-100%" c={v === 1e-3 ? 'var(--good)' : undefined}>{t}</Tag>)}{[0, 40, 100, 200].map(n => <Tag key={n} x={48 + n / MAX * (PW - 48)} y={114} h={106} shift={n === 200 ? '-100%' : '-50%'}>{n ? n : 'step 0'}</Tag>)}</div></div></section>
    <section className="panel stack"><label>Learning rate: {sig(lr)}<input style={{ accentColor: 'var(--act)' }} type="range" min="-3" max="0.3" step="0.02" value={lp} onChange={e => setLp(+e.target.value)} /></label>
      <label>Momentum: {beta.toFixed(2)}<input style={{ accentColor: 'var(--act)' }} type="range" min="0" max="0.98" step="0.01" value={beta} onChange={e => setBeta(+e.target.value)} /></label>
      <label>Batch noise in the gradient: {noise ? `±${noise.toFixed(1)}` : 'none'}<input style={{ accentColor: 'var(--act)' }} type="range" min="0" max="5" step="0.1" value={noise} onChange={e => setNoise(+e.target.value)} /></label>{noise > 0 && <button onClick={() => setSeed(x => x + 1)}>Draw new noise</button>}
      <p className={`result ${end ? boom || id === 'valleys' && !deep || id !== 'valleys' && ok < 0 ? 'no' : 'ok' : ''}`} role="status">{verdict}</p>
      <dl style={{ margin: 0, display: 'grid', gridTemplateColumns: 'auto 1fr', gap: '6px 16px' }}>{([['Position', now.p], ['Gradient', s.grad(now.p)], ['Velocity', now.v]] as [string, Pt][]).map(([k, p]) => <div key={k} style={{ display: 'contents' }}><dt className="mute">{k}</dt><dd style={{ margin: 0, textAlign: 'end' }}>{s.dim === 1 ? sig(p[0]) : `${sig(p[0])}, ${sig(p[1])}`}</dd></div>)}<dt className="mute">Loss</dt><dd style={{ margin: 0, textAlign: 'end' }}><b className="num mid">{sig(now.loss)}</b></dd></dl>
      <pre style={{ fontSize: 14 }}><code>{`v = ${beta.toFixed(2)} * v + gradient\np = p - ${sig(lr)} * v`}</code></pre></section></div>
}

const lab: Lab = {
  id: 'gradient-descent', title: 'Diverge, escape and cross a ravine', track: 'machine-learning', View,
  blurb: 'Set the learning rate, momentum and noise, then watch real gradient steps on four loss surfaces.',
  goals: [
    { id: 'diverge', text: 'Make training diverge, so that the loss passes 1,000 times its first value' },
    { id: 'escape', text: 'In Two valleys, with no noise, settle in the deep valley using momentum, at a learning rate that gets stuck without it' },
    { id: 'ravine', text: 'In the Ravine, with no noise, bring the loss under 0.001 before step 40, and keep it there' },
  ],
  teach: 'Each step moves against the gradient. The **learning rate** scales the step. Too small is slow. Too large jumps over the minimum and lands higher on the other side, again and again.\n\nThe limit comes from curvature. On a quadratic, plain descent diverges once the rate passes 2 divided by the steepest curvature. A ravine is hard because the steep direction sets that limit, while the flat direction needs far more speed.\n\n**Momentum** keeps a running sum of gradients. Sideways zigzags cancel out, and steady progress adds up. It can also carry the point over a small hill. Too much of it overshoots and circles.\n\nThis model has two weights at most, and adds random noise to exact gradients. Real batch noise comes from sampling data, and real losses have millions of directions.',
  ask: 'Your training loss falls well for 2,000 steps, then jumps to NaN. Lowering the learning rate fixes it but makes training three times slower. What do you try instead?',
  answer: 'First find the cause. Log the gradient norm for each step, and check the batch just before the jump: one bad batch, an overflow in 16-bit floats, or a log of zero can all do it.\n\nIf the norm spikes on rare batches, **clip the gradient norm**, which limits only those steps. If it fails as the rate peaks, use a longer warm-up and then decay it, because the usable rate depends on the curvature where you are now. For float16 overflow, use bfloat16, which has the range of float32, or dynamic loss scaling, which skips a step whose gradients overflow. You then keep the fast rate for most steps, rather than paying for the worst step everywhere.',
}
export default lab

import { useRef, useState, type PointerEvent } from 'react'
import type { Lab, LabProps } from './index'

export type V2 = [number, number]
export type Word = { w: string; q: V2; k: V2; v: V2 }
const at = (deg: number, r: number): V2 => [Math.round(r * Math.cos(deg * Math.PI / 180) * 10) / 10, Math.round(r * Math.sin(deg * Math.PI / 180) * 10) / 10]
export const START: Word[] = [
  { w: 'robot', q: at(300, 1.5), k: at(38, 2.4), v: at(20, 2.6) }, { w: 'dropped', q: at(35, 2), k: at(95, 2.3), v: at(80, 2.6) }, { w: 'glass', q: at(100, 2), k: at(-28, 2.4), v: at(-40, 2.6) },
  { w: 'because', q: at(88, 2), k: at(200, 2.2), v: at(140, 2.6) }, { w: 'it', q: at(48, 2.4), k: at(150, 2.3), v: at(200, 2.6) }, { w: 'broke', q: at(-20, 2), k: at(262, 2.3), v: at(260, 2.6) },
]
export const dot = (a: V2, b: V2) => a[0] * b[0] + a[1] * b[1], len = (a: V2) => Math.hypot(a[0], a[1])
export const cos = (a: V2, b: V2) => { const n = len(a) * len(b); return n < 1e-9 ? 0 : dot(a, b) / n }
const soft = (xs: number[]) => { const m = Math.max(...xs), e = xs.map(x => Math.exp(x - m)), s = e.reduce((a, b) => a + b, 0); return e.map(x => x / s) }
/** One row of scaled dot-product attention with a single head. */
export function attend(ws: Word[], i: number, mask: boolean, scale: boolean) {
  const raw = ws.map(x => dot(ws[i].q, x.k)), scaled = raw.map(x => scale ? x / Math.SQRT2 : x), weights = soft(scaled.map((x, j) => mask && j > i ? -Infinity : x))
  const out: V2 = [0, 0]; ws.forEach((x, j) => { out[0] += weights[j] * x.v[0]; out[1] += weights[j] * x.v[1] })
  return { raw, scaled, weights, out }
}
/** Chance given to the word that really comes next: softmax of output · value, with the value reused as the word's output vector. */
export function nextChance(ws: Word[], i: number, mask: boolean, scale: boolean) { if (i >= ws.length - 1) return null; const { out } = attend(ws, i, mask, scale); return soft(ws.map(x => dot(out, x.v)))[i + 1] }
export function judge(ws: Word[], mask: boolean, scale: boolean) {
  const a = attend(ws, 4, true, scale), won: string[] = [], focus = mask && a.weights[2] > .6
  if (focus) won.push('noun')
  if (focus && len(ws[0].v) > .05 && cos(ws[0].v, ws[2].v) <= .5 && len(a.out) > .05 && cos(a.out, ws[0].v) > cos(a.out, ws[2].v)) won.push('value')
  if (!mask) for (let i = 0; i < ws.length - 1; i++) if (nextChance(ws, i, false, scale)! > .6 && nextChance(ws, i, true, scale)! < .3) { won.push('leak'); break }
  return won
}

type Part = 'q' | 'k' | 'v'
const PART = { q: 'query', k: 'key', v: 'value' }, X = (x: number) => 160 + x * 42, Y = (y: number) => 160 - y * 42, r1 = (x: number) => Math.max(-3, Math.min(3, Math.round(x * 10) / 10)), pc = (x: number) => `${Math.round(x * 100)}%`
function Arrow({ v, color, name, on, dash, mid, down }: { v: V2; color: string; name: string; on?: boolean; dash?: boolean; mid?: boolean; down?: (e: PointerEvent) => void }) {
  const x = X(v[0]), y = Y(v[1]), n = len(v) || 1, lx = mid ? 160 + v[0] * 21 + v[1] / n * 27 : Math.max(34, Math.min(286, x + v[0] / n * 34)), ly = mid ? 165 - v[1] * 21 + v[0] / n * 17 : Math.max(12, Math.min(312, y - v[1] / n * 20 + 5))
  return <g onPointerDown={down} style={{ pointerEvents: down ? undefined : 'none', cursor: down ? 'grab' : undefined, touchAction: down ? 'none' : undefined }}><line x1="160" y1="160" x2={x} y2={y} stroke={color} strokeWidth={on ? 5 : 3} strokeDasharray={dash ? '6 4' : undefined} />{down && <circle cx={x} cy={y} r="22" fill="transparent" />}<circle cx={x} cy={y} r={on ? 10 : 7} fill={color} stroke="var(--panel)" strokeWidth="2" /><text x={lx} y={ly} textAnchor="middle" fontSize="15" fontWeight="600" fill={color} stroke="var(--panel)" strokeWidth="4" paintOrder="stroke">{name}</text></g>
}
function Plane({ label, move, children }: { label: string; move: (v: V2) => void; children: React.ReactNode }) {
  const ref = useRef<SVGSVGElement>(null)
  return <svg ref={ref} viewBox="0 0 320 320" role="img" aria-label={label} style={{ width: '100%', maxHeight: 380, userSelect: 'none', WebkitUserSelect: 'none', background: 'var(--panel)' }} onPointerDown={e => { try { e.currentTarget.setPointerCapture(e.pointerId) } catch { /* pointer already gone */ } }}
    onPointerMove={e => { if (!e.buttons) return; const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(ref.current!.getScreenCTM()!.inverse()); move([r1((p.x - 160) / 42), r1((160 - p.y) / 42)]) }}>
    {[1, 2, 3].map(r => <circle key={r} cx="160" cy="160" r={r * 42} fill="none" stroke="var(--line)" />)}<path d="M30 160H290M160 30V290" stroke="var(--line)" />{children}</svg>
}
function View({ win }: LabProps) {
  const [ws, setWs] = useState(START), [i, setI] = useState(4), [mask, setMask] = useState(true), [scale, setScale] = useState(true), [part, setPart] = useState<Part>('q'), [j, setJ] = useState(4), drag = useRef<{ p: Part; j: number } | null>(null)
  const a = attend(ws, i, mask, scale), train = nextChance(ws, i, mask, scale), live = nextChance(ws, i, true, scale), best = a.weights.indexOf(Math.max(...a.weights))
  const go = (n: Word[], m: boolean, s: boolean) => { setWs(n); setMask(m); setScale(s); judge(n, m, s).forEach(win) }
  const put = (p: Part, n: number, v: V2) => go(ws.map((x, y) => y === n ? { ...x, [p]: v } : x), mask, scale)
  const grab = (p: Part, n: number) => () => { drag.current = { p, j: n }; setPart(p); setJ(n) }, move = (v: V2) => { if (drag.current) put(drag.current.p, drag.current.j, v) }
  const row = (n: number) => { setI(n); if (part === 'q') setJ(n) }, cur = ws[j][part]
  return <div className="stack" style={{ gap: 24 }} onPointerUp={() => { drag.current = null }} onPointerCancel={() => { drag.current = null }}>
    <section className="panel stack"><h3>Which word is looking?</h3>
      <div className="tabs" role="group" aria-label="Word that is looking">{ws.map((x, n) => <button key={x.w} aria-pressed={n === i} onClick={() => row(n)}>{x.w}</button>)}</div>
      <div className="row" style={{ gap: 20 }}><label className="row"><input type="checkbox" checked={mask} onChange={e => go(ws, e.target.checked, scale)} />Causal mask: hide later words</label><label className="row"><input type="checkbox" checked={scale} onChange={e => go(ws, mask, e.target.checked)} />Divide scores by √2</label><button className="plain" onClick={() => { setWs(START); setMask(true); setScale(true) }}>Reset vectors</button></div>
      <div className="stack" style={{ gap: 8 }}>{ws.map((x, n) => { const hid = mask && n > i; return <div key={x.w} style={{ display: 'grid', gridTemplateColumns: '72px minmax(0,1fr) 62px', gap: 10, alignItems: 'center' }}><b>{x.w}</b><div style={{ height: 22, background: 'var(--well)', borderRadius: 3 }}>{hid ? <small className="mute" style={{ paddingLeft: 8 }}>hidden by the mask</small> : <i style={{ display: 'block', height: '100%', width: `${a.weights[n] * 100}%`, background: n > i ? 'var(--red)' : 'var(--act)', borderRadius: 3 }} />}</div><b className="num">{pc(a.weights[n])}</b></div> })}</div>
      <p role="status"><b>{ws[i].w}</b> looks most at <b>{ws[best].w}</b>, with {pc(a.weights[best])} of its attention.{!mask && i < 5 ? ' Red bars are words that come later. A generating model would not have them yet.' : ''}</p></section>
    <div style={{ display: 'grid', gap: 24, gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 320px), 1fr))' }}>
      <section className="panel stack"><h3>Where to look: query against keys</h3><p>Drag any dot. A key that points the same way as the red query scores high.</p>
        <Plane label={`Query of ${ws[i].w} and the keys of all words`} move={move}>{ws.map((x, n) => <Arrow key={n} v={x.k} color={mask && n > i ? 'var(--mute)' : 'var(--act)'} name={x.w} on={part === 'k' && j === n} dash={mask && n > i} down={grab('k', n)} />)}<Arrow v={ws[i].q} color="var(--red)" name={`${ws[i].w}?`} on={part === 'q'} mid down={grab('q', i)} /></Plane></section>
      <section className="panel stack"><h3>What it reads: values</h3><p>Drag any dot. The red output is the values, mixed by attention.</p>
        <Plane label={`Values of all words and the output for ${ws[i].w}`} move={move}>{ws.map((x, n) => <Arrow key={n} v={x.v} color={mask && n > i ? 'var(--mute)' : 'var(--act)'} name={x.w} on={part === 'v' && j === n} dash={mask && n > i} down={grab('v', n)} />)}<Arrow v={a.out} color="var(--red)" name="output" mid /></Plane></section></div>
    <div className="two"><section className="panel stack"><h3>The sums for “{ws[i].w}”</h3><div className="scroll md"><table><thead><tr>{['Word', 'Score q·k', scale ? 'After ÷ √2' : 'Not scaled', 'Softmax', 'Weight × value'].map(h => <th key={h} style={{ minWidth: 76 }}>{h}</th>)}</tr></thead><tbody>{ws.map((x, n) => { const hid = mask && n > i; return <tr key={x.w} className={hid ? 'mute' : ''}><td>{x.w}</td><td>{a.raw[n].toFixed(2)}</td><td>{hid ? 'set to −∞' : a.scaled[n].toFixed(2)}</td><td>{a.weights[n].toFixed(2)}</td><td>{x.v.map(c => (c * a.weights[n]).toFixed(2).replace('-0.00', '0.00')).join(', ')}</td></tr> })}<tr><td><b>Output</b></td><td /><td /><td>1.00</td><td><b>{a.out.map(c => c.toFixed(2)).join(', ')}</b></td></tr></tbody></table></div></section>
      <section className="panel stack"><h3>Can “{ws[i].w}” guess the next word?</h3>{train === null || live === null ? <p>This is the last word, so there is nothing to guess. Pick another one.</p> : <><p>The real next word is <b>{ws[i + 1].w}</b>. Chance the model gives it:</p>{([['In training', train], ['When generating', live]] as const).map(([n, x]) => <div key={n} className="stack tight"><div className="row between"><span>{n}</span><b className="num mid">{pc(x)}</b></div><div className="meter"><i style={{ width: pc(x) }} /></div></div>)}<p>{mask ? 'Same number twice, because training hides what generation cannot have.' : train > live + .1 ? 'Training looks better only because the answer was visible.' : 'The later words are visible in training, but this word is not using the answer yet.'}</p></>}</section></div>
    <section className="panel stack"><h3>Set a vector exactly</h3><div className="row"><label>Word<select value={j} onChange={e => { setJ(+e.target.value); if (part === 'q') setI(+e.target.value) }}>{ws.map((x, n) => <option key={n} value={n}>{x.w}</option>)}</select></label><label>Vector<select value={part} onChange={e => { const p = e.target.value as Part; setPart(p); if (p === 'q') setJ(i) }}>{(['q', 'k', 'v'] as Part[]).map(p => <option key={p} value={p}>{PART[p]}</option>)}</select></label></div>
        <div style={{ display: 'grid', gap: 20, gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 240px), 1fr))' }}>{([0, 1] as const).map(c => <label key={c}>{c ? 'Up and down' : 'Left and right'}: {cur[c].toFixed(1)}<input type="range" min="-3" max="3" step="0.1" value={cur[c]} onChange={e => put(part, j, c ? [cur[0], +e.target.value] : [+e.target.value, cur[1]])} /></label>)}</div></section>
  </div>
}

const lab: Lab = {
  id: 'attention', title: 'Self-attention by hand', track: 'llm', View,
  blurb: '“The robot dropped the glass because it broke.” What does “it” mean? Drag small vectors until attention finds the answer, then break the rule that hides the future.',
  goals: [
    { id: 'noun', text: 'With the mask on, make “it” give more than 60% of its attention to “glass”' },
    { id: 'value', text: 'Keep that attention on “glass”, yet make the output of “it” point more towards the value of “robot” (their two values must stay at least 60° apart)' },
    { id: 'leak', text: 'Turn the mask off and make any word cheat: over 60% on its next word in training, under 30% when generating' },
  ],
  teach: 'Each word has three vectors. The **query** says what it wants. The **key** says what it offers. The **value** is what it hands over. Score = query · key. Divide by √d, so that long vectors do not push softmax to nearly all or nothing. Hide later words by setting their score to −∞. Softmax gives weights that add up to 1. The output is the weighted sum of the values.\n\nSo a high weight tells you where a word **looked**, not what **changed**. A large weight on a tiny value moves almost nothing.\n\nWithout the mask, training lets a word read its own answer. The loss looks great and generation fails.\n\nSimplified: one head, two dimensions, six words, no positions, and vectors set by hand. In a real model, learned matrices make them from each word’s embedding. The guess reuses each value as that word’s output vector.',
  ask: 'Why divide by √d, and not by d or by nothing?',
  answer: 'If the parts of a query and a key are independent, with mean 0 and variance 1, their dot product is a sum of d such products. Its **variance is d**, so its typical size grows with **√d**. Dividing by √d brings the variance back to 1 at any width.\n\nWith no scaling, large scores saturate softmax: one weight is near 1, the rest are near 0, and the gradient through softmax almost vanishes. Dividing by d over-corrects: scores shrink towards 0 as d grows, and attention starts close to uniform. Note that d is the size of **one head**, not of the whole model.',
}
export default lab

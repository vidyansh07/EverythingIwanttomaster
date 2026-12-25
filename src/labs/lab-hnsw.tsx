import { useEffect, useMemo, useRef, useState } from 'react'
import type { Lab, LabProps } from './index'

export type Pt = [number, number]
export const W = 360, H = 280, COUNT = 200, EFC = 40, LEVELS = 4
function rng(seed: number) { return () => { seed = seed + 0x6d2b79f5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 2 ** 32 } }
const d2 = (a: Pt, b: Pt) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2
const CENTRES: Pt[] = [[70, 65], [180, 45], [300, 85], [100, 205], [250, 215]]
/** Five clusters and some scattered points. */
export function makePoints(n: number, seed: number): Pt[] {
  const r = rng(seed), clamp = (v: number, m: number) => Math.min(m - 8, Math.max(8, v)), g = () => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r())
  return Array.from({ length: n }, (_, i) => { if (i % 5 === 4) return [8 + r() * (W - 16), 8 + r() * (H - 16)]; const c = CENTRES[Math.floor(r() * 5)]; return [clamp(c[0] + g() * 24, W), clamp(c[1] + g() * 22, H)] })
}
/** links[layer].get(node) = its neighbours in that layer */
export type Graph = { M: number; pts: Pt[]; links: Map<number, number[]>[]; entry: number; top: number }
export type Look = { layer: number; node: number; from: number }
/** Algorithm 2 of the HNSW paper: best-first search in one layer with a beam of ef results. */
export function searchLayer(g: Graph, q: Pt, start: number[], ef: number, layer: number, log?: Look[]) {
  const seen = new Set(start), d = (n: number) => d2(g.pts[n], q), by = (a: number[], b: number[]) => a[0] - b[0]
  let open = start.map(n => [d(n), n]).sort(by), best = [...open]
  while (open.length) {
    const [dc, c] = open.shift()!; if (best.length >= ef && dc > best.at(-1)![0]) break
    for (const n of g.links[layer].get(c) ?? []) {
      if (seen.has(n)) continue
      seen.add(n); const dn = d(n); log?.push({ layer, node: n, from: c })
      if (best.length < ef || dn < best.at(-1)![0]) { open.push([dn, n]); open.sort(by); best.push([dn, n]); best.sort(by); if (best.length > ef) best.pop() }
    }
  }
  return best.map(b => b[1])
}
/** Algorithm 4: keep a candidate only if it is closer to the new point than to any link already kept. */
function choose(g: Graph, at: Pt, cand: number[], m: number) {
  const out: number[] = []
  for (const c of [...cand].sort((a, b) => d2(g.pts[a], at) - d2(g.pts[b], at))) { if (out.length >= m) break; if (out.every(o => d2(g.pts[c], g.pts[o]) > d2(g.pts[c], at))) out.push(c) }
  return out
}
export function buildGraph(pts: Pt[], M: number, seed = 5): Graph {
  const r = rng(seed), g: Graph = { M, pts, links: [new Map()], entry: 0, top: 0 }
  pts.forEach((p, i) => {
    const lv = Math.min(LEVELS - 1, Math.floor(-Math.log(1 - r()) / Math.log(M)))
    if (!i) { for (let l = 0; l <= lv; l++) (g.links[l] ??= new Map()).set(0, []); g.top = lv; return }
    let ep = [g.entry]; for (let l = g.top; l > lv; l--) ep = searchLayer(g, p, ep, 1, l).slice(0, 1)
    for (let l = lv; l >= 0; l--) {
      g.links[l] ??= new Map(); if (l > g.top) { g.links[l].set(i, []); continue }
      const near = searchLayer(g, p, ep, EFC, l), pick = choose(g, p, near, M), max = l ? M : 2 * M; g.links[l].set(i, pick); ep = near
      for (const n of pick) { const ns = g.links[l].get(n)!; ns.push(i); if (ns.length > max) g.links[l].set(n, choose(g, pts[n], ns, max)) }
    }
    if (lv > g.top) { g.top = lv; g.entry = i }
  })
  return g
}
/** Algorithm 5 with k = 1. looks lists every distance calculation in order. */
export function search(g: Graph, q: Pt, ef: number) {
  const looks: Look[] = [{ layer: g.top, node: g.entry, from: -1 }]; let ep = [g.entry]
  for (let l = g.top; l > 0; l--) ep = searchLayer(g, q, ep, 1, l, looks).slice(0, 1)
  return { found: searchLayer(g, q, ep, ef, 0, looks)[0], looks }
}
export const exact = (pts: Pt[], q: Pt) => pts.reduce((b, p, i) => d2(p, q) < d2(pts[b], q) ? i : b, 0)
export const EF_MAX = 40
/** The smallest ef that finds the true nearest point, or 0 if none does. */
export function leastEf(g: Graph, q: Pt) { const t = exact(g.pts, q); for (let ef = 1; ef <= EF_MAX; ef++) if (search(g, q, ef).found === t) return ef; return 0 }
export function recall(g: Graph, qs: Pt[], ef: number) { let ok = 0, sum = 0; for (const q of qs) { const s = search(g, q, ef); sum += s.looks.length; if (s.found === exact(g.pts, q)) ok++ } return { recall: ok / qs.length, checks: sum / qs.length } }

export const points = makePoints(COUNT, 3), queries = makePoints(200, 99), RECALL = 1, BUDGET = 30
const START: Pt = [205, 130]

function View({ win }: LabProps) {
  const [M, setM] = useState(3), [ef, setEf] = useState(2), [q, setQ] = useState<Pt>(START), [tab, setTab] = useState(0), [at, setAt] = useState<number | null>(null), [run, setRun] = useState(false), svg = useRef<SVGSVGElement>(null)
  /** The setting that missed for the current query. */
  const [missed, setMissed] = useState<{ q: Pt; M: number } | null>(null)
  const g = useMemo(() => buildGraph(points, M), [M]), s = useMemo(() => search(g, q, ef), [g, q, ef]), truth = useMemo(() => exact(points, q), [q]), least = useMemo(() => leastEf(g, q), [g, q]), all = useMemo(() => recall(g, queries, ef), [g, ef])
  const hit = s.found === truth, n = s.looks.length, k = at ?? n, layer = Math.min(at === null ? tab : s.looks[Math.max(0, k - 1)].layer, g.top), sameTry = missed?.q === q && missed.M === M
  const [claim, setClaim] = useState(''), clear = () => { setAt(null); setRun(false); setClaim('') }
  // Wait until the sliders rest, so that dragging past an answer does not count.
  useEffect(() => { const id = setTimeout(() => {
    if (!hit) { setMissed({ q, M }); win('miss') }
    if (all.recall >= RECALL && all.checks <= BUDGET) win('tune')
  }, 600); return () => clearTimeout(id) }, [q, M, ef]) // eslint-disable-line
  useEffect(() => { if (!run) return; const id = setInterval(() => setAt(a => Math.min((a ?? 0) + 1, n)), 260); return () => clearInterval(id) }, [run, n])
  useEffect(() => { if (run && at !== null && at >= n) setRun(false) }, [run, at, n])
  const judge = () => {
    if (!hit) return setClaim('Not yet. This setting still misses.')
    if (ef > least) return setClaim('It finds the point, but a smaller ef also does, with fewer checks.')
    setClaim(`Yes. ef ${ef} is the smallest that works, with ${n} checks.`); win('fix')
  }
  const move = (e: React.MouseEvent) => { const r = svg.current!.getBoundingClientRect(); setQ([Math.round((e.clientX - r.left) / r.width * W), Math.round((e.clientY - r.top) / r.height * H)]); clear() }
  const shown = s.looks.slice(0, k), seen = new Set(shown.filter(l => l.layer === layer).flatMap(l => l.from < 0 ? [l.node] : [l.from, l.node])), done = k >= n, here = g.links[layer]
  const edges = useMemo(() => [...here].flatMap(([a, ns]) => ns.map(b => `M${points[a]}L${points[b]}`)).join(''), [here])
  return <div className="stack" style={{ gap: 24 }}><div className="two"><section className="panel stack">
    <div className="tabs" role="group" aria-label="Layer shown">{Array.from({ length: g.top + 1 }, (_, i) => i).map(l => <button key={l} aria-pressed={layer === l} style={{ paddingInline: 9 }} onClick={() => { setTab(l); setAt(null); setRun(false) }}>Layer {l}</button>)}</div>
    <svg ref={svg} viewBox={`0 0 ${W} ${H}`} style={{ background: 'var(--well)', borderRadius: 6, cursor: 'crosshair', width: '100%' }} onClick={move} role="img" aria-label={`Layer ${layer}. ${seen.size} of ${here.size} points visited. The search ${hit ? 'found' : 'missed'} the true nearest point.`}>
      <path d={edges} stroke="var(--mute)" strokeWidth=".7" opacity=".55" fill="none" />
      {shown.filter(l => l.layer === layer && l.from >= 0).map((l, i) => <line key={i} x1={points[l.from][0]} y1={points[l.from][1]} x2={points[l.node][0]} y2={points[l.node][1]} stroke="var(--ink)" strokeWidth="1.6" />)}
      {[...here.keys()].map(i => <circle key={i} cx={points[i][0]} cy={points[i][1]} r={seen.has(i) ? 4.6 : 3} fill={seen.has(i) ? '#f3cf7a' : 'var(--panel)'} stroke={seen.has(i) ? '#14211d' : 'var(--mute)'} strokeWidth="1.2" />)}
      {!done && k > 0 && <circle cx={points[shown[k - 1].node][0]} cy={points[shown[k - 1].node][1]} r="8" fill="none" stroke="var(--blue)" strokeWidth="2.5" />}
      {done && layer === 0 && <><circle cx={points[truth][0]} cy={points[truth][1]} r="9.5" fill="none" stroke="var(--good)" strokeWidth="2.5" />{<rect x={points[s.found][0] - 6} y={points[s.found][1] - 6} width="12" height="12" fill="none" stroke="var(--blue)" strokeWidth="2.5" />}</>}
      <path d={`M${q[0] - 8} ${q[1]}h16M${q[0]} ${q[1] - 8}v16`} stroke="var(--red)" strokeWidth="3.5" /></svg>
    <div className="row" style={{ gap: 14 }}>
      <span className="row" style={{ gap: 6 }}><svg width="18" height="18" aria-hidden><path d="M9 1v16M1 9h16" stroke="var(--red)" strokeWidth="3.5" /></svg>Query</span>
      <span className="row" style={{ gap: 6 }}><svg width="18" height="18" aria-hidden><circle cx="9" cy="9" r="5" fill="#f3cf7a" stroke="#14211d" /></svg>Visited</span>
      <span className="row" style={{ gap: 6 }}><svg width="18" height="18" aria-hidden><rect x="3" y="3" width="12" height="12" fill="none" stroke="var(--blue)" strokeWidth="2.5" /></svg>Search answer</span>
      <span className="row" style={{ gap: 6 }}><svg width="20" height="20" aria-hidden><circle cx="10" cy="10" r="8" fill="none" stroke="var(--good)" strokeWidth="2.5" /></svg>True nearest</span></div>
    <p className="mute">Layer {layer} holds {here.size} of the {COUNT} points. Tap the picture to move the query.</p>
    <div className="row"><button className="main" onClick={() => { setRun(false); setAt(at === null || at >= n ? 1 : at + 1) }}>Step</button><button onClick={() => { if (!run && (at === null || at >= n)) setAt(1); setRun(!run) }}>{run ? 'Pause' : 'Run the search'}</button>{at !== null && <button onClick={() => { setAt(null); setRun(false); setTab(0) }}>Show the result</button>}<button onClick={() => { setQ([Math.round(8 + Math.random() * (W - 16)), Math.round(8 + Math.random() * (H - 16))]); clear() }}>Move the query at random</button></div>
    {at !== null && <p>Distance check {k} of {n}, on layer {layer}.</p>}</section>
    <section className="panel stack">
      <label>Beam width ef: {ef}<input type="range" min="1" max={EF_MAX} value={ef} onChange={e => { setEf(+e.target.value); clear() }} /></label>
      <label>Links for each point, M: {M}<input type="range" min="2" max="10" value={M} onChange={e => { setM(+e.target.value); clear() }} /></label>
      <div role="status" className="stack tight"><h3>This query</h3><p className={`num mid ${hit ? 'good' : 'bad'}`}>{hit ? 'Found the true nearest' : 'Missed the true nearest'}</p>
        <p>{hit ? 'The walk ended at the right point.' : least ? 'The walk got stuck next to a point that is close, but not the closest. A larger ef keeps more paths open.' : `No ef up to ${EF_MAX} finds it. In this graph the links do not lead there. Change M, or move the query.`}</p>
        {sameTry && least > 0 && <><div><button onClick={judge}>Claim: ef {ef} is the smallest that works</button></div>{claim && <p>{claim}</p>}</>}</div>
      {([['Graph search', n], ['Exact search', COUNT]] as const).map(([t, v]) => <div key={t} className="stack tight"><div className="row between"><span>{t}</span><b className="num">{v} distance checks</b></div><div className="meter"><i style={{ width: `${v / COUNT * 100}%` }} /></div></div>)}
      <h3>200 other queries, same settings</h3><div className="row" style={{ gap: 24, alignItems: 'end' }}><div><p className="num big">{(all.recall * 100).toFixed(1).replace('.0', '')}%</p><p>recall</p></div><div><p className="num big">{all.checks.toFixed(1)}</p><p>checks on average</p></div></div></section></div></div>
}

const lab: Lab = {
  id: 'hnsw', title: 'Vector search that is fast because it can be wrong', track: 'databases', View,
  blurb: 'Search 200 points by walking a layered graph instead of checking them all. Make the walk miss, then repair it cheaply.',
  goals: [
    { id: 'miss', text: 'Move the query, or change ef or M, so that the search misses the true nearest point' },
    { id: 'fix', text: 'Keep that query and that M. Find the smallest ef that works, then claim it' },
    { id: 'tune', text: `Reach ${RECALL * 100}% recall on the 200 queries with ${BUDGET} distance checks or fewer on average` },
  ],
  teach: 'Each point keeps links to a few nearby points. A few points also appear in higher layers, where links are longer. The search starts at the top, walks greedily towards the query, then drops a layer.\n\nIn the bottom layer it keeps the **ef** best points found so far, and stops when nothing open is closer than the worst of them. A small ef stops early, in a local minimum. A larger ef costs more checks. **M** is fixed when you build: more links give better routes, but use more memory and more checks at each step. No ef can follow a link that does not exist.\n\n**Simplified here:** two dimensions, 200 points, one nearest neighbour, at most 4 layers. The build and search steps follow the HNSW paper, with a build beam of 40. Real embeddings have hundreds of dimensions, where distances are much less intuitive.',
  ask: 'Search over 5 million document chunks has good recall. Then you add a filter, `tenant_id = 42`, that matches 0.1 percent of the chunks, and most queries return fewer than 10 results. Why, and how do you fix it?',
  answer: 'The index finds the ef nearest chunks of **all** tenants, and the filter then removes almost all of them. With ef at 100 and 0.1 percent matching, you expect about 0.1 matching rows if the tenant is spread evenly. A higher ef alone cannot repair this at a sensible cost.\n\nThe tenant has about 5,000 chunks. An **exact scan** over only those rows, found through a normal index on `tenant_id`, is fast and has perfect recall. For large tenants, use a **partition or index for each tenant**. Between the two, use an engine that applies the filter during the walk, or iterative scans that continue until enough rows match.\n\nMeasure recall against exact search for each tenant size, not only on average.',
}
export default lab

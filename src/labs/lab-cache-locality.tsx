import { useEffect, useMemo, useState } from 'react'
import type { Lab, LabProps } from './index'

export type Cache = { line: number; sets: number; ways: number }
export type Order = 'row' | 'column' | 'block'
export const HIT = 4, MISS = 200, DEFAULT: Cache = { line: 64, sets: 16, ways: 4 }
/** Element visited at each step, as [row, column] packed into row * n + column. */
export function visit(n: number, order: Order, b: number): Uint32Array {
  const out = new Uint32Array(n * n); let k = 0
  if (order === 'row') for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) out[k++] = i * n + j
  else if (order === 'column') for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) out[k++] = i * n + j
  else for (let bi = 0; bi < n; bi += b) for (let bj = 0; bj < n; bj += b) for (let j = bj; j < Math.min(bj + b, n); j++) for (let i = bi; i < Math.min(bi + b, n); i++) out[k++] = i * n + j
  return out
}
/** 0 hit, 1 first touch, 2 capacity miss, 3 conflict miss */
export type Kind = 0 | 1 | 2 | 3
export type Result = { path: Uint32Array; kinds: Uint8Array; count: number[]; cycles: number }
/** Real LRU set-associative cache. A shadow fully associative cache of the same size separates conflict from capacity misses. */
export function runCache(n: number, pad: number, order: Order, b: number, c: Cache, upTo = Infinity, held?: number[][]): Result {
  const path = visit(n, order, b), end = Math.min(path.length, upTo), kinds = new Uint8Array(end), sets: number[][] = held ?? Array.from({ length: c.sets }, () => []), shadow = new Map<number, 1>(), seen = new Set<number>(), size = c.sets * c.ways, count = [0, 0, 0, 0]
  for (let t = 0; t < end; t++) {
    const line = lineOf(path[t], n, pad, c), s = sets[line % c.sets], at = s.indexOf(line), inFull = shadow.delete(line)
    shadow.set(line, 1); if (shadow.size > size) shadow.delete(shadow.keys().next().value!)
    if (at >= 0) s.splice(at, 1); else if (s.length >= c.ways) s.pop()
    s.unshift(line)
    const k: Kind = at >= 0 ? 0 : !seen.has(line) ? 1 : inFull ? 3 : 2; seen.add(line); kinds[t] = k; count[k]++
  }
  return { path, kinds, count, cycles: count[0] * HIT + (end - count[0]) * MISS }
}
/** 8-byte numbers, stored row by row. pad adds unused numbers to the end of each row. */
export const lineOf = (cell: number, n: number, pad: number, c: Cache) => Math.floor((Math.floor(cell / n) * (n + pad) + cell % n) * 8 / c.line)
/** The lines the first column needs, the sets they reach, and how many sit in a set with more lines than ways. */
export function columnFit(n: number, pad: number, c: Cache) {
  const lines = new Set(Array.from({ length: n }, (_, i) => lineOf(i * n, n, pad, c))), per = new Map<number, number>()
  for (const l of lines) per.set(l % c.sets, (per.get(l % c.sets) ?? 0) + 1)
  return { lines: lines.size, sets: per.size, crowded: [...per.values()].reduce((s, v) => s + (v > c.ways ? v : 0), 0) }
}
const pow2 = (n: number) => (n & n - 1) === 0, same = (c: Cache) => c.line === 64 && c.sets === 16 && c.ways === 4
export function reached(n: number, pad: number, b: number, c: Cache, r: Record<Order, Result>) {
  const N = n * n; if (!same(c) || !pow2(n)) return []
  return [!pad && r.column.count[3] / N > 0.8 && 'conflict', !pad && r.column.count[3] / N > 0.8 && b > 1 && r.block.cycles <= r.row.cycles * 1.1 && 'block', n >= 32 && pad > 0 && r.column.cycles <= r.row.cycles * 1.1 && 'pad'].filter(Boolean) as string[]
}

const KINDS = [['Hit', '#8fb8a4'], ['First touch', '#9fbce6'], ['Capacity miss', '#f3cf7a'], ['Conflict miss', '#dd5a42']] as const
const NAMES: Record<Order, string> = { row: 'Row by row', column: 'Column by column', block: 'In blocks' }
const kb = (b: number) => b < 1024 ? `${b} bytes` : `${b / 1024} KiB`

function View({ win }: LabProps) {
  const [n, setN] = useState(40), [pad, setPad] = useState(0), [b, setB] = useState(32), [c, setC] = useState(DEFAULT), [order, setOrder] = useState<Order>('column'), [at, setAt] = useState(80), [run, setRun] = useState(false)
  const all = useMemo(() => ({ row: runCache(n, pad, 'row', b, c), column: runCache(n, pad, 'column', b, c), block: runCache(n, pad, 'block', b, c) }), [n, pad, b, c])
  // Wait until the sliders rest, so that dragging past an answer does not count.
  useEffect(() => { const id = setTimeout(() => { for (const g of reached(n, pad, b, c, all)) win(g) }, 600); return () => clearTimeout(id) }, [all]) // eslint-disable-line
  const N = n * n, t = Math.min(at, N), r = all[order], stride = (n + pad) * 8
  useEffect(() => { if (!run) return; const id = setInterval(() => setAt(a => Math.min(a + Math.max(1, Math.round(n / 8)), N)), 60); return () => clearInterval(id) }, [run, n, N])
  useEffect(() => { if (run && at >= N) setRun(false) }, [run, at, N])
  const held = useMemo(() => { const h: number[][] = Array.from({ length: c.sets }, () => []); runCache(n, pad, order, b, c, t, h); return h }, [n, pad, order, b, c, t])
  const paths = useMemo(() => { const d = ['', '', '', '']; for (let i = 0; i < t; i++) { const p = r.path[i]; d[r.kinds[i]] += `M${p % n} ${Math.floor(p / n)}h1v1h-1z` } return d }, [r, t, n])
  const now = t ? r.path[t - 1] : -1, nowLine = now < 0 ? -1 : lineOf(now, n, pad, c), used = held.filter(x => x.length).length
  const set = (f: () => void) => { f(); setRun(false) }, cw = 320 / c.sets, ch = Math.min(22, 120 / c.ways), most = Math.max(...Object.values(all).map(x => x.cycles))
  const col = columnFit(n, pad, c)
  return <div className="stack" style={{ gap: 24 }}>
    <section className="panel stack"><h2>Cycles to add up every number once</h2>{(['row', 'column', 'block'] as const).map(o => { const x = all[o]; return <div key={o} className="stack tight"><div className="row between"><span>{NAMES[o]}</span><b className="num">{x.cycles.toLocaleString('en')} cycles, {((N - x.count[0]) / N * 100).toFixed(1)}% misses</b></div>
      <div style={{ display: 'flex', height: 26, width: `${x.cycles / most * 100}%`, borderRadius: 4, overflow: 'hidden' }} role="img" aria-label={x.count.map((v, i) => `${KINDS[i][0]}: ${v}`).join(', ')}>{x.count.map((v, i) => <span key={i} title={`${KINDS[i][0]}: ${v}`} style={{ width: `${v * (i ? MISS : HIT) / x.cycles * 100}%`, background: KINDS[i][1] }} />)}</div></div> })}
      <div className="row" style={{ gap: 14 }}>{KINDS.map(([k, col]) => <span key={k} className="row" style={{ gap: 6 }}><i style={{ width: 15, height: 15, borderRadius: 3, background: col }} />{k}</span>)}</div>
      <div className="grid" style={{ alignItems: 'start' }}><div className="stack tight"><label>Matrix size: {n} × {n}{pow2(n) ? ', a power of two' : ''}<input type="range" min="8" max="128" value={n} onChange={e => set(() => { const v = +e.target.value; setN(v); setAt(v * 2) })} /></label><div className="row" style={{ gap: 6 }}>{[16, 32, 64, 128].map(v => <button key={v} type="button" aria-pressed={n === v} aria-label={`Set matrix size to ${v}`} style={{ padding: '4px 12px' }} onClick={() => set(() => { setN(v); setAt(v * 2) })}>{v}</button>)}</div></div>
        <label>Block size: {b} × {b}<input type="range" min="1" max="5" value={Math.log2(b)} onChange={e => set(() => { setB(2 ** +e.target.value); setOrder('block'); setAt(n * 2) })} /></label>
        <label>Padding: {pad} unused {pad === 1 ? 'number' : 'numbers'} after each row<input type="range" min="0" max="8" value={pad} onChange={e => set(() => setPad(+e.target.value))} /></label></div>
      <p className="mute">A hit costs {HIT} cycles and a miss costs {MISS}. These are round numbers for a first-level cache and main memory.</p></section>
    <div className="two"><section className="panel stack">
      <div className="tabs" style={{ flexWrap: 'wrap' }} role="group" aria-label="Traversal shown">{(['row', 'column', 'block'] as const).map(o => <button key={o} aria-pressed={order === o} onClick={() => set(() => { setOrder(o); setAt(n * 2) })}>{NAMES[o]}</button>)}</div>
      <svg viewBox={`0 0 ${n} ${n}`} style={{ width: '100%', maxWidth: 460, justifySelf: 'center', overflow: 'visible', background: 'var(--well)' }} role="img" aria-label={`The matrix after ${t} accesses in ${NAMES[order].toLowerCase()} order`}>{paths.map((d, i) => <path key={i} d={d} fill={KINDS[i][1]} />)}{now >= 0 && <rect x={now % n - .3} y={Math.floor(now / n) - .3} width="1.6" height="1.6" fill="none" stroke="var(--ink)" strokeWidth={n / 130} />}</svg>
      <div className="row"><button className="main" disabled={t >= N} onClick={() => { setRun(false); setAt(t + 1) }}>Step one access</button><button disabled={t >= N && !run} onClick={() => setRun(!run)}>{run ? 'Pause' : 'Run'}</button><button onClick={() => { setRun(false); setAt(0) }}>Back to the start</button></div>
      <label>Accesses shown: {t.toLocaleString('en')} of {N.toLocaleString('en')}<input type="range" min="0" max={N} value={t} onChange={e => { setRun(false); setAt(+e.target.value) }} /></label></section>
      <section className="panel stack"><h3>Inside the cache at this moment</h3>
        <svg viewBox={`0 0 320 ${ch * c.ways + 22}`} role="img" aria-label={`${used} of ${c.sets} sets hold data`}>{held.map((ls, s) => <g key={s}>{Array.from({ length: c.ways }, (_, w) => { const l = ls[w]; return <rect key={w} x={s * cw + 1} y={w * ch + 1} width={cw - 2} height={ch - 2} rx="2" fill={l === undefined ? 'var(--well)' : l === nowLine ? '#f3cf7a' : '#8fb8a4'} stroke="var(--mute)" strokeWidth=".7" /> })}{(s % 4 === 0 || s === c.sets - 1) && <text x={s * cw + cw / 2} y={ch * c.ways + 17} fontSize="13" textAnchor="middle" fill="currentColor">{s}</text>}</g>)}</svg>
        <p>{c.sets} sets across, {c.ways} {c.ways === 1 ? 'way' : 'ways'} down. <b>{used} of {c.sets} sets</b> hold data. Yellow is the line just used.</p>
        <p className={col.crowded ? 'bad' : ''}>The first column needs {col.lines} lines. They land in {col.sets} {col.sets === 1 ? 'set' : 'sets'} with room for {col.sets * c.ways}. {col.crowded ? `${col.crowded === col.lines ? 'All' : col.crowded} of them are in a set that gets more lines than it has ways, so they push each other out before the next column can reuse them.` : all.column.count[2] + all.column.count[3] ? 'This column fits. But rows do not start on a line boundary, so in later columns some rows move to a new line before others. The extra lines push out lines that are still needed.' : 'Every set has enough ways, so the next column can reuse them.'}</p>
        <p className="mute">Rows start {stride} bytes apart, which is {(stride / c.line).toFixed(2).replace(/\.?0+$/, '')} lines. The cache holds {kb(c.line * c.sets * c.ways)}.</p>
        <label>Line size<select value={c.line} onChange={e => set(() => setC({ ...c, line: +e.target.value }))}>{[32, 64, 128].map(x => <option key={x} value={x}>{x} bytes</option>)}</select></label>
        <div className="pairs"><label>Sets<select value={c.sets} onChange={e => set(() => setC({ ...c, sets: +e.target.value }))}>{[8, 16, 32].map(x => <option key={x}>{x}</option>)}</select></label><label>Ways<select value={c.ways} onChange={e => set(() => setC({ ...c, ways: +e.target.value }))}>{[1, 2, 4, 8].map(x => <option key={x}>{x}</option>)}</select></label></div>
        {!same(c) && <button onClick={() => set(() => setC(DEFAULT))}>Restore the goal cache: 64 bytes, 16 sets, 4 ways</button>}</section></div></div>
}

const lab: Lab = {
  id: 'cache-locality', title: 'The same sum, many times slower', track: 'foundations', View,
  blurb: 'Add up a matrix in three orders on a simulated CPU cache. The work is the same. The waiting for memory is not.',
  goals: [
    { id: 'conflict', text: 'With the starting cache, find a power-of-two matrix size where more than 80% of column-by-column accesses are conflict misses' },
    { id: 'block', text: 'At such a size, get the blocked order within 10% of the cycles of row by row' },
    { id: 'pad', text: 'At a power-of-two size of 32 or more, get column by column within 10% of row by row, without changing the cache' },
  ],
  teach: 'Memory moves in **lines**, not single numbers. With 64-byte lines, one miss brings in eight 8-byte numbers. Row by row uses all eight. Column by column jumps to a new line each time.\n\nThat is still fine if the cache keeps those lines until the next column. But a line may go into only **one set**, picked by its address. When rows start a power-of-two distance apart, many of them share a few sets. They evict each other while other sets stay empty. These are **conflict misses**.\n\n**Blocks** reuse each line before it is evicted. **Padding** changes the distance, so rows spread over all sets. For a plain sum, row by row is best. Blocks matter when code must go in both directions, as in a transpose or a matrix product.\n\n**Simplified here:** one cache level, LRU, read only, no prefetching and no overlap between misses.',
  ask: 'A matrix transpose takes far longer at size 4096 than at 4100, on the same machine. A colleague says the bigger size should be slower. How do you explain it, prove it and fix it?',
  answer: 'At 4096 with 8-byte numbers, rows start exactly 32 KiB apart. In a first-level cache with 64 sets of 64-byte lines, the set repeats every 4 KiB, so **every row of a column maps to the same set**. A second level with 1,024 sets repeats every 64 KiB. A column reaches only 2 sets there with huge pages, and at most 16 with normal 4 KiB pages, because the physical address picks the set. At 4100, each row moves by 32 more bytes. The 4,100 lines of a column, about 256 KiB, then spread out and can stay in the second level until the next column.\n\nProve it with hardware counters, such as second-level cache misses in `perf stat`, and time sizes 4095, 4096 and 4097. A spike only at the power of two points to conflicts, not capacity. TLB misses can add to it, so count those as well.\n\nFix it with a padded row length, or with small blocks. If conflicts remain inside a block, copy the block to a compact buffer first, as fast matrix libraries do.',
}
export default lab

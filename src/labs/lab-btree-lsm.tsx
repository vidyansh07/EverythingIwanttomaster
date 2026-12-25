import { useEffect, useMemo, useState } from 'react'
import type { Lab, LabProps } from './index'

/** Keys that fit in one disk page. Real pages hold far more. */
export const PAGE = 4
export type Page = { id: number; keys: number[]; kids?: Page[] }
export type Tree = { root: Page; height: number; written: number; last: Set<number> }

/** B+ tree: values live in leaves, inner pages hold separators. Every changed page is one page write. */
export function buildTree(keys: number[]): Tree {
  let next = 1, written = 0, last = new Set<number>(), height = 1
  const page = (k: number[], kids?: Page[]): Page => ({ id: next++, keys: k, kids })
  const write = (p: Page) => { written++; last.add(p.id) }
  let root = page([])
  const insert = (p: Page, k: number): { sep: number; right: Page } | null => {
    if (!p.kids) {
      let at = p.keys.findIndex(x => x >= k); if (at < 0) at = p.keys.length
      if (p.keys[at] !== k) p.keys.splice(at, 0, k)
      write(p)
      if (p.keys.length <= PAGE) return null
      const right = page(p.keys.splice(p.keys.length >> 1)); write(right)
      return { sep: right.keys[0], right }
    }
    const i = childAt(p, k), up = insert(p.kids[i], k); if (!up) return null
    p.keys.splice(i, 0, up.sep); p.kids.splice(i + 1, 0, up.right); write(p)
    if (p.keys.length <= PAGE) return null
    const mid = p.keys.length >> 1, sep = p.keys[mid], right = page(p.keys.splice(mid + 1), p.kids.splice(mid + 1)); p.keys.pop(); write(right)
    return { sep, right }
  }
  for (const k of keys) { last = new Set(); const up = insert(root, k); if (up) { root = page([up.sep], [root, up.right]); height++; write(root) } }
  return { root, height, written, last }
}
const childAt = (p: Page, k: number) => { const i = p.keys.findIndex(x => k < x); return i < 0 ? p.keys.length : i }
/** The pages a lookup reads, root first. */
export function treePath(t: Tree, k: number) { const out: Page[] = []; let p: Page | undefined = t.root; while (p) { out.push(p); p = p.kids?.[childAt(p, k)] } return out }

const mix = (x: number, seed: number) => { x = Math.imul(x ^ seed, 0x9e3779b1); x ^= x >>> 15; x = Math.imul(x, 0x85ebca77); x ^= x >>> 13; x = Math.imul(x, 0xc2b2ae3d); return (x ^ x >>> 16) >>> 0 }
export type Bloom = { bits: Uint8Array; k: number }
export function makeBloom(keys: number[], perKey: number): Bloom | null {
  if (!perKey) return null
  const b = { bits: new Uint8Array(keys.length * perKey), k: Math.max(1, Math.round(perKey * Math.LN2)) }
  for (const x of keys) for (const i of spots(b, x)) b.bits[i] = 1
  return b
}
const spots = (b: Bloom, x: number) => Array.from({ length: b.k }, (_, i) => mix(x, 0x51ed27 + i * 7919) % b.bits.length)
export const maybeIn = (b: Bloom | null, x: number) => !b || spots(b, x).every(i => b.bits[i])

export type Run = { id: number; level: number; keys: number[]; bloom: Bloom | null }
/** fan = how many runs a level may hold before they are merged into the next level. 0 = never merge. */
export type Opts = { mem: number; fan: number; bloom: number }
export type Lsm = { mem: number[]; runs: Run[]; flushed: number; compacted: number; last: Set<number> }
/** Tiered LSM tree. runs is ordered newest first. */
export function buildLsm(keys: number[], o: Opts): Lsm {
  let id = 1, mem = new Set<number>(), runs: Run[] = [], flushed = 0, compacted = 0, last = new Set<number>()
  const add = (level: number, ks: Set<number>) => { const s = [...ks].sort((a, b) => a - b), r = { id: id++, level, keys: s, bloom: makeBloom(s, o.bloom) }; last.add(r.id); return r }
  const pages = (r: Run) => Math.ceil(r.keys.length / PAGE)
  for (const k of keys) {
    last = new Set(); mem.add(k); if (mem.size < o.mem) continue
    const r = add(0, mem); flushed += pages(r); runs.unshift(r); mem = new Set()
    for (let lv = 0; o.fan; lv++) {
      const here = runs.filter(x => x.level === lv); if (here.length < o.fan) break
      const m = add(lv + 1, new Set(here.flatMap(x => x.keys))); compacted += pages(m)
      const at = runs.indexOf(here[0]); runs.splice(at, here.length, m)
    }
  }
  return { mem: [...mem].sort((a, b) => a - b), runs, flushed, compacted, last }
}
export type Probe = { run: Run; page: number; why: 'range' | 'bloom' | 'empty' | 'found' }
/** Newest first, stop at the first match. The page index of a run and its filter are held in memory. */
export function lsmLookup(l: Lsm, k: number) {
  if (l.mem.includes(k)) return { inMem: true, found: true, reads: 0, probes: [] as Probe[] }
  const probes: Probe[] = []
  for (const run of l.runs) {
    if (k < run.keys[0] || k > run.keys.at(-1)!) { probes.push({ run, page: -1, why: 'range' }); continue }
    if (!maybeIn(run.bloom, k)) { probes.push({ run, page: -1, why: 'bloom' }); continue }
    let page = 0; while (run.keys[(page + 1) * PAGE] <= k) page++
    const hit = run.keys.slice(page * PAGE, (page + 1) * PAGE).includes(k); probes.push({ run, page, why: hit ? 'found' : 'empty' }); if (hit) break
  }
  return { inMem: false, found: probes.at(-1)?.why === 'found', reads: probes.filter(p => p.page >= 0).length, probes }
}
/** Mean pages read over every absent key between the smallest and largest stored key. */
export function missCost(l: Lsm, keys: number[]) {
  const have = new Set(keys), lo = Math.min(...keys), hi = Math.max(...keys); let n = 0, sum = 0
  for (let k = lo; k <= hi; k++) if (!have.has(k)) { n++; sum += lsmLookup(l, k).reads }
  return n ? sum / n : 0
}
const shuffled = (() => { const a = Array.from({ length: 999 }, (_, i) => i + 1); for (let i = a.length - 1; i; i--) { const j = mix(i, 77) % (i + 1);[a[i], a[j]] = [a[j], a[i]] } return a })()
export type Order = 'random' | 'ascending'
export const nextKeys = (have: number[], order: Order, n: number) => { const s = new Set(have), src = order === 'random' ? shuffled : Array.from({ length: 199 }, (_, i) => (i + 1) * 5); return src.filter(k => !s.has(k)).slice(0, n) }
export function measure(keys: number[], o: Opts) {
  const tree = buildTree(keys), lsm = buildLsm(keys, o), lw = lsm.flushed + lsm.compacted
  return { tree, lsm, treeWa: tree.written * PAGE / keys.length, lsmWa: lw * PAGE / keys.length, lw, miss: missCost(lsm, keys) }
}
export function reached(keys: number[], order: Order, o: Opts, m: ReturnType<typeof measure>) {
  if (order !== 'random') return []
  const n = new Set(keys).size // writing one key again and again is not a random load
  return [n >= 60 && m.lsm.compacted > 0 && m.lw * 3 <= m.tree.written && 'write', m.miss >= 8 && 'read', n >= 100 && m.lsmWa <= 1.5 && m.miss <= 1 && 'both'].filter(Boolean) as string[]
}

const MAX = 160, START = nextKeys([], 'random', 12)
function Box({ keys, show, on, fresh, label }: { keys: number[]; show: boolean; on?: boolean; fresh?: boolean; label?: string }) {
  return <span title={`${label ?? 'Page'}: ${keys.join(', ')}`} style={{ display: 'inline-grid', gridTemplateColumns: `repeat(${PAGE}, auto)`, gap: 1, padding: 2, borderRadius: 3, border: `2px solid ${on ? 'var(--blue)' : fresh ? 'var(--red)' : 'var(--mute)'}`, background: on ? 'var(--blue)' : 'var(--panel)' }}>
    {Array.from({ length: PAGE }, (_, i) => <span key={i} className="num" style={{ background: i < keys.length ? show ? '#cfe3d6' : on ? 'var(--panel)' : '#8fb8a4' : 'transparent', color: '#14211d', width: show ? 27 : 7, height: show ? 21 : 13, fontSize: 14, lineHeight: '21px', textAlign: 'center', overflow: 'hidden' }}>{show ? keys[i] : ''}</span>)}</span>
}
const wrap = { display: 'flex', flexWrap: 'wrap', gap: 5, alignItems: 'center' } as const
function Bars({ name, a, b, unit, fix = 0 }: { name: string; a: number; b: number; unit: string; fix?: number }) {
  const top = Math.max(a, b, 1e-9)
  return <div className="stack tight"><h3>{name}</h3>{([['B-tree', a, '#7fa6dc'], ['LSM tree', b, '#e0b34c']] as const).map(([n, v, c]) => <div key={n} style={{ display: 'grid', gridTemplateColumns: '66px minmax(0,1fr) 92px', gap: 8, alignItems: 'center' }}><span>{n}</span><div style={{ background: 'var(--well)', borderRadius: 4 }}><div style={{ width: `${Math.max(1, v / top * 100)}%`, background: c, borderRadius: 4, height: 28 }} /></div><b className="num">{v.toFixed(fix)} {unit}</b></div>)}</div>
}

function View({ win }: LabProps) {
  const [keys, setKeys] = useState(START), [order, setOrder] = useState<Order>('random'), [o, setO] = useState<Opts>({ mem: 4, fan: 2, bloom: 0 }), [text, setText] = useState('500'), [look, setLook] = useState<number | null>(null)
  const m = useMemo(() => measure(keys, o), [keys, o]), show = keys.length <= 40
  useEffect(() => { for (const g of reached(keys, order, o, m)) win(g) }, [keys, order, o, m]) // eslint-disable-line
  const add = (n: number) => { setLook(null); setKeys([...keys, ...nextKeys(keys, order, Math.min(n, MAX - keys.length))]) }
  const typed = Math.round(+text), ok = typed >= 1 && typed <= 999
  const path = look === null ? [] : treePath(m.tree, look), onPath = new Set(path.map(p => p.id)), got = look === null ? null : lsmLookup(m.lsm, look)
  const levels: Page[][][] = [[[m.tree.root]]]; while (levels.at(-1)![0][0].kids) levels.push(levels.at(-1)!.flat().map(p => p.kids!))
  const deep = Math.max(0, ...m.lsm.runs.map(r => r.level)), full = keys.length >= MAX
  const absent = () => { const have = new Set(keys), lo = Math.min(...keys), hi = Math.max(...keys), free = []; for (let k = lo; k <= hi; k++) if (!have.has(k)) free.push(k); return free[Math.floor(Math.random() * free.length)] }
  const verb = { range: 'outside its key range, skipped', bloom: 'Bloom filter says no, skipped', empty: 'read 1 page, not there', found: 'read 1 page, found it' }
  return <div className="stack" style={{ gap: 24 }}>
    <section className="panel stack">
      <div className="row between"><p><b className="num mid">{keys.length}</b> keys inserted into both</p><div className="row"><button className="main" disabled={full} onClick={() => add(1)}>Insert 1 key</button><button disabled={full} onClick={() => add(20)}>Insert 20 keys</button><button onClick={() => { setLook(null); setKeys(nextKeys([], order, 12)) }}>Start again</button></div></div>
      <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 230px), 1fr))' }}><label>Key order (starts again)<select value={order} onChange={e => { const v = e.target.value as Order; setOrder(v); setLook(null); setKeys(nextKeys([], v, 12)) }}><option value="random">Random keys</option><option value="ascending">Ascending keys</option></select></label>
        <label>LSM memtable holds<select value={o.mem} onChange={e => setO({ ...o, mem: +e.target.value })}>{[4, 8, 16].map(x => <option key={x} value={x}>{x} keys</option>)}</select></label>
        <label>LSM compaction<select value={o.fan} onChange={e => setO({ ...o, fan: +e.target.value })}><option value={0}>Off: never merge runs</option>{[2, 4, 8].map(x => <option key={x} value={x}>Merge {x} runs of a level</option>)}</select></label>
        <label>LSM Bloom filters<select value={o.bloom} onChange={e => setO({ ...o, bloom: +e.target.value })}><option value={0}>None</option>{[2, 5, 10].map(x => <option key={x} value={x}>{x} bits for each key</option>)}</select></label></div>
      <p className="mute">The settings replay the same keys, so you can compare them directly.</p>
      <div className="grid" style={{ gap: 24, gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 420px), 1fr))' }}><Bars name="Pages written so far" a={m.tree.written} b={m.lw} unit="pages" /><Bars name="Average pages read to learn that a key is missing" a={m.tree.height} b={m.miss} unit="pages" fix={1} /></div>
      <p>Write amplification: B-tree <b className="num">{m.treeWa.toFixed(1)}×</b>, LSM <b className="num">{m.lsmWa.toFixed(1)}×</b>. That is key slots written to disk for each key inserted.</p></section>
    <section className="panel stack tight"><div className="row" style={{ alignItems: 'end' }}><label>Key, 1 to 999<input type="number" min="1" max="999" value={text} onChange={e => setText(e.target.value)} style={{ width: 120 }} /></label><button disabled={!ok} onClick={() => setLook(typed)}>Look it up</button><button disabled={!ok || full} onClick={() => { setLook(null); setKeys([...keys, typed]) }}>Insert it</button><button onClick={() => { const k = absent(); setText(String(k)); setLook(k) }}>Look up a missing key</button></div>
      <div role="status">{got && look !== null ? <p>Key {look} is {got.found ? 'stored' : 'not stored'}. The B-tree read <b>{path.length}</b> {path.length === 1 ? 'page' : 'pages'}. The LSM tree read <b>{got.reads}</b>{got.inMem ? ', because the key is still in the memtable' : ` and checked ${got.probes.length} ${got.probes.length === 1 ? 'run' : 'runs'}`}.</p> : <p className="mute">Look up a key to see which pages each structure reads.</p>}</div></section>
    <p className="row" style={{ gap: 16 }}><span className="row" style={{ gap: 6 }}><Box keys={[1, 2, 3]} show={false} />One page, 3 of 4 slots used</span><span className="row" style={{ gap: 6 }}><Box keys={[1, 2, 3]} show={false} fresh />Written by the last insert</span><span className="row" style={{ gap: 6 }}><Box keys={[1, 2, 3]} show={false} on />Read by the lookup</span></p>
    <div className="grid" style={{ gap: 24, gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 420px), 1fr))' }}>
      <section className="panel stack"><h2>B-tree</h2><p className="mute">Every insert rewrites a leaf in place. A full page splits in two.</p>
        {levels.map((groups, d) => <div key={d} className="stack tight"><h4>{levels.length === 1 ? 'Root, also the only leaf' : d === 0 ? 'Root' : d === levels.length - 1 ? `Leaves: ${groups.flat().length} pages` : 'Inner pages'}</h4><div style={wrap}>{groups.map((g, i) => <span key={i} style={{ ...wrap, background: 'var(--well)', padding: 4, borderRadius: 4 }}>{g.map(p => <Box key={p.id} keys={p.keys} show={show} on={onPath.has(p.id)} fresh={m.tree.last.has(p.id)} />)}</span>)}</div></div>)}</section>
      <section className="panel stack"><h2>LSM tree</h2><p className="mute">Inserts collect in memory, then go to disk as one sorted run. Compaction merges runs.</p>
        <div className="stack tight"><h4>Memtable, in memory: {m.lsm.mem.length} of {o.mem} keys</h4><div style={{ ...wrap, minHeight: 30 }}>{Array.from({ length: o.mem / PAGE }, (_, i) => <Box key={i} label="Memtable" keys={m.lsm.mem.slice(i * PAGE, (i + 1) * PAGE)} show={show} on={!!got?.inMem} />)}</div></div>
        {Array.from({ length: deep + 1 }, (_, lv) => { const rs = m.lsm.runs.filter(r => r.level === lv); return <div key={lv} className="stack tight"><h4>Level {lv}, on disk: {rs.length} {rs.length === 1 ? 'run' : 'runs'}</h4><div style={{ ...wrap, alignItems: 'stretch' }}>{rs.map(r => { const p = got?.probes.find(x => x.run.id === r.id); return <span key={r.id} style={{ ...wrap, background: 'var(--well)', padding: 4, borderRadius: 4 }}>{Array.from({ length: Math.ceil(r.keys.length / PAGE) }, (_, i) => <Box key={i} keys={r.keys.slice(i * PAGE, (i + 1) * PAGE)} show={show} on={p?.page === i} fresh={m.lsm.last.has(r.id)} />)}{p && <small>{verb[p.why]}</small>}</span> })}</div></div> })}</section></div></div>
}

const lab: Lab = {
  id: 'btree-lsm', title: 'B-tree against LSM tree: pay on write or pay on read', track: 'databases', View,
  blurb: 'Put the same keys into both storage engines. Count the pages each one writes, and the pages each one reads.',
  goals: [
    { id: 'write', text: 'With 60 or more random keys and at least one merge done, make the LSM tree write at most a third of the pages the B-tree writes' },
    { id: 'read', text: 'With random keys, make the LSM tree read 8 or more pages on average to learn that a key is missing' },
    { id: 'both', text: 'With 100 or more random keys, keep LSM write amplification at 1.5× or less and a missing key at 1 page or less' },
  ],
  teach: 'A **B-tree** updates pages in place. One new key rewrites a whole page, and splits rewrite more. In return, a read follows one path from root to leaf.\n\nAn **LSM tree** batches keys in memory and writes sorted runs. Each compaction copies the keys again, so more merging means more writes but fewer runs to search. A **Bloom filter** cuts reads in a different way: it can say "not in this run" from memory, at no write cost. It helps point reads, not range scans.\n\n**Simplified here:** a page holds 4 keys, where real pages hold far more. Each B-tree change goes straight to disk, with no write-ahead log on either side. No B-tree page is cached, while the index and filters of each run are in memory. Compaction is tiered: a level fills with runs, then all of them merge into one run a level down.',
  ask: 'Your team moves a write-heavy service from Postgres to a RocksDB-based store. Point reads are fine, but short range scans become slow and disk use swings up and down. Why, and what do you change?',
  answer: 'A range scan must open **every overlapping run** and merge them. Normal Bloom filters answer only "is this exact key here", so they do not help. Fewer runs do. If the store uses tiered compaction, change to leveled, which keeps one sorted run in each level below level 0. You can also lower the level 0 trigger. The cost is higher write amplification.\n\nDisk use swings because old versions and tombstones stay until a merge drops them, and a merge needs space for input and output at the same time. Check that compaction keeps up. If it falls behind, level 0 grows, reads slow down and the engine starts to stall writes.',
}
export default lab

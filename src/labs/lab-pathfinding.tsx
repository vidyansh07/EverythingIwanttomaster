import { useEffect, useMemo, useState } from 'react'
import type { Lab, LabProps } from './index'

export const W = 16, H = 11, WALL = 0, MUD = 5
export type Algo = 'bfs' | 'dijkstra' | 'astar' | 'greedy'
export type Heur = 'manhattan' | 'euclid' | 'chebyshev'
export type Result = { order: number[]; pushed: number[][]; g: number[]; path: number[]; cost: number }
export const next = (i: number) => [i >= W ? i - W : -1, i % W < W - 1 ? i + 1 : -1, i < W * (H - 1) ? i + W : -1, i % W ? i - 1 : -1].filter(x => x >= 0)
export function guess(h: Heur, a: number, b: number) {
  const x = Math.abs(a % W - b % W), y = Math.abs(Math.floor(a / W) - Math.floor(b / W))
  return h === 'manhattan' ? x + y : h === 'euclid' ? Math.hypot(x, y) : Math.max(x, y)
}
/** grid[i] is the cost of stepping onto cell i, or WALL. All four searches share one loop and differ only in the priority.
 *  A settled cell is never reopened. Ties go to the larger g, then to the cell found first. */
export function search(grid: number[], start: number, goal: number, algo: Algo, h: Heur = 'manhattan', w = 1): Result {
  const g = Array<number>(W * H).fill(Infinity), from = Array<number>(W * H).fill(-1), done = new Set<number>(), order: number[] = [], pushed: number[][] = []
  let open = [start]; g[start] = 0
  const rank = (i: number) => algo === 'dijkstra' ? g[i] : algo === 'greedy' ? guess(h, i, goal) : g[i] + w * guess(h, i, goal)
  while (open.length) {
    const cur = algo === 'bfs' ? open[0] : open.reduce((a, b) => { const d = rank(b) - rank(a); return d < -1e-9 || Math.abs(d) < 1e-9 && g[b] > g[a] ? b : a })
    open = open.filter(x => x !== cur); done.add(cur); order.push(cur); const add: number[] = []; pushed.push(add)
    if (cur === goal) break
    for (const n of next(cur)) {
      if (grid[n] === WALL || done.has(n)) continue
      const isNew = g[n] === Infinity
      if (isNew || (algo === 'dijkstra' || algo === 'astar') && g[cur] + grid[n] < g[n]) { g[n] = g[cur] + grid[n]; from[n] = cur }
      if (isNew) { open.push(n); add.push(n) }
    }
  }
  const path: number[] = []; if (done.has(goal)) for (let i = goal; i >= 0; i = from[i]) path.unshift(i)
  return { order, pushed, g, path, cost: path.length ? g[goal] : Infinity }
}
/** True cheapest cost from every cell to the goal: Dijkstra run backwards. */
export function trueCosts(grid: number[], goal: number) {
  const d = Array<number>(W * H).fill(Infinity), todo = new Set([goal]); d[goal] = 0
  while (todo.size) { const c = [...todo].reduce((a, b) => d[b] < d[a] ? b : a); todo.delete(c); for (const n of next(c)) if (grid[n] !== WALL && d[c] + grid[c] < d[n]) { d[n] = d[c] + grid[c]; todo.add(n) } }
  return d
}
/** How many reachable cells the heuristic overestimates. Zero means it is admissible on this map. */
export const overestimates = (grid: number[], goal: number, h: Heur, w: number) => trueCosts(grid, goal).filter((d, i) => grid[i] !== WALL && d < Infinity && w * guess(h, i, goal) > d + 1e-9).length

/** Cells from a to b, so that a fast drag leaves no gaps. Each cell shares a side with the one before it. */
export function line(a: number, b: number) {
  const out = [a], x1 = b % W, y1 = Math.floor(b / W), n = Math.abs(x1 - a % W) + Math.abs(y1 - Math.floor(a / W))
  for (let c = a, k = 0; k < n; k++) { const dx = x1 - c % W, dy = y1 - Math.floor(c / W); c += Math.abs(dx) >= Math.abs(dy) ? Math.sign(dx) : Math.sign(dy) * W; out.push(c) }
  return out
}

export const trapMap = (): number[] => Array.from({ length: W * H }, (_, i) => { const x = i % W, y = Math.floor(i / W); return x === 9 && y >= 2 && y <= 8 || (y === 2 || y === 8) && x >= 6 && x <= 9 ? WALL : 1 })
const START = 5 * W + 3, GOAL = 5 * W + 12, NAMES: Record<Algo, string> = { bfs: 'BFS', dijkstra: 'Dijkstra', astar: 'A*', greedy: 'Greedy' }
const RULE: Record<Algo, string> = { bfs: 'Takes the cell found first. Ignores cost.', dijkstra: 'Takes the cell with the lowest cost so far, g.', astar: 'Takes the lowest g + h: cost so far plus the guess.', greedy: 'Takes the lowest guess h. Ignores cost so far.' }
type Tool = 'wall' | 'mud' | 'erase' | 'start' | 'goal'

function View({ win }: LabProps) {
  const [grid, setGrid] = useState(trapMap), [start, setStart] = useState(START), [goal, setGoal] = useState(GOAL), [tool, setTool] = useState<Tool>('wall'), [down, setDown] = useState(-1), [cur, setCur] = useState(-1)
  const [algo, setAlgo] = useState<Algo>('astar'), [h, setH] = useState<Heur>('manhattan'), [w, setW] = useState(1), [step, setStep] = useState(0), [run, setRun] = useState(false)
  const all = useMemo(() => (Object.keys(NAMES) as Algo[]).map(a => ({ a, r: search(grid, start, goal, a, h, w) })), [grid, start, goal, h, w])
  const res = all.find(x => x.a === algo)!.r, dij = all.find(x => x.a === 'dijkstra')!.r, bfs = all.find(x => x.a === 'bfs')!.r, over = useMemo(() => overestimates(grid, goal, h, w), [grid, goal, h, w])
  const at = Math.min(step, res.order.length), end = at === res.order.length, found = res.path.length > 0, painted = grid.filter(c => c !== 1).length
  useEffect(() => { if (!run) return; if (end) { setRun(false); setStep(Infinity); return } const t = setTimeout(() => setStep(at + 1), 45); return () => clearTimeout(t) }, [run, at, end])
  const lied = algo === 'astar' && over > 0 && found && res.cost > dij.cost, lean = algo === 'astar' && !over && found && painted >= 8 && res.order.length < dij.order.length / 3, blind = algo === 'bfs' && found && bfs.path.length < dij.path.length && bfs.cost > dij.cost
  useEffect(() => { if (!end) return; if (lied) win('overestimate'); if (lean) win('lean'); if (blind) win('fewer') }, [end, lied, lean, blind]) // eslint-disable-line
  const paint = (i: number) => {
    if (i < 0) return
    if (tool === 'start' || tool === 'goal') { if (i === start || i === goal) return; if (grid[i] !== 1) setGrid(g => g.map((c, k) => k === i ? 1 : c)); (tool === 'start' ? setStart : setGoal)(i); return }
    if (i === start || i === goal) return
    const v = tool === 'wall' ? WALL : tool === 'mud' ? MUD : 1; if (grid[i] !== v) setGrid(g => g.map((c, k) => k === i ? v : c))
  }
  const cell = (e: React.PointerEvent<SVGSVGElement>) => { const b = e.currentTarget.getBoundingClientRect(), x = Math.floor((e.clientX - b.left) / b.width * W), y = Math.floor((e.clientY - b.top) / b.height * H); return x < 0 || y < 0 || x >= W || y >= H ? -1 : y * W + x }
  const change = (f: () => void) => { f(); setRun(false) }
  const settled = new Set(res.order.slice(0, at)), frontier = new Set(res.pushed.slice(0, at).flat().filter(x => !settled.has(x))), last = at ? res.order[at - 1] : -1
  const xy = (i: number) => [i % W * 20, Math.floor(i / W) * 20], hv = last >= 0 ? w * guess(h, last, goal) : 0, n1 = (n: number) => +n.toFixed(1)
  return <div className="two"><section className="panel stack">
    <div className="row" role="group" aria-label="Paint with" style={{ gap: 6 }}>{([['wall', 'Wall'], ['mud', 'Mud, cost 5'], ['erase', 'Erase'], ['start', 'Move S'], ['goal', 'Move G']] as [Tool, string][]).map(([t, n]) => <button key={t} className="chip" aria-pressed={tool === t} onClick={() => setTool(t)}>{n}</button>)}</div>
    <svg viewBox={`-1 -1 ${W * 20 + 2} ${H * 20 + 2}`} tabIndex={0} role="application" aria-label={`Map, ${W} by ${H}. Drag to paint. Or move with the arrow keys and press Space to paint.${cur >= 0 ? ` Column ${cur % W + 1}, row ${Math.floor(cur / W) + 1}.` : ''}`} style={{ display: 'block', width: '100%', touchAction: 'none', cursor: 'crosshair', userSelect: 'none' }}
      onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); const c = cell(e); setDown(c); setCur(-1); paint(c) }} onPointerMove={e => { if (!e.buttons) return; const c = cell(e); if (c === down) return; if (c < 0 || down < 0 || tool === 'start' || tool === 'goal') paint(c); else line(down, c).forEach(paint); setDown(c) }} onPointerUp={() => setDown(-1)} onPointerCancel={() => setDown(-1)}
      onKeyDown={e => { const d = { ArrowUp: -W, ArrowDown: W, ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (d) { e.preventDefault(); const c = cur < 0 ? start : cur; if (next(c).includes(c + d)) setCur(c + d) } else if (e.key === ' ' && cur >= 0) { e.preventDefault(); paint(cur) } }}>
      {grid.map((c, i) => { const [x, y] = xy(i); return <g key={i}><rect x={x} y={y} width="20" height="20" fill={c === WALL ? 'var(--mute)' : c === MUD ? '#c39a66' : 'var(--code)'} stroke="var(--line)" strokeWidth=".7" />
        {c === MUD && <path d={`M${x + 3} ${y + 5}q3.5 -3 7 0t7 0M${x + 3} ${y + 16}q3.5 -3 7 0t7 0`} stroke="#6d4a1f" fill="none" />}
        {settled.has(i) && <rect x={x + 3} y={y + 3} width="14" height="14" rx="2" fill="#6fa3dc" />}{frontier.has(i) && <circle cx={x + 10} cy={y + 10} r="5.5" fill="var(--code)" stroke="var(--warn)" strokeWidth="2.5" />}</g> })}
      {end && found && <polyline points={res.path.map(i => xy(i).map(v => v + 10).join()).join(' ')} fill="none" stroke="var(--red)" strokeWidth="4.5" strokeLinejoin="round" strokeLinecap="round" />}
      {[[start, 'S'], [goal, 'G']].map(([i, t]) => { const [x, y] = xy(+i); return <g key={t}><rect x={x} y={y} width="20" height="20" rx="3" fill="#24453d" stroke="#f3f4ea" /><text x={x + 10} y={y + 15} textAnchor="middle" fill="#fff" fontSize="14" fontWeight="600">{t}</text></g> })}
      {!end && last >= 0 && <rect x={xy(last)[0]} y={xy(last)[1]} width="20" height="20" fill="none" stroke="var(--red)" strokeWidth="2.5" />}{cur >= 0 && <rect x={xy(cur)[0]} y={xy(cur)[1]} width="20" height="20" fill="none" stroke="var(--blue)" strokeWidth="2.5" />}</svg>
    <div className="row mute" style={{ gap: '4px 16px', fontSize: 15 }}><span className="row" style={{ gap: 6 }}><i style={{ width: 14, height: 14, borderRadius: 2, background: '#6fa3dc' }} />settled</span><span className="row" style={{ gap: 6 }}><i style={{ width: 14, height: 14, borderRadius: 7, border: '3px solid var(--warn)' }} />frontier, waiting</span><span className="row" style={{ gap: 6 }}><i style={{ width: 18, height: 4, background: 'var(--red)' }} />path returned</span></div>
    <div className="row"><button className="main" onClick={() => { if (run) setRun(false); else { if (end) setStep(0); setRun(true) } }}>{run ? 'Pause' : 'Run search'}</button><button disabled={end} onClick={() => { setRun(false); setStep(at + 1) }}>Step one cell</button><button disabled={end} onClick={() => { setRun(false); setStep(Infinity) }}>Skip to the end</button><button disabled={!at} onClick={() => { setRun(false); setStep(0) }}>Start again</button></div>
    <div className="row"><button onClick={() => { setGrid(Array(W * H).fill(1)) }}>Clear the map</button><button onClick={() => { setGrid(trapMap()); setStart(START); setGoal(GOAL) }}>Put the trap back</button></div></section>
    <section className="panel stack"><div className="stack tight"><div className="row" role="group" aria-label="Algorithm" style={{ gap: 6 }}>{(Object.keys(NAMES) as Algo[]).map(a => <button key={a} className="chip" aria-pressed={algo === a} onClick={() => change(() => setAlgo(a))}>{NAMES[a]}</button>)}</div><p className="mute">{RULE[algo]}</p></div>
      {(algo === 'astar' || algo === 'greedy') && <><label>Guess the distance left with<select value={h} onChange={e => change(() => setH(e.target.value as Heur))}><option value="manhattan">Manhattan: across + down</option><option value="euclid">Euclidean: straight line</option><option value="chebyshev">Chebyshev: the longer side</option></select></label>
        {algo === 'astar' && <><label>Multiply the guess by {w}<input style={{ accentColor: 'var(--act)' }} type="range" min="0.5" max="5" step="0.5" value={w} onChange={e => change(() => setW(+e.target.value))} /></label><p className={over ? 'bad' : 'good'}>{over ? `The guess is too high at ${over} ${over === 1 ? 'cell' : 'cells'}. It is not admissible, so A* may return a worse path.` : 'The guess is never too high on this map. It is admissible, so any path A* returns is a cheapest one.'}</p></>}</>}
      <div className="well stack tight" role="status">{!at ? <p>Nothing explored yet. Run the search, or step through it.</p> : !end ? <><p>Settled cell {at}. Frontier: {frontier.size} cells.</p><p className="num" style={{ fontSize: 20 }}>{algo === 'bfs' ? `found ${at === 1 ? 'first' : 'in order'}` : algo === 'dijkstra' ? `g = ${res.g[last]}` : algo === 'greedy' ? `h = ${n1(guess(h, last, goal))}` : `g ${res.g[last]} + h ${n1(hv)} = ${n1(res.g[last] + hv)}`}</p></> : found ? <p>Reached G after settling <b>{res.order.length}</b> cells. The path costs <b className={res.cost > dij.cost ? 'bad' : 'good'}>{res.cost}</b>{res.cost > dij.cost ? `, but ${dij.cost} is possible.` : ', the best possible.'}{algo === 'astar' && over > 0 && res.cost === dij.cost && ' The guess was too high, but this map did not punish it. What could you paint on the direct line to G?'}</p> : <p className="bad">There is no path. The search settled every cell it could reach.</p>}</div>
      <h3>All four on this map</h3><table style={{ borderCollapse: 'collapse', width: '100%' }}><thead><tr className="mute" style={{ textAlign: 'end', fontSize: 15 }}><th style={{ textAlign: 'start', fontWeight: 500 }}>Search</th>{['Settled', 'Steps', 'Cost'].map(t => <th key={t} style={{ fontWeight: 500 }}>{t}</th>)}</tr></thead>
        <tbody>{all.map(({ a, r }) => <tr key={a} style={{ borderTop: '1px solid var(--line)', textAlign: 'end', fontWeight: a === algo ? 700 : 400 }}><td style={{ textAlign: 'start', padding: '8px 0' }}>{NAMES[a]}</td><td>{r.order.length}</td><td>{r.path.length ? r.path.length - 1 : 'none'}</td><td className={r.cost > dij.cost ? 'bad' : ''}>{r.path.length ? r.cost : 'none'}</td></tr>)}</tbody></table>
      <p className="mute">A step onto plain ground costs 1, and onto mud costs 5.</p></section></div>
}

const lab: Lab = {
  id: 'pathfinding', title: 'Fool A* with a bad guess', track: 'algorithms', View,
  blurb: 'Paint walls and mud on a map. Step through BFS, Dijkstra, A* and greedy search, and see what each one explores and what its path costs.',
  goals: [
    { id: 'overestimate', text: 'Make A* return a path that costs more than the best one, by using a guess that is too high' },
    { id: 'lean', text: 'With at least 8 wall or mud cells and an admissible guess, make A* settle under a third of the cells Dijkstra settles' },
    { id: 'fewer', text: 'Paint a map where BFS takes fewer steps than Dijkstra but pays more, then run BFS on it' },
  ],
  teach: 'All four searches keep a **frontier** of cells to visit. They differ only in which one they take next.\n\nBFS counts steps, so it is optimal only when every step costs the same. Dijkstra orders by cost so far, `g`. A* adds a guess of the cost left, `h`. Greedy uses only `h`, so it is quick and easily fooled.\n\nA guess is **admissible** if it never exceeds the true cost. Then A* returns a cheapest path. A higher guess usually explores less, but may settle the goal too early. A lower guess is safe and slow: with `h = 0`, A* is Dijkstra.\n\nThe model moves in four directions and never reopens a settled cell. That is safe at multipliers up to 1 because these guesses are also **consistent**: they never drop by more than the cost of a step. Ties go to the cell furthest from the start.',
  ask: 'A delivery company adds roads with a negative cost, because drivers earn a bonus there. Your router uses A* with straight-line distance. What breaks?',
  answer: 'Two things. Straight-line distance may now exceed the true remaining cost, so the guess is no longer admissible. And Dijkstra and A* assume that a settled node is final, which fails when a later edge can lower the cost.\n\nUse Bellman-Ford, which allows negative edges and detects negative cycles. If such a cycle lies on the way, there is no cheapest path at all, because the driver could loop forever. If you must route many times, Johnson\'s algorithm reweights the edges once so that none is negative. Better still, question the model: a bonus that pays once is not an edge cost.',
}
export default lab

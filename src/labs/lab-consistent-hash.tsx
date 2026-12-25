import { useState } from 'react'
import type { Lab, LabProps } from './index'

const N = 2000, COLORS = ['#cfe3d6', '#f3cf7a', '#f2a48f', '#c9d8ee', '#dccdea', '#8fb8a4', '#e8e6c9', '#d98b6a']
/** FNV-1a with a final mix, mapped to 0..1. */
export function hash(s: string) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) } h ^= h >>> 16; h = Math.imul(h, 0x45d9f3b); h ^= h >>> 16; return (h >>> 0) / 2 ** 32 }
type Mode = 'mod' | 'ring'
export function owner(key: string, servers: string[], mode: Mode, v: number) {
  if (mode === 'mod') return servers[Math.floor(hash(key) * 2 ** 32) % servers.length]
  const h = hash(key); let best = '', bd = 2
  for (const s of servers) for (let i = 0; i < v; i++) { const d = (hash(`${s}#${i}`) - h + 1) % 1; if (d < bd) { bd = d; best = s } }
  return best
}
const keys = Array.from({ length: N }, (_, i) => `user:${i}`)
const assign = (sv: string[], m: Mode, v: number) => keys.map(k => owner(k, sv, m, v))

function View({ win }: LabProps) {
  const [servers, setS] = useState(['A', 'B', 'C', 'D']), [mode, setM] = useState<Mode>('mod'), [v, setV] = useState(1), [moved, setMoved] = useState<{ n: number; what: string } | null>(null)
  const own = assign(servers, mode, v), load = servers.map(s => own.filter(o => o === s).length), worst = Math.max(...load) / (N / servers.length)
  const judge = (w: number) => { if (mode === 'ring' && w <= 1.2) win('even') }
  const change = (next: string[], what: string) => {
    const after = assign(next, mode, v), n = after.filter((o, i) => o !== own[i]).length; setMoved({ n, what }); setS(next)
    if (mode === 'mod' && n / N > 0.6) win('disaster'); if (mode === 'ring' && n / N < 0.3) win('calm')
    judge(Math.max(...next.map(s => after.filter(o => o === s).length)) / (N / next.length))
  }
  const pick = (m: Mode, vn: number) => { setM(m); setV(vn); setMoved(null); if (m === 'ring') { const o = assign(servers, m, vn), w = Math.max(...servers.map(s => o.filter(x => x === s).length)) / (N / servers.length); if (w <= 1.2) win('even') } }
  const R = 130, pt = (f: number, r: number) => [160 + r * Math.sin(f * 2 * Math.PI), 160 - r * Math.cos(f * 2 * Math.PI)]
  const ring = servers.flatMap((s, si) => Array.from({ length: v }, (_, i) => ({ at: hash(`${s}#${i}`), si }))).sort((a, b) => a.at - b.at), color = (s: string) => COLORS[(s.charCodeAt(0) - 65) % 8]
  return <div className="two"><section className="panel stack">
    <div className="tabs" role="group" aria-label="Placement"><button aria-pressed={mode === 'mod'} onClick={() => pick('mod', v)}>hash % servers</button><button aria-pressed={mode === 'ring'} onClick={() => pick('ring', v)}>Consistent hashing</button></div>
    {mode === 'ring' ? <svg viewBox="0 0 320 320" style={{ maxHeight: 340 }} role="img" aria-label={`Hash ring with ${ring.length} points`}>
      {ring.map((p, i) => { const from = ring[(i - 1 + ring.length) % ring.length].at, span = (p.at - from + 1) % 1 || 1, a = pt(from, R), b = pt(p.at, R); return span > 0.999 ? <circle key={i} cx="160" cy="160" r={R} fill="none" stroke={color(servers[p.si])} strokeWidth="34" /> : <path key={i} d={`M${a}A${R} ${R} 0 ${span > .5 ? 1 : 0} 1 ${b}`} fill="none" stroke={color(servers[p.si])} strokeWidth="34" /> })}
      {v <= 8 && ring.map((p, i) => { const [x, y] = pt(p.at, R); return <g key={i}><circle cx={x} cy={y} r="13" fill="#24453d" /><text x={x} y={y + 5} textAnchor="middle" fill="#fff" fontSize="14">{servers[p.si]}</text></g> })}
      <text x="160" y="156" textAnchor="middle" fill="currentColor" fontSize="26" fontWeight="600">{ring.length}</text><text x="160" y="178" textAnchor="middle" fill="currentColor" fontSize="15">points on the ring</text></svg>
      : <p className="well">Each key goes to server number <code>hash(key) % {servers.length}</code>. Change the number of servers, and the divisor changes for every key.</p>}
    {mode === 'ring' && <label>Virtual nodes for each server: {v}<input type="range" min="0" max="7" value={Math.log2(v)} onChange={e => pick('ring', 2 ** +e.target.value)} /></label>}
    <div className="row"><button className="main" disabled={servers.length > 7} onClick={() => { const id = 'ABCDEFGH'.split('').find(x => !servers.includes(x))!; change([...servers, id], `Added ${id}`) }}>Add a server</button><button disabled={servers.length < 2} onClick={() => change(servers.slice(0, -1), `Lost ${servers.at(-1)}`)}>Kill {servers.at(-1)}</button></div></section>
    <section className="panel stack"><div role="status">{moved ? <><p className={`num big ${moved.n / N > 0.6 ? 'bad' : ''}`}>{Math.round(moved.n / N * 100)}%</p><p>{moved.what}. That share of the keys now lives on a different server, so each one is a cache miss.</p></> : <p>Add or kill a server and watch how many keys have to move.</p>}</div>
      <h3>Keys on each server</h3>{servers.map((s, i) => <div key={s} className="stack tight"><div className="row between"><span>Server {s}</span><b className="num">{load[i]}</b></div><div className="meter"><i style={{ width: `${load[i] / Math.max(...load) * 100}%`, background: color(s) }} /></div></div>)}<p className="mute">The busiest server holds {worst.toFixed(2)}× its fair share.</p></section></div>
}

const lab: Lab = {
  id: 'consistent-hash', title: 'Lose a cache server without losing the cache', track: 'distributed', View,
  blurb: '2,000 keys live on four cache servers. Add or kill one, and see how many keys have to move under two placement rules.',
  goals: [
    { id: 'disaster', text: 'Use hash % servers, and cause more than 60% of keys to move with one change' },
    { id: 'calm', text: 'Switch to consistent hashing, and change the servers while moving less than 30% of keys' },
    { id: 'even', text: 'On the ring, get the busiest server within 1.2× of its fair share' },
  ],
  teach: 'With `hash % N`, changing N changes the answer for almost every key: going from 4 to 5 servers moves about 80 percent of them. On a ring, only keys next to the new server move, about 1 in N.\n\nOne point for each server makes uneven slices. **Virtual nodes** give each server many small slices, which evens out the load. When a server dies, its keys also spread over all the survivors instead of falling on one neighbour.',
  ask: 'You use a ring with 100 virtual nodes for each server, and one key gets 40 percent of all traffic. Does the ring help?',
  answer: 'No. Consistent hashing balances **keys**, not **requests**. A single hot key still lives on one server. Copy that key to several servers, cache it inside the application for a second, or use bounded loads, where a server above its limit passes the key to the next one on the ring.',
}
export default lab

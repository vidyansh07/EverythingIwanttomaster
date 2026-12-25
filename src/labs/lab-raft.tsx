import { useEffect, useState } from 'react'
import type { Lab, LabProps } from './index'

export const N = 5, QUORUM = 3, LATENCY = 3, HEARTBEAT = 6, WAIT_MIN = 18, WAIT_MAX = 36
export type Entry = { term: number; id: number }
export type Server = { id: number; up: boolean; side: 0 | 1; role: 'follower' | 'candidate' | 'leader'; term: number; voted: number | null; log: Entry[]; commit: number; timer: number; votes: number[]; next: number[]; match: number[] }
type Body = { kind: 'vote?'; lastIndex: number; lastTerm: number } | { kind: 'vote'; yes: boolean } | { kind: 'append'; prevIndex: number; prevTerm: number; entries: Entry[]; commit: number } | { kind: 'ack'; ok: boolean; match: number }
export type Msg = { from: number; to: number; term: number; at: number } & Body
export type Cluster = { tick: number; seed: number; nodes: Server[]; msgs: Msg[]; events: { tick: number; text: string }[]; eventCount: number; nextId: number; killed: number | null; stranded: number[]; flags: { elected: boolean; minority: boolean; overwritten: boolean } }

const rand = (s: Cluster) => { s.seed = (Math.imul(s.seed, 1664525) + 1013904223) >>> 0; return s.seed / 2 ** 32 }
const wait = (s: Cluster) => WAIT_MIN + Math.floor(rand(s) * (WAIT_MAX - WAIT_MIN + 1))
const say = (s: Cluster, text: string) => { s.events = [{ tick: s.tick, text }, ...s.events].slice(0, 7); s.eventCount++ }
const nameOf = (i: number) => `S${i + 1}`
export const isCut = (s: Cluster) => s.nodes.some(n => n.side !== s.nodes[0].side)
export const sideSize = (s: Cluster, i: number) => s.nodes.filter(n => n.side === s.nodes[i].side).length

export function create(seed = 7): Cluster {
  const s: Cluster = { tick: 0, seed, nodes: [], msgs: [], events: [], eventCount: 0, nextId: 1, killed: null, stranded: [], flags: { elected: false, minority: false, overwritten: false } }
  s.nodes = Array.from({ length: N }, (_, id) => ({ id, up: true, side: 0, role: 'follower', term: 0, voted: null, log: [], commit: 0, timer: wait(s), votes: [], next: [], match: [] }))
  return s
}
const send = (s: Cluster, n: Server, to: number, body: Body) => { if (s.nodes[to].side === n.side) s.msgs.push({ from: n.id, to, term: n.term, at: s.tick + LATENCY, ...body }) }
const lastTerm = (n: Server) => n.log.at(-1)?.term ?? 0
function replicate(s: Cluster, n: Server) {
  n.timer = HEARTBEAT
  for (const p of s.nodes) if (p.id !== n.id) { const prev = n.next[p.id] - 1; send(s, n, p.id, { kind: 'append', prevIndex: prev, prevTerm: n.log[prev - 1]?.term ?? 0, entries: n.log.slice(prev), commit: n.commit }) }
}
function adopt(s: Cluster, n: Server, term: number) {
  if (term <= n.term) return
  if (n.role === 'leader') say(s, `${nameOf(n.id)} sees term ${term} and steps down`)
  if (n.role !== 'follower') n.timer = wait(s)
  n.term = term; n.role = 'follower'; n.voted = null
}
function campaign(s: Cluster, n: Server) {
  n.term++; n.role = 'candidate'; n.voted = n.id; n.votes = [n.id]; n.timer = wait(s)
  say(s, `${nameOf(n.id)} heard no leader and asks for votes in term ${n.term}`)
  for (const p of s.nodes) if (p.id !== n.id) send(s, n, p.id, { kind: 'vote?', lastIndex: n.log.length, lastTerm: lastTerm(n) })
}
function lead(s: Cluster, n: Server) {
  n.role = 'leader'; n.next = s.nodes.map(() => n.log.length + 1); n.match = s.nodes.map(() => 0)
  say(s, `${nameOf(n.id)} wins ${n.votes.length} votes and leads term ${n.term}`)
  if (s.killed !== null && s.killed !== n.id) s.flags.elected = true
  replicate(s, n)
}
function receive(s: Cluster, m: Msg) {
  const n = s.nodes[m.to]
  adopt(s, n, m.term)
  if (m.kind === 'vote?') {
    const fresh = m.lastTerm > lastTerm(n) || (m.lastTerm === lastTerm(n) && m.lastIndex >= n.log.length)
    const yes = m.term === n.term && (n.voted === null || n.voted === m.from) && fresh
    if (yes) { n.voted = m.from; n.timer = wait(s) }
    send(s, n, m.from, { kind: 'vote', yes })
  } else if (m.kind === 'vote') {
    if (n.role !== 'candidate' || m.term !== n.term || !m.yes || n.votes.includes(m.from)) return
    n.votes.push(m.from); if (n.votes.length >= QUORUM) lead(s, n)
  } else if (m.kind === 'append') {
    if (m.term < n.term) return send(s, n, m.from, { kind: 'ack', ok: false, match: 0 })
    n.role = 'follower'; n.timer = wait(s)
    if (m.prevIndex > n.log.length || (m.prevIndex > 0 && n.log[m.prevIndex - 1].term !== m.prevTerm)) return send(s, n, m.from, { kind: 'ack', ok: false, match: 0 })
    m.entries.forEach((e, k) => {
      const i = m.prevIndex + k
      if (n.log[i] && n.log[i].term !== e.term) {
        const gone = n.log.splice(i)
        say(s, `${nameOf(n.id)} drops ${gone.map(g => `w${g.id}`).join(', ')} and takes the leader's log`)
        if (!isCut(s) && gone.some(g => s.stranded.includes(g.id))) s.flags.overwritten = true
      }
      if (!n.log[i]) n.log.push({ ...e })
    })
    const match = m.prevIndex + m.entries.length
    n.commit = Math.max(n.commit, Math.min(m.commit, match))
    send(s, n, m.from, { kind: 'ack', ok: true, match })
  } else {
    if (n.role !== 'leader' || m.term !== n.term) return
    if (!m.ok) { n.next[m.from] = Math.max(1, n.next[m.from] - 1); return }
    n.match[m.from] = Math.max(n.match[m.from], m.match); n.next[m.from] = n.match[m.from] + 1
    // A leader counts copies only for entries of its own term. Older entries commit along with them.
    for (let i = n.log.length; i > n.commit && n.log[i - 1].term === n.term; i--) if (1 + n.match.filter((x, j) => j !== n.id && x >= i).length >= QUORUM) {
      const ids = n.log.slice(n.commit, i).map(e => `w${e.id}`); n.commit = i; say(s, `${nameOf(n.id)} commits ${ids.join(', ')}: ${QUORUM} or more copies exist`)
      if (isCut(s) && s.stranded.some(x => n.log.slice(0, i).some(e => e.id > x) && !s.nodes.some(p => p.log.slice(0, p.commit).some(e => e.id === x)) && s.nodes.some(p => p.log.some(e => e.id === x)))) s.flags.minority = true
      break
    }
  }
}
/** One tick: deliver what has arrived, then run the timers. */
export function step(prev: Cluster): Cluster {
  const s = structuredClone(prev); s.tick++
  const due = s.msgs.filter(m => m.at <= s.tick); s.msgs = s.msgs.filter(m => m.at > s.tick)
  for (const m of due) if (s.nodes[m.to].up && s.nodes[m.from].side === s.nodes[m.to].side) receive(s, m)
  for (const n of s.nodes) if (n.up && --n.timer <= 0) { if (n.role === 'leader') replicate(s, n); else campaign(s, n) }
  return s
}
export function nextEvent(prev: Cluster, max = 90): Cluster { let s = prev; for (let i = 0; i < max; i++) { s = step(s); if (s.eventCount !== prev.eventCount) break } return s }
export function toggleUp(prev: Cluster, id: number): Cluster {
  const s = structuredClone(prev), n = s.nodes[id]
  if (n.up) { if (n.role === 'leader') s.killed = id; n.up = false; say(s, `You killed ${nameOf(id)}${n.role === 'leader' ? ', the leader' : ''}`) }
  // Term, vote and log are on disk. Role and commit index are only in memory.
  else { Object.assign(n, { up: true, role: 'follower', commit: 0, votes: [], timer: wait(s) }); say(s, `${nameOf(id)} restarts with its term and log from disk`) }
  return s
}
export function move(prev: Cluster, id: number): Cluster {
  const s = structuredClone(prev), n = s.nodes[id]; n.side = n.side ? 0 : 1; s.msgs = s.msgs.filter(m => s.nodes[m.from].side === s.nodes[m.to].side); say(s, `${nameOf(id)} moved to side ${n.side ? 'B' : 'A'}`); return s
}
export function heal(prev: Cluster): Cluster { const s = structuredClone(prev); s.nodes.forEach(n => { n.side = 0 }); say(s, 'Network healed'); return s }
export function write(prev: Cluster, id: number): Cluster {
  const s = structuredClone(prev), n = s.nodes[id]; if (!n.up || n.role !== 'leader') return prev
  const e = { term: n.term, id: s.nextId++ }; n.log.push(e); if (sideSize(s, id) < QUORUM) s.stranded.push(e.id)
  say(s, `${nameOf(id)} accepts write w${e.id} in term ${n.term}, not committed yet`); replicate(s, n); return s
}

const FILL = { leader: '#f3cf7a', candidate: '#dccdea', follower: '#cfe3d6' }, DARK = '#14211d', small = { padding: '4px 12px', minHeight: 40 }
function View({ win }: LabProps) {
  const [s, set] = useState(() => create()), [running, setRun] = useState(false)
  useEffect(() => { if (!running) return; const t = setInterval(() => set(step), 160); return () => clearInterval(t) }, [running])
  const { elected, minority, overwritten } = s.flags
  useEffect(() => { if (elected) win('elect'); if (minority) win('minority'); if (overwritten) win('overwrite') }, [elected, minority, overwritten]) // eslint-disable-line
  const cut = isCut(s), pos = s.nodes.map(n => {
    if (!cut) { const a = n.id / N * 2 * Math.PI; return [170 + 118 * Math.sin(a), 158 - 112 * Math.cos(a)] }
    const mates = s.nodes.filter(x => x.side === n.side), k = mates.indexOf(n); return [(n.side ? 262 : 78) + (mates.length < 2 ? 0 : k % 2 ? 34 : -34), 26 + 290 * (k + .5) / mates.length]
  })
  const leaders = s.nodes.filter(n => n.up && n.role === 'leader')
  return <div className="two"><section className="panel stack">
    <div className="row between"><b>{leaders.length ? leaders.map(l => `${nameOf(l.id)} leads term ${l.term}`).join(', ') : 'No leader'}</b><span className="mute num">tick {s.tick}</span></div>
    <svg viewBox="0 0 340 320" style={{ maxHeight: 430, width: '100%' }} role="img" aria-label={`Five servers. ${s.nodes.map(n => `${nameOf(n.id)} ${n.up ? n.role : 'down'} term ${n.term}`).join(', ')}`}>
      {s.nodes.map(a => s.nodes.slice(a.id + 1).map(b => a.side === b.side && a.up && b.up && <line key={`${a.id}${b.id}`} x1={pos[a.id][0]} y1={pos[a.id][1]} x2={pos[b.id][0]} y2={pos[b.id][1]} stroke="var(--line)" strokeWidth="1.5" />))}
      {cut && <><line x1="170" x2="170" y1="8" y2="312" stroke="var(--red)" strokeWidth="3" strokeDasharray="9 7" /><text x="14" y="18" fontSize="14" fontWeight="600" fill="var(--ink)">Side A</text><text x="326" y="18" textAnchor="end" fontSize="14" fontWeight="600" fill="var(--ink)">Side B</text></>}
      {s.nodes.map(n => { const [x, y] = pos[n.id], share = n.up && n.role !== 'leader' ? Math.max(0, n.timer / WAIT_MAX) : 0; return <g key={n.id}>
        <circle cx={x} cy={y} r="34" fill={n.up ? FILL[n.role] : '#a9b3ac'} stroke="var(--panel)" strokeWidth="3" /><circle cx={x} cy={y} r="37" fill="none" stroke="var(--act)" strokeWidth="4" strokeDasharray={`${share * 232.5} 999`} transform={`rotate(-90 ${x} ${y})`} />
        <text x={x} y={y - 9} textAnchor="middle" fill={DARK} fontSize="17" fontWeight="600">{nameOf(n.id)}</text><text x={x} y={y + 6} textAnchor="middle" fill={DARK} fontSize="13">{n.up ? n.role : 'down'}</text><text x={x} y={y + 21} textAnchor="middle" fill={DARK} fontSize="13">term {n.term}</text></g> })}
      {s.msgs.map((m, i) => { const f = .3 + .4 * (1 - (m.at - s.tick) / LATENCY) + .07, a = pos[m.from], b = pos[m.to], vote = m.kind.startsWith('vote'); return <circle key={i} cx={a[0] + (b[0] - a[0]) * f} cy={a[1] + (b[1] - a[1]) * f} r="5.5" fill={vote ? 'var(--red)' : 'var(--blue)'} stroke="var(--panel)" strokeWidth="1.5" /> })}
    </svg>
    <p className="mute">Dots: <span className="bad">red</span> for votes, <span style={{ color: 'var(--blue)' }}>blue</span> for log copies and heartbeats. The ring round a server is the time left until it calls an election.</p>
    <div className="row"><button className="main" onClick={() => setRun(!running)}>{running ? 'Pause' : 'Run'}</button><button onClick={() => { setRun(false); set(step(s)) }}>Step 1 tick</button><button onClick={() => { setRun(false); set(nextEvent(s)) }}>Skip to next event</button><button disabled={!cut} onClick={() => set(heal)}>Heal the network</button><button className="plain" onClick={() => { setRun(false); set(create(s.seed || 7)) }}>Start again</button></div>
    <div className="well stack tight" style={{ minHeight: 120 }}><h4>What happened, newest first</h4>{s.events.length ? s.events.map((e, i) => <p key={s.eventCount - i} className={i ? 'mute' : ''}><span className="num">{e.tick}</span>&ensp;{e.text}</p>) : <p className="mute">Nothing yet. Press Run and wait for the first election.</p>}</div></section>
    <section className="panel stack"><div className="stack tight"><h3>Logs</h3><p className="mute">Green with a tick: this server knows the write is committed. Dashed: not known to be committed yet. The small number is the term. To cut the network, move servers to side B.</p></div>
      {s.nodes.map(n => <div key={n.id} className="stack tight" style={{ borderTop: '1px solid var(--line)', paddingTop: 10 }}>
        <div className="row between"><b>{nameOf(n.id)}{cut && ` on side ${n.side ? 'B' : 'A'}`}{n.role === 'leader' && n.up && ', leader'}{!n.up && ', down'}</b><span className="mute">term {n.term}, commit index {n.commit}</span></div>
        <div className="row" style={{ gap: 5, minHeight: 32 }}>{n.log.length ? n.log.map((e, i) => { const ok = i < n.commit; return <span key={i} style={{ padding: '2px 7px', borderRadius: 4, fontSize: 14, fontWeight: 600, border: `2px ${ok ? 'solid' : 'dashed'} ${ok ? '#5f9c7c' : 'var(--mute)'}`, background: ok ? '#cfe3d6' : 'transparent', color: ok ? DARK : 'var(--ink)' }}>{ok && '✓ '}w{e.id}<sub> {e.term}</sub></span> }) : <span className="mute">empty log</span>}</div>
        <div className="row" style={{ gap: 6 }}>{n.up && n.role === 'leader' && <button className="main" style={small} onClick={() => set(write(s, n.id))}>Send write to {nameOf(n.id)}</button>}<button style={small} onClick={() => set(toggleUp(s, n.id))}>{n.up ? 'Kill' : 'Revive'} {nameOf(n.id)}</button><button style={small} onClick={() => set(move(s, n.id))}>To side {n.side ? 'A' : 'B'}</button></div></div>)}</section></div>
}

const lab: Lab = {
  id: 'raft', title: 'Split a Raft cluster and lose a write on purpose', track: 'distributed', View,
  blurb: 'Five servers keep one shared log. Kill them, cut the network between them, and see which writes survive.',
  goals: [
    { id: 'elect', text: 'Kill the leader, and get a different server elected' },
    { id: 'minority', text: 'Cut the network so that a leader on the smaller side accepts a write that stays uncommitted, while the larger side commits a newer write' },
    { id: 'overwrite', text: 'Heal the network, and watch that uncommitted write get overwritten' },
  ],
  teach: 'Raft elects one leader for each **term**. A leader needs votes from 3 of 5 servers, and each server votes once in a term, so a term never has two leaders. A server also refuses to vote for a candidate whose log is behind its own.\n\nA write is safe only when it is **committed**: a majority holds it. A leader cut off with one follower can still accept writes, but it can never commit them. After the network heals, the higher term wins, and the new leader\'s log replaces the stray entries. A correct server therefore tells the client "done" only after the commit.\n\nThis model runs elections, log matching, and the commit rule for the current term. A leader waits for its next heartbeat to retry after a log mismatch. The model leaves out snapshots, membership changes, pre-vote, read leases, and the empty entry that many real leaders write when they take over.',
  ask: 'A new leader sees that an entry from an **older** term is now stored on three of five servers. Can it mark that entry as committed?',
  answer: 'No, not by counting copies. A server that lacks the entry could still have a later term in its last log entry, win an election with the other servers\' votes, and overwrite it. The Raft paper shows this in Figure 8.\n\nA leader commits by counting only for entries from its **own** term. Once one of those is on a majority, every earlier entry is committed with it. This is why many implementations append an empty entry as soon as a leader is elected: it commits the older entries without waiting for a client write.',
}
export default lab

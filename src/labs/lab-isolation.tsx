import { useEffect, useState } from 'react'
import type { Lab, LabProps } from './index'

export type Level = 'rc' | 'si' | 'ser'
export type Scene = 'account' | 'doctors'
/** ts is the commit time. null means that the writer has not committed. */
export type Version = { value: number; by: string; ts: number | null }
export type Tx = { pc: number; status: 'ready' | 'active' | 'waiting' | 'committed' | 'aborted'; snap: number | null; commitTs: number | null; seen: number | null; reads: string[]; doomed: boolean; tries: number }
export type Store = { level: Level; scene: Scene; lock: boolean; clock: number; rows: Record<string, Version[]>; locks: Record<string, number | null>; tx: [Tx, Tx]; edges: [boolean, boolean]; hist: { t: number; sql: string; out: string; tone: '' | 'good' | 'bad' }[]; ssi: boolean }

const freshTx = (tries = 1): Tx => ({ pc: 0, status: 'ready', snap: null, commitTs: null, seen: null, reads: [], doomed: false, tries })
export function create(scene: Scene, level: Level, lock = false): Store {
  const keys = scene === 'account' ? { balance: 100 } : { alice: 1, bob: 1 }
  return { level, scene, lock, clock: 1, rows: Object.fromEntries(Object.entries(keys).map(([k, value]) => [k, [{ value, by: 'start', ts: 1 }]])), locks: Object.fromEntries(Object.keys(keys).map(k => [k, null])), tx: [freshTx(), freshTx()], edges: [false, false], hist: [], ssi: false }
}
const name = (i: number) => `T${i + 1}`
/** The version that transaction i sees: its own write, or the newest one committed before its snapshot. Read committed uses a new snapshot for each statement. */
export function visible(s: Store, i: number, key: string) {
  const at = s.level === 'rc' ? s.clock : s.tx[i].snap ?? s.clock
  return s.rows[key].findLast(v => v.ts === null ? v.by === name(i) : v.ts <= at)!
}
export const committed = (s: Store, key: string) => s.rows[key].findLast(v => v.ts !== null)!.value
export const total = (s: Store) => Object.keys(s.rows).reduce((a, k) => a + committed(s, k), 0)
const write = (s: Store, i: number) => s.scene === 'account' ? { key: 'balance', value: (s.tx[i].seen ?? 0) + (i ? -30 : 50) } : { key: i ? 'bob' : 'alice', value: 0 }
export function sql(s: Store, i: number, pc = s.tx[i].pc) {
  if (pc === 0) return 'BEGIN'; if (pc === 3) return 'COMMIT'
  const tail = s.lock ? ' FOR UPDATE' : ''
  if (pc === 1) return s.scene === 'account' ? `SELECT balance FROM accounts WHERE id = 1${tail}` : `SELECT name FROM doctors WHERE on_call${tail}`
  const w = write(s, i); return s.scene === 'account' ? `UPDATE accounts SET balance = ${s.tx[i].seen === null ? `(value read) ${i ? '- 30' : '+ 50'}` : w.value} WHERE id = 1` : `UPDATE doctors SET on_call = false WHERE name = '${w.key}'`
}
const say = (s: Store, t: number, q: string, out: string, tone: '' | 'good' | 'bad' = '') => { s.hist.push({ t, sql: q, out, tone }) }
function release(s: Store, i: number) { for (const k in s.locks) if (s.locks[k] === i) s.locks[k] = null; const o = 1 - i; if (s.tx[o].status === 'waiting') { s.tx[o].status = 'active'; exec(s, o) } }
function abort(s: Store, i: number, q: string, why: string) {
  const t = s.tx[i]; t.status = 'aborted'; for (const k in s.rows) s.rows[k] = s.rows[k].filter(v => !(v.ts === null && v.by === name(i)))
  say(s, i, q, `ERROR: could not serialize access due to ${why}`, 'bad'); release(s, i)
}
const SSI = 'read/write dependencies among transactions', UPD = 'concurrent update'
/** With two transactions, the dangerous structure is a pair of read-write edges that point both ways. */
function trapped(s: Store, i: number, q: string) { if (s.edges[0] && s.edges[1] && s.tx[1 - i].status === 'committed') { s.ssi = true; abort(s, i, q, SSI); return true } return false }
function exec(s: Store, i: number) {
  const t = s.tx[i], o = 1 - i, q = sql(s, i), keys = Object.keys(s.rows)
  if (t.doomed) { s.ssi = true; return abort(s, i, q, SSI) }
  const blocked = (need: string[]) => { if (!need.some(k => s.locks[k] === o)) return false; t.status = 'waiting'; say(s, i, q, `waits: ${name(o)} holds the row lock`); return true }
  const stale = (need: string[]) => s.level !== 'rc' && need.some(k => s.rows[k].some(v => v.ts !== null && v.ts > t.snap!))
  if (t.pc === 0) { t.status = 'active'; say(s, i, q, t.tries > 1 ? `try ${t.tries}` : 'ok') }
  else if (t.pc === 1) {
    t.snap ??= s.clock
    if (s.lock) { if (blocked(keys)) return; if (stale(keys)) return abort(s, i, q, UPD); keys.forEach(k => { s.locks[k] = i }) }
    t.reads = keys; const got = keys.map(k => visible(s, i, k).value); t.seen = got.reduce((a, b) => a + b, 0)
    if (s.level === 'ser' && keys.some(k => s.rows[k].some(v => v.by === name(o) && (v.ts === null || v.ts > t.snap!)))) s.edges[i] = true
    if (trapped(s, i, q)) return
    say(s, i, q, s.scene === 'account' ? `reads ${t.seen}` : `${t.seen} on call: ${keys.filter((_, k) => got[k]).join(' and ')}`)
  } else if (t.pc === 2) {
    const w = write(s, i)
    if (s.scene === 'doctors' && t.seen! < 2) say(s, i, 'the app skips the UPDATE', 'nobody else is on call, so this doctor stays', 'good')
    else {
      if (blocked([w.key])) return; if (stale([w.key])) return abort(s, i, q, UPD)
      s.locks[w.key] = i; s.rows[w.key].push({ value: w.value, by: name(i), ts: null })
      const other = s.tx[o], together = other.snap !== null && (other.status === 'active' || other.status === 'waiting' || (other.status === 'committed' && other.commitTs! > t.snap!))
      if (s.level === 'ser' && together && other.reads.includes(w.key)) s.edges[o] = true
      if (trapped(s, i, q)) return
      say(s, i, q, `new version ${s.scene === 'account' ? w.value : 'off call'}, not committed`)
    }
  } else {
    if (s.edges[0] && s.edges[1]) s.tx[o].doomed = true
    s.clock++; t.commitTs = s.clock; t.status = 'committed'; for (const k in s.rows) for (const v of s.rows[k]) if (v.ts === null && v.by === name(i)) v.ts = s.clock
    say(s, i, q, `committed at time ${s.clock}`, 'good'); release(s, i)
  }
  t.pc++
}
export function advance(prev: Store, i: number): Store { if (['waiting', 'committed', 'aborted'].includes(prev.tx[i].status)) return prev; const s = structuredClone(prev); exec(s, i); return s }
export function retry(prev: Store, i: number): Store { if (prev.tx[i].status !== 'aborted') return prev; const s = structuredClone(prev); s.edges = [false, false]; s.tx[i] = freshTx(s.tx[i].tries + 1); return s }
export function verdict(s: Store): '' | 'lost' | 'skew' | 'ok' { if (s.tx.some(t => t.status !== 'committed')) return ''; return s.scene === 'account' ? total(s) === 120 ? 'ok' : 'lost' : total(s) === 0 ? 'skew' : 'ok' }

const LEVELS: [Level, string, string][] = [['rc', 'Read committed', 'Each statement sees the newest committed data.'], ['si', 'Repeatable read', 'Snapshot isolation: all statements see the data as it was at the first one.'], ['ser', 'Serializable', 'Snapshot isolation, and it also watches who read what the other one changed.']]
const FILL = ['#c9d8ee', '#f3cf7a'], DARK = '#14211d'

function View({ win }: LabProps) {
  const [s, set] = useState(() => create('account', 'si')), v = verdict(s)
  const lost = v === 'lost', skew = v === 'skew' && s.level === 'si', saved = v === 'ok' && s.level === 'ser' && s.scene === 'doctors' && s.ssi
  useEffect(() => { if (lost) win('lost'); if (skew) win('skew'); if (saved) win('saved') }, [lost, skew, saved]) // eslint-disable-line
  const account = s.scene === 'account'
  return <div className="stack" style={{ gap: 24 }}><section className="panel stack">
    <div className="tabs" role="group" aria-label="Example"><button aria-pressed={account} onClick={() => set(create('account', s.level, s.lock))}>Bank account</button><button aria-pressed={!account} onClick={() => set(create('doctors', s.level, s.lock))}>On-call doctors</button></div>
    <p>{account ? 'The balance is 100. T1 adds 50 and T2 takes 30. Each one reads the balance, does the sum in the app, and writes the result. The right answer is 120.' : 'Alice and Bob are on call. The rule: at least one doctor stays on call. T1 lets Alice leave and T2 lets Bob leave, but only if the app reads that two doctors are on call.'}</p>
    <div className="tabs" style={{ flexWrap: 'wrap' }} role="group" aria-label="Isolation level">{LEVELS.map(([id, label]) => <button key={id} aria-pressed={s.level === id} onClick={() => set(create(s.scene, id, s.lock))}>{label}</button>)}</div><p className="mute">{LEVELS.find(l => l[0] === s.level)![2]}</p>
    <label className="row" style={{ flexWrap: 'nowrap' }}><input type="checkbox" checked={s.lock} onChange={e => set(create(s.scene, s.level, e.target.checked))} />Lock the rows when reading (SELECT ... FOR UPDATE)</label></section>
    <div className="two"><section className="panel stack"><div className="row between"><h3>You decide who goes next</h3><button className="plain" onClick={() => set(create(s.scene, s.level, s.lock))}>Start again</button></div>
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)', gap: 10 }}>
        {[0, 1].map(i => { const t = s.tx[i], end = t.status === 'committed' || t.status === 'waiting'; return <div key={i} className="stack tight"><button className={end ? '' : 'main'} disabled={end} onClick={() => set(t.status === 'aborted' ? retry(s, i) : advance(s, i))}>{t.status === 'aborted' ? `Retry ${name(i)}` : t.status === 'committed' ? `${name(i)} is done` : t.status === 'waiting' ? `${name(i)} waits` : `Step ${name(i)}`}</button><p className="mute" style={{ fontSize: 14, minHeight: v ? 0 : 66, overflowWrap: 'anywhere' }}>{t.status === 'committed' ? '' : t.status === 'waiting' ? `for the lock that ${name(1 - i)} holds` : t.status === 'aborted' ? 'rolled back' : `Next: ${t.pc === 2 && !account && t.seen! < 2 ? 'skip the UPDATE' : sql(s, i)}`}</p></div> })}
        {s.hist.map((h, k) => <div key={k} style={{ gridColumn: h.t + 1, background: FILL[h.t], color: DARK, borderRadius: 6, padding: '7px 10px', fontSize: 14, lineHeight: 1.4, outline: h.tone === 'bad' ? '3px solid var(--red)' : undefined, overflowWrap: 'anywhere' }}><span className="num" style={{ marginRight: 7 }}>{k + 1}</span><span style={{ fontFamily: 'var(--mono)', fontSize: 13 }}>{h.sql}</span><br /><b>{h.out}</b></div>)}
        {!s.hist.length && <p className="well mute" style={{ gridColumn: '1 / 3' }}>T1 is on the left and T2 is on the right. The numbers show the order. Take a step.</p>}</div></section>
      <section className="panel stack"><h3>Versions in the store</h3>
        {Object.entries(s.rows).map(([k, vs]) => <div key={k} className="stack tight"><h4>{account ? 'Balance' : k === 'alice' ? 'Alice' : 'Bob'}</h4><div className="row" style={{ gap: 6 }}>{vs.map((x, i) => <span key={i} style={{ padding: '6px 10px', borderRadius: 5, border: `2px ${x.ts === null ? 'dashed var(--red)' : 'solid transparent'}`, background: x.by === 'start' ? '#cfe3d6' : FILL[x.by === 'T1' ? 0 : 1], color: DARK, lineHeight: 1.3 }}><b>{account ? x.value : x.value ? 'on call' : 'off call'}</b><br /><small>{x.by === 'start' ? 'at time 1' : x.ts === null ? `${x.by}, not committed` : `${x.by}, time ${x.ts}`}</small></span>)}</div>
          {s.tx.map((t, i) => t.status !== 'active' && t.status !== 'waiting' ? null : <p key={i} className="mute">{name(i)} would see {account ? visible(s, i, k).value : visible(s, i, k).value ? 'on call' : 'off call'}{s.level !== 'rc' && (t.snap === null ? ', no snapshot yet' : `, snapshot at time ${t.snap}`)}</p>)}</div>)}
        {s.level === 'ser' && <div className="well stack tight"><h4>Read-write conflicts</h4>{[0, 1].map(i => <p key={i} className={s.edges[i] ? 'bad' : 'mute'}>{s.edges[i] ? `${name(i)} read data that ${name(1 - i)} changed, so ${name(i)} must come first` : `${name(i)} before ${name(1 - i)}: no conflict seen`}</p>)}{s.edges[0] && s.edges[1] && <p><b>Each must come before the other. Only one of them can commit.</b></p>}</div>}
        <div role="status" className={`result ${v === 'ok' ? 'ok' : v ? 'no' : ''}`}><b>{account ? `Committed balance: ${total(s)}` : `Doctors on call: ${total(s)}`}</b><p>{v === 'lost' ? `Lost update. Both committed, but ${total(s) === 150 ? 'T2\'s withdrawal of 30' : 'T1\'s deposit of 50'} vanished.` : v === 'skew' ? 'Write skew. Each transaction kept the rule on its own. Together they broke it, and no row was written twice.' : v === 'ok' ? 'Correct. The result matches running one transaction after the other.' : s.tx.some(t => t.status === 'aborted') ? 'One transaction was rolled back. The app must run it again from the start.' : 'Finish both transactions to see the result.'}</p></div></section></div></div>
}

const lab: Lab = {
  id: 'isolation', title: 'Interleave two transactions until the data breaks', track: 'databases', View,
  blurb: 'You choose which transaction takes the next step. Find the order that breaks the data under each isolation level.',
  goals: [
    { id: 'lost', text: 'Make a bank update disappear while both transactions commit' },
    { id: 'skew', text: 'Leave no doctor on call under repeatable read (snapshot isolation), with both transactions committed' },
    { id: 'saved', text: 'Under serializable, get a doctors transaction aborted for read/write dependencies, then retry it and keep a doctor on call' },
  ],
  teach: 'The store keeps several **versions** of each row (MVCC). Readers do not block writers. Each reader sees the versions that its snapshot allows.\n\n**Lost update**: both read 100, and the second write replaces the first. Repeatable read in PostgreSQL stops this, because the second writer to the same row gets an error.\n\n**Write skew**: each transaction reads both rows but writes a different one. No row has two writers, so snapshot isolation sees no problem. Serializable also tracks reads. When each read what the other changed, no order fits, so one aborts.\n\nThe app must **retry the whole transaction**, reads included.\n\nThis model follows PostgreSQL for two short transactions and tracks conflicts by row. Real PostgreSQL can also track whole pages, tables or index ranges, so it may abort transactions that were safe. Other databases use the same level names for different behaviour.',
  ask: 'The team says: "We use repeatable read, so we are safe from race conditions." How do you check that, and what do you change if they are not?',
  answer: 'Look for transactions that **read some rows, decide, and then write different rows**. Examples are "at least one doctor", "total under the limit" and "no overlapping booking". Snapshot isolation does not protect those. Also ask which database it is: by default, repeatable read in MySQL does not raise PostgreSQL\'s error on a lost update.\n\nThere are three usual fixes. Use a **constraint** if the rule fits one, such as a unique or exclusion constraint. **Lock** the rows that the decision depends on with `SELECT ... FOR UPDATE`; this cannot lock rows that do not exist yet. Or use **serializable** with a retry loop for error 40001, and keep transactions short, because aborts rise with contention.',
}
export default lab

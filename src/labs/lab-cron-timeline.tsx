import { useEffect, useMemo, useState } from 'react'
import type { Lab, LabProps } from './index'

const FIELDS: { name: string; lo: number; hi: number; names?: string[] }[] = [
  { name: 'Minute', lo: 0, hi: 59 }, { name: 'Hour', lo: 0, hi: 23 }, { name: 'Day of month', lo: 1, hi: 31 },
  { name: 'Month', lo: 1, hi: 12, names: ['', 'JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'] },
  { name: 'Weekday', lo: 0, hi: 7, names: ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'] },
]
export type Cron = { sets: Set<number>[]; domStar: boolean; dowStar: boolean }
/** One field: lists, ranges, steps and names, such as "1-5", "* /15" without the space, "MON,WED". Throws a readable error. */
export function parseField(text: string, i: number): Set<number> {
  const { name, lo, hi, names } = FIELDS[i], out = new Set<number>()
  const num = (s: string) => {
    const k = s ? names?.indexOf(s.toUpperCase()) ?? -1 : -1
    if (k >= 0) return k
    if (!/^\d+$/.test(s)) throw Error(`${name}: "${s}" is not a value cron knows`)
    if (+s < lo || +s > hi) throw Error(`${name}: ${s} is outside ${lo} to ${hi}`)
    return +s
  }
  for (const part of text.split(',')) {
    const [range, step, more] = part.split('/')
    if (more !== undefined || step !== undefined && !(/^\d+$/.test(step) && +step > 0)) throw Error(`${name}: "${part}" has a bad step`)
    const ends = range.split('-')
    if (ends.length > 2) throw Error(`${name}: "${range}" is not a range`)
    const a = range === '*' ? lo : num(ends[0]), b = range === '*' ? (i === 4 ? 6 : hi) : ends.length === 2 ? num(ends[1]) : step ? hi : a
    if (a > b) throw Error(`${name}: ${range} runs backwards`)
    for (let v = a; v <= b; v += +(step ?? 1)) out.add(i === 4 ? v % 7 : v)
  }
  return out
}
export function parseCron(expr: string): Cron {
  const p = expr.trim().split(/\s+/)
  if (p.length !== 5) throw Error(`Cron needs 5 fields. This has ${expr.trim() ? p.length : 0}.`)
  return { sets: p.map(parseField), domStar: p[2].startsWith('*'), dowStar: p[4].startsWith('*') }
}
/** Classic cron: if both day fields are restricted, EITHER may match. Dates carry their fields in UTC slots. */
export function dayMatches(c: Cron, d: Date) {
  const dom = c.sets[2].has(d.getUTCDate()), dow = c.sets[4].has(d.getUTCDay())
  return c.sets[3].has(d.getUTCMonth() + 1) && (c.domStar || c.dowStar ? dom && dow : dom || dow)
}
export const matches = (c: Cron, d: Date) => c.sets[0].has(d.getUTCMinutes()) && c.sets[1].has(d.getUTCHours()) && dayMatches(c, d)

/** New York days in 2026. Offsets are minutes from UTC, before and after 120 minutes into the day. */
export const DAYS = {
  normal: { label: 'Normal day (Wed 15 July)', at: Date.UTC(2026, 6, 15), off: [-240, -240] },
  forward: { label: 'Clocks go forward (Sun 8 March)', at: Date.UTC(2026, 2, 8), off: [-300, -240] },
  back: { label: 'Clocks go back (Sun 1 November)', at: Date.UTC(2026, 10, 1), off: [-240, -300] },
}
export type DayId = keyof typeof DAYS
type Zone = 'local' | 'utc'
export const dayLength = (d: DayId) => 1440 - (DAYS[d].off[1] - DAYS[d].off[0])
/** The clock on the wall, t real minutes after local midnight. */
export const wall = (d: DayId, t: number) => new Date(DAYS[d].at + (t + (t >= 120 ? DAYS[d].off[1] - DAYS[d].off[0] : 0)) * 6e4)
/** The scheduler looks at its clock every real minute and compares it with the expression. */
export function triggers(c: Cron, d: DayId, zone: Zone) {
  const out: number[] = []
  for (let t = 0; t < dayLength(d); t++) if (matches(c, zone === 'local' ? wall(d, t) : new Date(DAYS[d].at + (t - DAYS[d].off[0]) * 6e4))) out.push(t)
  return out
}
const plainCount = (c: Cron, at: number) => dayMatches(c, new Date(at)) ? c.sets[0].size * c.sets[1].size : 0
/** A job that runs once on the days either side, but not once on the day the clocks change. */
export const dstSurprise = (c: Cron, d: DayId, zone: Zone) => d !== 'normal' && zone === 'local' && plainCount(c, DAYS[d].at - 864e5) === 1 && plainCount(c, DAYS[d].at + 864e5) === 1 && triggers(c, d, zone).length !== 1

export type Policy = 'allow' | 'forbid' | 'replace'
export type Run = { due: number; start: number; end: number; by: number; state: 'done' | 'killed' | 'skipped' }
const rand = (a: number, b: number) => { let h = Math.imul(a + 1, 0x9e3779b1) ^ Math.imul(b + 7, 0x85ebca6b); h = Math.imul(h ^ h >>> 15, 0x2c1b3c6d); return ((h ^ h >>> 13) >>> 0) / 2 ** 32 }
/** Each scheduler applies the policy only to the runs it started itself. A shared lock makes them act as one. */
export function simulate(trig: number[], o: { dur: number; policy: Policy; jitter: number; schedulers: number; lock: boolean }): Run[] {
  const all: Run[] = []
  for (let s = 0; s < (o.lock ? 1 : o.schedulers); s++) {
    let last: Run | undefined
    for (const [start, due] of trig.map(t => [t + Math.floor(rand(t, s) * (o.jitter + 1)), t]).sort((a, b) => a[0] - b[0])) {
      const busy = last && last.end > start
      if (busy && o.policy === 'forbid') { all.push({ due, start, end: start, by: s, state: 'skipped' }); continue }
      if (busy && o.policy === 'replace') { last!.end = start; last!.state = 'killed' }
      all.push(last = { due, start, end: start + o.dur, by: s, state: 'done' })
    }
  }
  return all.sort((a, b) => a.start - b.start)
}
/** Puts each run in the first free row. The number of rows is the peak number of runs alive at once.
 *  A run replaced in the same minute it started was never alive beside another, so it gets no row. */
export function lanes(runs: Run[]) {
  const free: number[] = []
  return { rows: runs.map(r => { if (r.end <= r.start) return -1; let i = free.findIndex(e => e <= r.start); if (i < 0) i = free.length; free[i] = r.end; return i }), peak: free.length }
}

export type Guard = 'none' | 'weekday' | 'tomorrow' | 'nextwork'
const GUARDS: Record<Guard, string> = { none: 'No check in the script', weekday: 'Stop unless today is a weekday', tomorrow: 'Stop if tomorrow is still this month', nextwork: 'Stop if next workday is this month' }
const weekend = (d: Date) => d.getUTCDay() % 6 === 0, plus = (d: Date, n: number) => new Date(+d + n * 864e5)
export function guardPasses(g: Guard, d: Date) {
  if (g === 'weekday') return !weekend(d)
  if (g === 'tomorrow') return plus(d, 1).getUTCMonth() !== d.getUTCMonth()
  if (g === 'nextwork') { let n = plus(d, 1); while (weekend(n)) n = plus(n, 1); return n.getUTCMonth() !== d.getUTCMonth() }
  return true
}
/** Every day of 2026: how often the job does its work, and whether it should. */
export function year(c: Cron, g: Guard) {
  return Array.from({ length: 365 }, (_, i) => {
    const d = new Date(Date.UTC(2026, 0, 1 + i))
    return { m: d.getUTCMonth(), d: d.getUTCDate(), n: guardPasses(g, d) ? plainCount(c, +d) : 0, want: !weekend(d) && guardPasses('nextwork', d) }
  })
}

const BY = ['#5f9c84', '#d08a2e', '#6b93cf'], hhmm = (d: Date) => d.toISOString().slice(11, 16), MON = FIELDS[3].names!.map(m => m[0] + m.slice(1).toLowerCase())
const show = (s: Set<number>, i: number) => { const f = FIELDS[i], a = [...s].sort((x, y) => x - y); return a.length === (i === 4 ? 7 : f.hi - f.lo + 1) ? 'every one' : (a.length > 7 ? [...a.slice(0, 4), '…', a.at(-1)!] : a).map(v => typeof v === 'number' && f.names ? (i === 3 ? MON[v] : f.names[v][0] + f.names[v].slice(1).toLowerCase()) : v).join(', ') }

function View({ win }: LabProps) {
  const [expr, setExpr] = useState('0 3 * * *'), [tab, setTab] = useState<'day' | 'year'>('day'), [day, setDay] = useState<DayId>('normal'), [zone, setZone] = useState<Zone>('local'), [span, setSpan] = useState(1440)
  const [dur, setDur] = useState(10), [policy, setPolicy] = useState<Policy>('allow'), [jitter, setJitter] = useState(0), [schedulers, setSch] = useState(1), [lock, setLock] = useState(false), [guard, setGuard] = useState<Guard>('none')
  const { cron, error } = useMemo(() => { try { return { cron: parseCron(expr), error: '' } } catch (e) { return { cron: null, error: (e as Error).message } } }, [expr])
  const trig = useMemo(() => cron ? triggers(cron, day, zone) : [], [cron, day, zone])
  const runs = useMemo(() => simulate(trig, { dur, policy, jitter, schedulers, lock }), [trig, dur, policy, jitter, schedulers, lock])
  const { rows, peak } = useMemo(() => lanes(runs), [runs]), cal = useMemo(() => cron ? year(cron, guard) : [], [cron, guard])
  const right = cal.filter(x => x.want && x.n === 1).length, extra = cal.filter(x => !x.want && x.n > 0).length, often = cal.filter(x => x.want && x.n > 1).length
  const pile = peak >= 5 && (schedulers === 1 || lock), surprise = !!cron && dstSurprise(cron, day, zone), last = right === 12 && !extra
  useEffect(() => { if (pile && tab === 'day') win('pileup') }, [pile, tab]) // eslint-disable-line
  useEffect(() => { if (surprise && tab === 'day') win('dst') }, [surprise, tab]) // eslint-disable-line
  useEffect(() => { if (last && tab === 'year') win('lastday') }, [last, tab]) // eslint-disable-line
  const len = span === 1440 ? dayLength(day) : span, tick = span === 1440 ? 240 : span / 6, shown = Math.min(10, Math.max(4, peak)), skipped = runs.filter(r => r.state === 'skipped').length, killed = runs.filter(r => r.state === 'killed').length, started = runs.length - skipped, twice = started - new Set(runs.filter(r => r.state !== 'skipped').map(r => r.due)).size, H = shown * 20 + 26
  const seen = runs.map((r, i) => ({ ...r, row: rows[i] })).filter(r => r.start < len && r.row < 10 && (r.row >= 0 || r.state === 'skipped'))
  const seg = <T extends string | number>(label: string, value: T, set: (v: T) => void, opts: [T, string][]) => <div className="stack tight"><b style={{ fontWeight: 500 }}>{label}</b><div className="row" role="group" aria-label={label} style={{ gap: 6 }}>{opts.map(([v, t]) => <button key={v} className="chip" aria-pressed={v === value} onClick={() => set(v)}>{t}</button>)}</div></div>
  return <div className="stack" style={{ gap: 20 }}><section className="panel stack">
    <div className="tabs" role="group" aria-label="View"><button aria-pressed={tab === 'day'} onClick={() => setTab('day')}>One day</button><button aria-pressed={tab === 'year'} onClick={() => setTab('year')}>All of 2026</button></div>
    <div className="row" style={{ alignItems: 'end' }}><label style={{ flex: '1 1 220px' }}>Cron expression<input value={expr} onChange={e => setExpr(e.target.value)} spellCheck={false} autoCapitalize="off" aria-invalid={!!error} style={{ fontFamily: 'var(--mono)', width: '100%', borderColor: error ? 'var(--red)' : undefined }} /></label>
      {['*/5 * * * *', '0 3 * * *', '0 18 26-31 * 1-5'].map(x => <button key={x} className="chip" onClick={() => setExpr(x)}><code>{x}</code></button>)}</div>
    {error ? <p className="bad" role="alert">{error}</p> : <p className="mute">{cron!.sets.map((s, i) => <span key={i}>{i ? '; ' : ''}{FIELDS[i].name.toLowerCase()}: <b style={{ color: 'var(--ink)', fontWeight: 600 }}>{show(s, i)}</b></span>)}.{!cron!.domStar && !cron!.dowStar && <span className="bad"> Both day fields are set, so cron runs when <b>either</b> one matches.</span>}</p>}

    {tab === 'day' ? <>
      <div role="img" aria-label={`${started} runs started, up to ${peak} alive at once, ${skipped} skipped, ${killed} killed`} style={{ position: 'relative', height: H + 24, overflow: 'hidden', background: 'var(--code)', border: '1px solid var(--line)', borderRadius: 6 }}>
        {Array.from({ length: Math.ceil(len / tick) }, (_, i) => i * tick).map(t => <div key={t} style={{ position: 'absolute', left: `${t / len * 100}%`, top: 0, bottom: 0, borderLeft: '1px solid var(--line)', paddingLeft: 4, display: 'flex', alignItems: 'end', fontSize: 14, color: 'var(--mute)' }} className="num"><span style={{ paddingBottom: 6 }}>{len - t > len / 8 && hhmm(wall(day, t))}</span></div>)}
        {day !== 'normal' && len > 120 && <div style={{ position: 'absolute', left: `${120 / len * 100}%`, top: 0, height: H, borderLeft: '2px dashed var(--red)', color: 'var(--red)', fontSize: 14, paddingLeft: 5, whiteSpace: 'nowrap' }}>{day === 'forward' ? '02:00 becomes 03:00' : '02:00 becomes 01:00'}</div>}
        {seen.map((r, i) => r.state === 'skipped' ? <b key={i} title="Skipped" style={{ position: 'absolute', left: `${r.start / len * 100}%`, top: 4 + r.by * 5, width: 4, height: 14, background: 'var(--red)' }} />
          : <i key={i} title={`Scheduler ${'ABC'[r.by]}, ${hhmm(wall(day, r.start))}${r.state === 'killed' ? ', killed' : ''}`} style={{ position: 'absolute', left: `${r.start / len * 100}%`, width: `max(4px, calc(${(r.end - r.start) / len * 100}% - 1px))`, top: 24 + r.row * 20, height: 16, borderRadius: 2, background: BY[r.by], borderRight: r.state === 'killed' ? '3px solid var(--red)' : undefined }} />)}
      </div>
      <div className="row mute" style={{ gap: '4px 16px', fontSize: 15 }}>{Array.from({ length: lock ? 1 : schedulers }, (_, i) => <span key={i} className="row" style={{ gap: 6 }}><i style={{ width: 14, height: 14, borderRadius: 2, background: BY[i] }} />run started by {lock ? 'the lock holder' : `scheduler ${'ABC'[i]}`}</span>)}{killed > 0 && <span className="row" style={{ gap: 6 }}><i style={{ width: 3, height: 14, background: 'var(--red)' }} />red end: killed</span>}{skipped > 0 && <span className="row" style={{ gap: 6 }}><i style={{ width: 4, height: 14, background: 'var(--red)' }} />red mark on top: skipped</span>}{peak > 10 && <span>10 of {peak} rows drawn</span>}</div>
      <div className="grid" role="status" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))' }}>{([[started, 'runs start this day', false], [peak, 'alive at once, at the peak', peak >= 5], [twice, 'duplicate runs', twice > 0], [skipped + killed, 'skipped or killed', skipped + killed > 0]] as [number, string, boolean][]).map(([n, t, bad]) => <div key={t}><span className={`num mid ${bad ? 'bad' : ''}`}>{n}</span><p className="mute">{t}</p></div>)}</div>
      {surprise && <p className="result no">This job runs once on the day before and the day after. Today it runs {trig.length === 0 ? 'never, because that clock time does not exist' : `${trig.length} times, because that clock time happens twice`}.</p>}
      {seg('Show', span, setSpan, [[1440, 'Whole day'], [360, 'First 6 hours'], [120, 'First 2 hours']])}
    </> : <>
      <div role="img" aria-label={`${right} of 12 months right, ${extra} wrong days`} style={{ display: 'grid', gridTemplateColumns: '34px repeat(31, minmax(0, 1fr))', gap: 2, alignItems: 'center' }}>
        <span />{Array.from({ length: 31 }, (_, i) => <small key={i} className="mute num" style={{ fontSize: 13, whiteSpace: 'nowrap', overflow: 'visible' }}>{[1, 8, 15, 22, 29].includes(i + 1) ? i + 1 : ''}</small>)}
        {Array.from({ length: 12 }, (_, m) => [<small key={`m${m}`}>{MON[m + 1]}</small>, ...Array.from({ length: 31 }, (_, d) => { const x = cal.find(c => c.m === m && c.d === d + 1), k = !x ? '' : x.want ? x.n ? 'hit' : 'miss' : x.n ? 'extra' : 'idle'; return <i key={`${m}-${d}`} style={{ height: 18, borderRadius: 2, background: k === 'hit' ? 'var(--good)' : k === 'extra' ? 'var(--red)' : k === 'idle' ? 'var(--well)' : 'transparent', border: k === 'miss' ? '2px solid var(--good)' : undefined }} /> })])}
      </div>
      <div className="row mute" style={{ gap: '4px 16px', fontSize: 15 }}>{[['var(--good)', 'runs on the last working day'], ['', 'last working day, but no run'], ['var(--red)', 'runs on a wrong day']].map(([c, t]) => <span key={t} className="row" style={{ gap: 6 }}><i style={{ width: 14, height: 14, borderRadius: 2, background: c, border: c ? undefined : '2px solid var(--good)' }} />{t}</span>)}</div>
      <p role="status"><b className="num mid">{right} of 12</b> months right. <b className={`num mid ${extra ? 'bad' : ''}`}>{extra}</b> wrong days.{often > 0 && ` In ${often} months it runs more than once on the right day.`}</p>
      <label>First line of the job's script<select value={guard} onChange={e => setGuard(e.target.value as Guard)}>{Object.entries(GUARDS).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></label>
      <p className="mute">Cron wakes the job. The script then checks the date and may stop. Working days here are Monday to Friday, with no public holidays.</p></>}
  </section>
  {tab === 'day' && <section className="panel grid" style={{ gap: 22, alignItems: 'start' }}>
    <label>Day in New York<select value={day} onChange={e => setDay(e.target.value as DayId)}>{Object.entries(DAYS).map(([k, d]) => <option key={k} value={k}>{d.label}</option>)}</select></label>
    {seg('Scheduler reads', zone, setZone, [['local', 'Local clock'], ['utc', 'UTC clock']])}
    {seg('If the last run is still going', policy, setPolicy, [['allow', 'Allow'], ['forbid', 'Forbid'], ['replace', 'Replace']])}
    <label>Each run takes {dur} minutes<input style={{ accentColor: 'var(--act)' }} type="range" min="1" max="120" value={dur} onChange={e => setDur(+e.target.value)} /></label>
    <label>Random start delay: {jitter ? `0 to ${jitter} minutes` : 'none'}<input style={{ accentColor: 'var(--act)' }} type="range" min="0" max="20" value={jitter} onChange={e => setJitter(+e.target.value)} /></label>
    <div className="stack tight">{seg('App copies that run the scheduler', schedulers, setSch, [[1, '1'], [2, '2'], [3, '3']])}<label className="row"><input style={{ accentColor: 'var(--act)' }} type="checkbox" checked={lock} onChange={e => setLock(e.target.checked)} />They share a lock</label></div></section>}
  </div>
}

const lab: Lab = {
  id: 'cron-timeline', title: 'Make cron pile up, skip and run twice', track: 'async-systems', View,
  blurb: 'Type any 5-field cron expression and see every run it causes. Then change the job length, the clock and the number of schedulers.',
  goals: [
    { id: 'pileup', text: 'With one scheduler, get 5 runs of the same job alive at once' },
    { id: 'dst', text: 'Find a once-a-day job that runs twice, or never, on a day when the clocks change' },
    { id: 'lastday', text: 'On the 2026 view, run exactly once on the last working day of all 12 months, and on no other day' },
  ],
  teach: 'Cron only answers one question: does this minute match? It does not know how long a job takes, whether the last run finished, or whether another copy of the app is asking too.\n\n- **Overlap:** if a job takes longer than its interval, runs pile up. `Forbid` skips new runs, and `Replace` kills old ones.\n- **Copies:** without a shared lock, each app copy fires the job.\n- **Clock changes:** in local time, some minutes never happen and others happen twice.\n- **Day fields:** if day of month and weekday are both set, classic cron runs when *either* matches.\n\nThis scheduler compares the clock with the expression each minute, as simple libraries do. Some cron daemons add special handling for clock changes, so check yours. The day also starts with nothing running. For rules such as "last working day", wake up often and let the script decide.',
  ask: 'Three app copies each run the scheduler. You add a Redis lock that the job releases when it finishes, and it still sometimes runs twice. Why, and what do you change?',
  answer: 'The copies do not fire at the same instant. If copy A takes the lock, finishes in 200 ms and releases it, copy B, whose clock is half a second behind, finds the lock free and runs again. A lock that expires during a slow run fails too.\n\nClaim the **scheduled time**, not the job: insert a row with a unique key on `(job, scheduled_at)`, using the planned UTC time. Only one insert wins, however late the others are. Then make the work idempotent, because a copy can still crash after doing the work and before recording it.',
}
export default lab

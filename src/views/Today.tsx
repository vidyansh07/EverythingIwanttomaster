import { useMemo, useState } from 'react'
import { byGid, content, trackOf } from '../content'
import { labs } from '../labs'
import { calibration, confidentMisses, dayNumber, dueCards, dueGames, lessonDone, lessonMastery, mastery, plan, rank, readiness } from '../progress'
import { dayKey, daysBetween, streak, type DayPlan } from '../schedule'
import { set, tick, useStore, type State } from '../store'
import { Meter, pct } from '../ui'

/** Thirty days drawn as the ground track on a control-room wall map. */
export function Trajectory({ day, state, onPick }: { day: number; state: State; onPick?: (d: number) => void }) {
  const W = 1200, H = 250, pt = (d: number) => [38 + (d - 1) * (W - 76) / 29, 128 - 82 * Math.sin((d - 1) * Math.PI * 2 / 14.5)] as const
  const path = (a: number, b: number) => { let s = ''; for (let d = a; d <= b + 0.001; d += 0.1) { const [x, y] = pt(d); s += `${s ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}` } return s }
  return <div className="scroll"><svg viewBox={`0 0 ${W} ${H}`} style={{ minWidth: 820 }} role="img" aria-label={`Flight path over 30 days. You are on day ${day}.`}>
    <g stroke="#ffffff1f">{Array.from({ length: 11 }, (_, i) => <path key={i} d={`M${(i + 1) * 100} 8V${H - 8}`} />)}{[46, 128, 210].map(y => <path key={y} d={`M0 ${y}H${W}`} />)}</g>
    <path d={`M${(pt(14)[0] + pt(15)[0]) / 2} 8V${H - 8}`} stroke="#f3f4ea" strokeDasharray="3 6" /><text x={(pt(14)[0] + pt(15)[0]) / 2 - 10} y={H - 14} textAnchor="end" fill="#f3f4ea" fontSize="17">Ready to interview</text><text x={(pt(14)[0] + pt(15)[0]) / 2 + 10} y={H - 14} fill="#bfd1c6" fontSize="17">Depth and the wide map</text>
    <path d={path(1, 30)} fill="none" stroke="#7fa292" strokeWidth="2" strokeDasharray="2 7" strokeLinecap="round" /><path d={path(1, day)} fill="none" stroke="#f3f4ea" strokeWidth="4" strokeLinecap="round" />
    {plan.map(p => { const [x, y] = pt(p.day), all = p.lessons.filter(l => l.must), done = all.length ? all.filter(l => lessonDone(state, l.id)).length / all.length : 0, now = p.day === day
      return <g key={p.day} {...(onPick ? { role: 'link', tabIndex: 0, 'aria-label': `Day ${p.day}`, onClick: () => onPick(p.day), onKeyDown: (e: React.KeyboardEvent) => { if (e.key === 'Enter') onPick(p.day) } } : {})}>
        <circle cx={x} cy={y} r="19" fill="transparent" />{now && <circle className="pulse" cx={x} cy={y} r="24" fill="#e2472f" opacity=".5" />}
        <circle cx={x} cy={y} r={now ? 16 : 12} fill={now ? '#e2472f' : done === 1 ? '#f3f4ea' : '#24453d'} stroke="#f3f4ea" strokeWidth={p.day <= day ? 2.5 : 1.2} />{done > 0 && done < 1 && !now && <path d={`M${x} ${y - 12}A12 12 0 ${done > .5 ? 1 : 0} 1 ${x + 12 * Math.sin(done * 6.283)} ${y - 12 * Math.cos(done * 6.283)}L${x} ${y}Z`} fill="#f3f4ea88" />}
        <text x={x} y={y + (now ? 6 : 5)} textAnchor="middle" fontSize={now ? 17 : 14} fontWeight="600" fill={done === 1 && !now ? '#24453d' : '#fff'}>{p.day}</text></g> })}
  </svg></div>
}

export function Start() {
  const today = dayKey(Date.now()), [start, setS] = useState(today), [iv, setI] = useState(''), [h, setH] = useState(9), [w, setW] = useState('09:00'), s = useStore()
  const games = content.tracks.reduce((a, t) => a + t.lessons.reduce((b, l) => b + content.lessons[l.id].games.length, 0), 0) + content.scenes.length + content.problems.length
  return <main><section className="wall stack"><h1>Thirty days to explain anything and build it</h1><p className="lead" style={{ maxWidth: 700 }}>{Object.keys(content.lessons).length} lessons, {games.toLocaleString('en')} games, {labs.length} simulators and {content.mocks.length} timed interviews, in an order built for forward deployed engineer and AI engineer interviews.</p><Trajectory day={1} state={s} /></section>
    <form className="panel stack" onSubmit={e => { e.preventDefault(); set(() => ({ start, interview: iv, hours: h, wake: w })) }}><h2>Set your launch</h2>
      <div className="grid"><label>Day 1<input id="start-day" type="date" required value={start} onChange={e => setS(e.target.value)} /></label><label>Next interview, if you have a date<input id="interview-day" type="date" value={iv} onChange={e => setI(e.target.value)} /></label><label>Hours a day<select id="hours" value={h} onChange={e => setH(+e.target.value)}>{[4, 6, 8, 9].map(x => <option key={x} value={x}>{x} hours</option>)}</select></label><label>Start time<input id="wake" type="time" required value={w} onChange={e => setW(e.target.value)} /></label></div>
      <div><button className="main">Start day 1</button></div></form>
    <section className="grid">{[['Attempt first, read second', 'Every lesson opens with a question you try before the answer. Struggling first makes the explanation stick.'], ['Say how sure you are', 'Each answer records your confidence. Being certain and wrong is the best signal you can get, so those come back the same day.'], ['Meet it again just in time', 'Games and cards return after 2 days, then about 5, then 12. Topics are mixed on purpose, because interviews are.'], ['Say it aloud', 'Each idea has a version for a child, a client and an engineer. If you can move between them, you understand it.']].map(([a, b]) => <div key={a} className="stack tight"><h3>{a}</h3><p>{b}</p></div>)}</section></main>
}

type Block = { min: number; name: string; note?: string; links: { href: string; t: string; done: boolean }[]; key: string; rest?: boolean; extra?: boolean }
function blocks(s: State, p: DayPlan): Block[] {
  const L = (id: string) => ({ href: `#lesson-${id}`, t: content.lessons[id].title, done: lessonDone(s, id) }), G = (gid: string) => ({ href: `#game-${gid.replace('/', '-')}`, t: byGid.get(gid)!.game.title, done: !!s.games[gid] })
  const must = p.lessons.filter(l => l.must), rest = p.lessons.filter(l => !l.must), half = Math.ceil(must.length / 2), due = dueGames(s).length + dueCards(s).length
  const mock = content.mocks.find(m => m.id === p.mock), lab = labs.find(l => l.id === p.lab)
  return [
    { min: 40, name: 'Warm up from memory', note: 'Before you read anything new.', key: 'warm', links: [{ href: '#review', t: due ? `${due} reviews due` : 'No reviews due', done: !due }] },
    { min: 100, name: 'Deep block 1', key: 'deep1', links: must.slice(0, half).map(l => L(l.id)) },
    { min: 15, name: 'Break: walk, no screen', key: 'b1', links: [], rest: true },
    { min: 55, name: 'Write code', key: 'code', links: p.problems.map(G) },
    { min: 45, name: 'Lunch', key: 'b2', links: [], rest: true },
    { min: 95, name: 'Deep block 2', key: 'deep2', links: must.slice(half).map(l => L(l.id)) },
    { min: 45, name: 'Run a system', key: 'lab', links: [...(lab ? [{ href: `#lab-${lab.id}`, t: `Simulator: ${lab.title}`, done: (s.labs[lab.id]?.length ?? 0) === lab.goals.length }] : []), ...(p.scene ? [G(p.scene)] : [])] },
    { min: 15, name: 'Break: food, water, air', key: 'b3', links: [], rest: true },
    { min: 35, name: 'Tell your story aloud', key: 'story', links: p.stories.length ? p.stories.map(id => ({ href: '#studio', t: content.stories.find(x => x.id === id)!.q, done: s.stories[id]?.score !== undefined })) : [{ href: '#studio', t: 'Repeat your two weakest stories', done: false }] },
    ...(mock ? [{ min: mock.minutes + 10, name: 'Mock interview', key: 'mock', links: [{ href: `#mock-${mock.id}`, t: mock.title, done: !!s.mocks[mock.id] }] }] : [{ min: 45, name: 'Mixed set', key: 'mix', links: [{ href: '#arcade', t: 'Ten mixed games in the arcade', done: false }] }]),
    ...(rest.length ? [{ min: 70, name: 'If you still have energy', note: 'Good to know. Skip these first when time is short.', key: 'more', links: rest.map(l => L(l.id)), extra: true }] : []),
    { min: 20, name: 'Close the day', note: 'Close everything and explain today’s hardest idea aloud, then retry your confident misses.', key: 'close', links: [{ href: '#review', t: 'Confident misses', done: !confidentMisses(s).length }] },
  ]
}
export function DaySchedule({ p, live }: { p: DayPlan; live?: boolean }) {
  const s = useStore(), bs = blocks(s, p), total = bs.filter(b => !b.extra).reduce((a, b) => a + b.min, 0), k = Math.min(1.1, s.hours * 60 / total)
  let t = +s.wake.split(':')[0] * 60 + +s.wake.split(':')[1]
  return <div>{bs.map(b => { const at = `${String(Math.floor(t / 60) % 24).padStart(2, '0')}:${String(Math.round(t % 60 / 5) * 5 % 60).padStart(2, '0')}`; const m = Math.round(b.min * k / 5) * 5; t = Math.round(t / 5) * 5 + m; const key = `${p.day}:${b.key}`, on = !!s.ticks[key] || (b.links.length > 0 && b.links.every(l => l.done) && !['warm', 'close'].includes(b.key))
    return <div key={b.key} className={`line ${on || b.rest ? 'off' : ''}`}><span>{at}</span><div><h4>{b.name} <span className="mute" style={{ fontWeight: 400 }}>{m} min</span></h4>{b.note && <p className="mute">{b.note}</p>}<div className="links">{b.links.map(l => <a key={l.href + l.t} href={l.href}><i className={`dot ${l.done ? 'on' : ''}`} /><span>{l.t}</span></a>)}</div></div>{live && !b.rest ? <input type="checkbox" aria-label={`${b.name} done`} checked={on} onChange={() => tick(key)} /> : <span />}</div> })}</div>
}

export function Today() {
  const s = useStore(), day = dayNumber(s), p = plan[day - 1], today = dayKey(Date.now()), ready = readiness(s), r = rank(s.xp), log = s.log[today], cal = calibration(s), miss = confidentMisses(s)
  const left = s.interview ? daysBetween(today, s.interview) : null, days = Object.entries(s.log).filter(([, l]) => l.ms > 600_000 || l.games > 4).map(([d]) => d)
  const weak = useMemo(() => content.tracks.filter(t => t.weight >= 4).map(t => ({ t, m: mastery(s, t.id) })).sort((a, b) => a.m - b.m || b.t.weight - a.t.weight).slice(0, 5), [s])
  const next = p.lessons.filter(l => l.must && !lessonDone(s, l.id))[0] ?? p.lessons.find(l => !lessonDone(s, l.id)), behind = plan.slice(0, day - 1).flatMap(d => d.lessons.filter(l => l.must && !lessonDone(s, l.id)))
  return <main><section className="wall stack"><div className="row between" style={{ alignItems: 'end' }}><div className="stack tight"><h1>Day {day}: {p.theme}</h1><p className="mute">{daysBetween(s.start, today) < 0 ? `Launch is on ${s.start}. You can start early.` : left === null || left < 0 ? `${rankLine(r)}` : left === 0 ? 'Interview today. Read your spoken answers once, then rest.' : `${left} ${left === 1 ? 'day' : 'days'} to your interview.`}</p></div>{next && <a href={`#lesson-${next.id}`}><button className="main" tabIndex={-1}>Continue: {content.lessons[next.id].title}</button></a>}</div>
    <Trajectory day={day} state={s} onPick={d => { sessionStorage.setItem('day', String(d)); location.hash = 'plan' }} /></section>
    <div className="two"><section className="panel"><h2>Today’s flight plan</h2>{p.light && <p className="mute">A lighter day on purpose. Rest is when memory settles.</p>}<DaySchedule p={p} live /></section>
      <aside className="stack" style={{ gap: 24 }}>
        <section className="panel stack tight"><h3>Interview readiness</h3><p className="num big">{pct(ready)}</p><Meter v={ready} label="Interview readiness" /><p className="mute">How much of the first 14 days’ material you have solved and would probably still get right. It fades when reviews are overdue.</p></section>
        <section className="panel stack tight"><div className="row between"><span>Today</span><b className="num mid">{((log?.ms ?? 0) / 3_600_000).toFixed(1)} h</b></div><div className="row between"><span>Games played today</span><b className="num mid">{log?.games ?? 0}</b></div><div className="row between"><span>Days in a row</span><b className="num mid">{streak(days, today)}</b></div><div className="row between"><span>{r.name}</span><b className="num mid">{s.xp.toLocaleString('en')}</b></div>{r.next && <p className="mute">{r.left.toLocaleString('en')} points to {r.next.toLowerCase()}</p>}</section>
        {cal[2].n >= 5 && <section className="panel stack tight"><h3>How well you know what you know</h3>{['When guessing', 'When fairly sure', 'When certain'].map((n, i) => cal[i].n > 0 && <div key={n}><div className="row between"><span>{n}</span><b>{pct(cal[i].right)} right</b></div><Meter v={cal[i].right} label={n} /></div>)}<p className="mute">{cal[2].right < 0.8 ? 'You are often certain and wrong. Slow down on questions that feel easy.' : 'When you feel certain, you can trust it.'}</p>{miss.length > 0 && <a href="#review">Fix {miss.length} confident {miss.length === 1 ? 'miss' : 'misses'}</a>}</section>}
        <section className="panel stack tight"><h3>Weakest heavy topics</h3>{weak.map(({ t, m }) => <a key={t.id} href={`#track-${t.id}`} style={{ color: 'inherit', textDecoration: 'none' }}><div className="row between"><span>{t.name}</span><b className="num">{pct(m)}</b></div><Meter v={m} label={t.name} low={m < 0.3 && day > 5} /></a>)}</section>
        {behind.length > 0 && <section className="panel stack tight"><h3>{behind.length} core lessons left from earlier days</h3><p className="mute">Do not try to do them all today. Swap the two heaviest in for “If you still have energy”.</p><div className="links">{[...behind].sort((a, b) => trackOf.get(content.lessons[b.id].track)!.weight - trackOf.get(content.lessons[a.id].track)!.weight).slice(0, 4).map(l => <a key={l.id} href={`#lesson-${l.id}`}><i className={`dot ${lessonMastery(s, l.id) > 0 ? 'half' : ''}`} /><span>{content.lessons[l.id].title}</span></a>)}</div></section>}
      </aside></div></main>
}
const rankLine = (r: ReturnType<typeof rank>) => r.next ? `You are a ${r.name.toLowerCase()}. ${r.left.toLocaleString('en')} points to ${r.next.toLowerCase()}.` : `You are a ${r.name.toLowerCase()}, the highest rank.`

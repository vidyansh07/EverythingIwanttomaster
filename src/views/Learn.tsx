import { useEffect, useState } from 'react'
import { byGid, content, lessonList, trackOf, typeName } from '../content'
import { GameView } from '../games/GameView'
import { lessonDone, lessonMastery, mastery } from '../progress'
import { markRead, useStore } from '../store'
import type { Diagram as D } from '../types'
import { Md, Meter, Reveal, Tabs, pct } from '../ui'

export function Topics({ open }: { open?: string }) {
  const s = useStore(), [q, set] = useState(''), hit = (t: string) => t.toLowerCase().includes(q.trim().toLowerCase())
  if (open && trackOf.has(open)) {
    const t = trackOf.get(open)!
    return <main><p><a href="#topics">All topics</a></p><div className="stack tight"><h1>{t.name}</h1><p className="lead">{t.blurb}</p><Meter v={mastery(s, t.id)} label="Mastery" /><p className="mute">{pct(mastery(s, t.id))} mastered</p></div>
      <div className="stack tight">{t.lessons.map(l => { const L = content.lessons[l.id], m = lessonMastery(s, l.id); return <a key={l.id} href={`#lesson-${l.id}`} style={{ textDecoration: 'none', color: 'inherit' }}><div className="panel row between"><div className="stack tight" style={{ flex: '1 1 320px' }}><h3>{l.title}</h3><p className="mute">{L.minutes} minutes, {L.games.length} games{l.phase === 1 ? '' : ', after day 14'}</p></div><b className="num mid">{lessonDone(s, l.id) || m > 0 ? pct(m) : s.read[l.id] ? 'Read' : ''}</b></div></a> })}</div>
      <div><a href="#arcade" onClick={() => sessionStorage.setItem('arcade', t.id)}><button className="main" tabIndex={-1}>Practise only {t.name.toLowerCase()}</button></a></div></main>
  }
  const found = q.trim().length > 1 ? lessonList.filter(l => hit(l.lesson.title) || l.lesson.cards.some(c => hit(c.q)) || l.lesson.sections.some(x => hit(x.h) || hit(x.md))) : null
  return <main><div className="row between"><h1>Topics</h1><input id="topic-search" type="search" placeholder="Search every lesson" aria-label="Search every lesson" value={q} onChange={e => set(e.target.value)} style={{ width: 'min(100%, 320px)' }} /></div>
    {found ? <div className="stack tight"><p className="mute">{found.length} lessons mention “{q}”</p>{found.map(({ lesson, track }) => <a key={lesson.id} href={`#lesson-${lesson.id}`}>{lesson.title} <span className="mute">in {track.name}</span></a>)}</div>
      : ['Interview core', 'AI core', 'People', 'Wide map'].map(g => <section key={g} className="stack"><h2>{g}</h2><div className="grid">{content.tracks.filter(t => t.group === g).map(t => { const m = mastery(s, t.id); return <a key={t.id} href={`#track-${t.id}`} style={{ textDecoration: 'none', color: 'inherit' }}><div className="panel pick"><h3>{t.name}</h3><p className="mute">{t.blurb}</p><Meter v={m} label={`${t.name} mastery`} /><p>{t.lessons.length} lessons, {pct(m)} mastered</p></div></a> })}</div></section>)}</main>
}

const SHAPE: Record<string, string> = { actor: '#f3f4ea', service: '#cfe3d6', store: '#f3cf7a', queue: '#f2a48f', external: '#c9d8ee', compute: '#dccdea' }
export function DiagramView({ d }: { d: D }) {
  const [i, set] = useState(-1), cols = Math.max(...d.nodes.map(n => n.x)) + 1, rows = Math.max(...d.nodes.map(n => n.y)) + 1, cw = d.edges.some(e => (e.label?.length ?? 0) > 9) ? 226 : 196, rh = 112, bw = 146, bh = 62, W = cols * cw, H = rows * rh
  const c = (id: string) => { const n = d.nodes.find(n => n.id === id)!; return [n.x * cw + cw / 2, n.y * rh + rh / 2] }, on = i >= 0 ? new Set(d.steps[i].focus) : null
  const trim = (a: number[], b: number[]) => { const dx = b[0] - a[0], dy = b[1] - a[1], k = Math.min(dx ? (bw / 2 + 5) / Math.abs(dx) : 9, dy ? (bh / 2 + 5) / Math.abs(dy) : 9); return [a[0] + dx * k, a[1] + dy * k] }
  return <figure className="panel stack diagram" style={{ margin: 0 }}><figcaption><h3>{d.caption}</h3></figcaption><div className="scroll"><svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={d.caption} style={{ maxWidth: W, marginInline: 'auto', color: 'var(--ink)' }}>
    <defs><marker id="tip" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="8" markerHeight="8" orient="auto-start-reverse"><path d="M0 0 8 4 0 8z" fill="context-stroke" /></marker></defs>
    {d.edges.map((e, k) => { let a = c(e.from), b = c(e.to); if (e.from === e.to) return null; const both = d.edges.some(o => o.from === e.to && o.to === e.from), L = Math.hypot(b[0] - a[0], b[1] - a[1]), off = both ? 11 : 0, ox = -(b[1] - a[1]) / L * off, oy = (b[0] - a[0]) / L * off; const p = trim(a, b), q = trim(b, a), lit = !on || (on.has(e.from) && on.has(e.to))
      return <g key={k} opacity={lit ? 1 : 0.22}><path d={`M${p[0] + ox} ${p[1] + oy}L${q[0] + ox} ${q[1] + oy}`} stroke={lit && on ? 'var(--red)' : 'var(--mute)'} strokeWidth={lit && on ? 3 : 1.8} strokeDasharray={e.dashed ? '5 5' : undefined} markerEnd="url(#tip)" />{e.label && <text x={(p[0] + q[0]) / 2 + ox * 1.6} y={(p[1] + q[1]) / 2 + oy * 1.6 - (oy > 0 ? -12 : 6)} textAnchor="middle" fontSize="15" fill="currentColor" stroke="var(--panel)" strokeWidth="5" paintOrder="stroke">{e.label}</text>}</g> })}
    {d.nodes.map(n => { const [x, y] = c(n.id); return <g key={n.id} opacity={!on || on.has(n.id) ? 1 : 0.3}><rect x={x - bw / 2} y={y - bh / 2} width={bw} height={bh} rx={n.kind === 'actor' ? 31 : 5} fill={SHAPE[n.kind]} stroke={on?.has(n.id) ? 'var(--red)' : '#14211d55'} strokeWidth={on?.has(n.id) ? 3 : 1} /><text x={x} y={y + (n.sub ? -4 : 6)} textAnchor="middle" fontSize={n.label.length > 18 ? 13.5 : n.label.length > 14 ? 15.5 : 18} fontWeight="600" fill="#14211d">{n.label}</text>{n.sub && <text x={x} y={y + 17} textAnchor="middle" fontSize={n.sub.length > 23 ? 10.5 : n.sub.length > 18 ? 12 : 14} fill="#33443d">{n.sub}</text>}</g> })}</svg></div>
    <div className="well stack tight" aria-live="polite" style={{ minHeight: 78 }}>{i < 0 ? <p>Say what you think happens here, then step through it.</p> : <Md>{d.steps[i].say}</Md>}</div>
    <div className="row"><button disabled={i < 0} onClick={() => set(i - 1)}>Back</button>{i + 1 < d.steps.length ? <button className="main" onClick={() => set(i + 1)}>{i < 0 ? 'Step through it' : 'Next step'}</button> : <button onClick={() => set(-1)}>Start again</button>}<span className="mute">{i >= 0 && `${i + 1} of ${d.steps.length}`}</span></div></figure>
}

export function LessonPage({ id }: { id: string }) {
  const s = useStore(), l = content.lessons[id], [who, setWho] = useState<'child' | 'client' | 'engineer'>('child'), [seen, see] = useState(!!s.read[id]), [g, setG] = useState(0)
  useEffect(() => { const t = l && lessonDone(s, id) ? 0 : l?.games.findIndex(x => !s.games[`${id}/${x.id}`]); setG(Math.max(0, t ?? 0)) }, [id])
  if (!l) return <main><p>There is no lesson with that name. <a href="#topics">See all topics</a></p></main>
  const t = trackOf.get(l.track)!, ix = t.lessons.findIndex(x => x.id === id), nxt = t.lessons[ix + 1]
  return <main className="read" key={id}><header className="stack tight"><p><a href={`#track-${t.id}`}>{t.name}</a> <span className="mute">{l.minutes} minutes</span></p><h1>{l.title}</h1></header>
    <Md className="lead">{l.hook}</Md>
    <section className="panel stack"><h3>Try this before you read</h3><Md>{l.predict.q}</Md>{seen ? <Md className="well">{l.predict.a}</Md> : <div className="row"><button className="main" onClick={() => see(true)}>I have an answer. Show me</button><span className="mute">A wrong attempt still helps you remember.</span></div>}</section>
    <section className="stack"><h2>One idea, three audiences</h2><Tabs label="Audience" all={[['child', 'To a child'], ['client', 'To a client'], ['engineer', 'To an engineer']]} on={who} set={setWho} /><Md className="panel lead">{l.layers[who]}</Md></section>
    {l.diagram && <DiagramView d={l.diagram} />}
    {l.sections.map(x => <section key={x.h} className="stack"><h2>{x.h}</h2><Md>{x.md}</Md>{x.reveal && <div className="panel stack"><Md>{x.reveal.q}</Md><Reveal label="Answer it, then reveal"><Md className="well">{x.reveal.a}</Md></Reveal></div>}</section>)}
    <section className="panel stack"><h2>{l.real.name}</h2><Md>{l.real.md}</Md></section>
    {!!l.numbers?.length && <section className="stack"><h2>Numbers worth remembering</h2><div className="grid">{l.numbers.map(n => <div key={n.n + n.what} className="stack tight"><b className="num mid">{n.n}</b><Md inline>{n.what}</Md></div>)}</div></section>}
    <section className="well stack"><h2>Say this in the interview</h2><Md className="lead">{l.say}</Md></section>
    <section className="stack"><h2>Where candidates slip</h2><ul className="md">{l.traps.map(x => <li key={x}><Md inline>{x}</Md></li>)}</ul></section>
    {l.links.length > 0 && <section className="stack tight"><h3>Go to the source</h3>{l.links.map(x => <a key={x.u} href={x.u} target="_blank" rel="noreferrer">{x.t}</a>)}</section>}
    <section className="stack" id="games"><div className="row between"><h2>Now prove it</h2>{!s.read[id] && <button onClick={() => markRead(id)}>Mark as read, add {l.cards.length} cards</button>}</div>
      <div className="tabs">{l.games.map((x, i) => { const m = s.games[`${id}/${x.id}`]; return <button key={x.id} aria-pressed={i === g} onClick={() => setG(i)}><i className={`dot ${m ? m.last >= 0.8 ? 'on' : 'half' : ''}`} /> {typeName[x.type]}</button> })}</div>
      <GameView key={l.games[g].id} gid={`${id}/${l.games[g].id}`} game={byGid.get(`${id}/${l.games[g].id}`)!.game} onDone={() => markRead(id)} next={g + 1 < l.games.length ? <button className="main" onClick={() => setG(g + 1)}>Next game</button> : nxt ? <a href={`#lesson-${nxt.id}`}>Next lesson: {nxt.title}</a> : <a href="#today">Back to today</a>} /></section></main>
}

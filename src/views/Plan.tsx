import { useState } from 'react'
import { content } from '../content'
import { dayNumber, lessonDone, plan } from '../progress'
import { useStore } from '../store'
import { DaySchedule, Trajectory } from './Today'

export function Plan() {
  const s = useStore(), now = dayNumber(s), [d, set] = useState(() => { try { const x = +(sessionStorage.getItem('day') ?? 0); sessionStorage.removeItem('day'); return x || now } catch { return now } }), p = plan[d - 1]
  return <main><section className="wall stack"><h1>The 30-day plan</h1><p className="mute" style={{ maxWidth: 720 }}>Days 1 to 14 cover what interviews ask most. Days 15 to 30 add depth and the systems that make you interesting to talk to. Pick a day.</p><Trajectory day={d} state={s} onPick={set} /></section>
    <div className="two"><section className="panel stack tight"><div className="row between"><h2>Day {d}: {p.theme}</h2><span className="row"><button disabled={d === 1} onClick={() => set(d - 1)}>Previous</button><button disabled={d === 30} onClick={() => set(d + 1)}>Next</button></span></div><DaySchedule p={p} live={d <= now} /></section>
      <section className="stack tight"><h3>All 30 days</h3>{plan.map(x => { const n = x.lessons.filter(l => lessonDone(s, l.id)).length; return <button key={x.day} className="opt" aria-pressed={x.day === d} onClick={() => { set(x.day); scrollTo(0, 0) }}><span className="row between"><b>Day {x.day}{x.day === now && s.start ? ', today' : ''}</b><span className="mute">{n} of {x.lessons.length} lessons</span></span><small className="mute">{x.lessons.slice(0, 3).map(l => content.lessons[l.id].title).join('. ')}</small></button> })}</section></div></main>
}

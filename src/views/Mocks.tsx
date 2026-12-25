import { useEffect, useState } from 'react'
import { content, levelName } from '../content'
import { recordMock, useStore } from '../store'
import type { Mock } from '../types'
import { Checklist, Md, Tabs, mmss, pct, useClock } from '../ui'

const ROUND: Record<string, string> = { behavioral: 'Behavioural', 'system-design': 'System design', ai: 'AI engineering', 'fde-case': 'FDE case', 'full-stack': 'Full stack', coding: 'Coding', debugging: 'Debugging', security: 'Security' }
export function Mocks() {
  const s = useStore(), [r, set] = useState('all'), rounds = Object.keys(ROUND).filter(k => content.mocks.some(m => m.round === k))
  return <main><div className="stack tight"><h1>Interviews</h1><p className="lead" style={{ maxWidth: 720 }}>Timed rounds with follow-up questions that get harder. Answer aloud, standing up if you can, then score only what you said.</p></div>
    <Tabs label="Round" all={[['all', 'All rounds'], ...rounds.map(k => [k, ROUND[k]] as [string, string])]} on={r} set={set} />
    <div className="grid">{content.mocks.filter(m => r === 'all' || m.round === r).map(m => <a key={m.id} href={`#mock-${m.id}`} style={{ textDecoration: 'none', color: 'inherit' }}><div className="panel pick"><p className="mute">{ROUND[m.round]}, {m.minutes} minutes, {levelName[m.level].toLowerCase()}</p><h3>{m.title}</h3>{s.mocks[m.id] && <p>Last score {pct(s.mocks[m.id].score)}</p>}</div></a>)}</div></main>
}
export function MockPage({ id }: { id: string }) { const m = content.mocks.find(x => x.id === id); return m ? <Play key={id} m={m} /> : <main><p>There is no interview with that name. <a href="#interviews">See all interviews</a></p></main> }

function Play({ m }: { m: Mock }) {
  const [i, setI] = useState(-1), [phase, set] = useState<'talk' | 'score'>('talk'), [n, setN] = useState(0), [note, setNote] = useState(''), [marks, setM] = useState<boolean[][]>(m.stages.map(() => [])), [saved, save] = useState(false)
  const running = i >= 0 && i < m.stages.length && phase === 'talk', stage = useClock(running), st = m.stages[i], left = (st?.minutes ?? 0) * 60 - stage.s
  useEffect(() => { stage.reset(); setN(0); setNote(''); scrollTo(0, 0) }, [i])
  const all = m.stages.flatMap((x, k) => x.listen.map((t, j) => ({ t, ok: !!marks[k][j] }))), score = all.filter(x => x.ok).length / all.length
  if (i < 0) return <main className="read"><p><a href="#interviews">All interviews</a></p><h1>{m.title}</h1><p className="mute">{ROUND[m.round]}, {m.minutes} minutes in {m.stages.length} parts</p><Md className="lead">{m.brief}</Md><p><b>Your interviewer:</b> <Md inline>{m.interviewer}</Md></p><div className="well"><p>Close other tabs. Have paper ready. Each part has a clock that turns red when you run over. Ask for a nudge only if you would ask in the real room.</p></div><div><button className="main" onClick={() => setI(0)}>Begin the interview</button></div></main>
  if (!st) return <main className="read"><h1>Debrief: {m.title}</h1><p className="num big">{pct(score)}</p><p className="lead">{score >= 0.8 ? 'A strong round. Repeat it in a week with a new structure.' : score >= 0.55 ? 'A borderline round. The missing points below are what separates it from an offer.' : 'Not there yet. Study the strong answers, then run it again in two days.'}</p>
    {all.some(x => !x.ok) && <section className="panel stack"><h3>Points you did not say</h3><ul className="md">{all.filter(x => !x.ok).map((x, k) => <li key={k}><Md inline>{x.t}</Md></li>)}</ul></section>}<section className="stack"><h2>What the interviewer takes away</h2><Md>{m.debrief}</Md></section>
    <div className="row"><button className="main" disabled={saved} onClick={() => { recordMock(m.id, score, all.filter(x => !x.ok).map(x => x.t)); save(true) }}>{saved ? 'Saved' : 'Save this result'}</button><a href="#interviews">Back to interviews</a></div></main>
  return <main className="read"><div className="row between"><p>Part {i + 1} of {m.stages.length}</p>{phase === 'talk' && <span className={`clock ${left < 0 ? 'bad' : ''}`} role="timer">{mmss(left)}</span>}</div>
    <Md className="panel lead">{st.ask}</Md>
    {st.nudges.slice(0, n).map((x, k) => <Md key={k} className="well">{x}</Md>)}
    {phase === 'talk' ? <><label>Notes, as you would on a whiteboard<textarea value={note} onChange={e => setNote(e.target.value)} /></label><div className="row"><button className="main" onClick={() => set('score')}>I have finished this part</button>{n < st.nudges.length && <button onClick={() => setN(n + 1)}>Ask for a nudge</button>}</div></>
      : <><section className="stack"><h3>Tick only what you said out loud</h3><Checklist items={st.listen} value={marks[i]} onChange={v => setM(marks.map((x, k) => k === i ? v : x))} /></section>{note && <details><summary>Your notes</summary><p className="well" style={{ whiteSpace: 'pre-wrap' }}>{note}</p></details>}
        <details open><summary>A strong answer</summary><Md className="well">{st.strong}</Md></details><section className="stack tight"><h3>What would worry them</h3><ul className="md">{st.redflags.map(x => <li key={x}><Md inline>{x}</Md></li>)}</ul></section><div><button className="main" onClick={() => { set('talk'); setI(i + 1) }}>{i + 1 < m.stages.length ? 'Next part' : 'See the debrief'}</button></div></>}</main>
}

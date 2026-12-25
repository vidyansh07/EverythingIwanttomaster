import { useMemo, useState } from 'react'
import { content, lessonList } from '../content'
import { dayNumber, plan, shuffle } from '../progress'
import { saveStory, set, useStore, type Project } from '../store'
import type { Story } from '../types'
import { Checklist, CopyBox, Md, Reveal, Tabs, mmss, useClock } from '../ui'

const words = (t: string) => t.trim() ? t.trim().split(/\s+/).length : 0
function Talk({ seconds }: { seconds: number }) { const [on, set] = useState(false), c = useClock(on); return <div className="row"><span className={`clock ${c.s > seconds ? 'bad' : ''}`} role="timer">{mmss(seconds - c.s)}</span><button onClick={() => set(!on)}>{on ? 'Pause' : 'Say it aloud'}</button><button className="plain" onClick={() => { c.reset(); set(false) }}>Reset</button></div> }

function StoryCard({ q }: { q: Story }) {
  const s = useStore(), mine = s.stories[q.id], [t, setT] = useState(mine?.text ?? ''), [c, setC] = useState<boolean[]>([]), [ok, setOk] = useState(false)
  return <article className="panel stack"><h2>{q.q}</h2><p><b>What it really tests:</b> <Md inline>{q.tests}</Md></p><ol className="md">{q.structure.map(x => <li key={x}>{x}</li>)}</ol>
    <label>Your answer, from your own experience<textarea value={t} style={{ minHeight: 190 }} onChange={e => { setT(e.target.value); saveStory(q.id, e.target.value) }} /></label>
    <p className="mute">{words(t)} words, about {mmss(words(t) / 145 * 60)} when spoken. Saved as you type. {!/\d/.test(t) && words(t) > 30 && <b>There is no number in it yet. </b>}{words(t) > 30 && (t.match(/\bwe\b/gi)?.length ?? 0) > (t.match(/\bI\b/g)?.length ?? 0) && <b>You say “we” more than “I”. Make your own part clear.</b>}</p>
    <Talk seconds={120} />
    <h4>After saying it, tick what you covered</h4><Checklist items={q.structure} value={c} onChange={v => { setC(v); setOk(false) }} /><div className="row"><button className="main" onClick={() => { saveStory(q.id, t, q.structure.filter((_, i) => c[i]).length / q.structure.length); setOk(true) }}>Save this attempt</button><span role="status" className="good">{ok && 'Saved'}</span></div>
    <Reveal label="Show a weak and a strong answer"><div className="stack"><div className="result no"><b>Weak</b><Md>{q.weak}</Md></div><div className="result ok"><b>Strong</b><Md>{q.strong}</Md></div><p className="mute">Copy the structure, never the facts.</p></div></Reveal>
    <div><h4>They will ask next</h4><ul className="md">{q.followups.map(x => <li key={x}>{x}</li>)}</ul></div></article>
}
function Questions() {
  const s = useStore(), today = plan[dayNumber(s) - 1].stories, groups = [...new Set(content.stories.map(q => q.group))], first = content.stories.find(q => q.id === (today.find(x => s.stories[x]?.score === undefined) ?? today[0])) ?? content.stories[0], [id, setId] = useState(first?.id), q = content.stories.find(x => x.id === id)
  if (!q) return <p>No questions are loaded.</p>
  return <div className="two" style={{ gridTemplateColumns: undefined }}><StoryCard key={q.id} q={q} /><div className="stack">{groups.map(g => <details key={g} open={g === q.group}><summary>{g}</summary><div className="stack tight">{content.stories.filter(x => x.group === g).map(x => <button key={x.id} className="opt" aria-pressed={x.id === id} onClick={() => { setId(x.id); scrollTo(0, 0) }}><span className="row" style={{ flexWrap: 'nowrap', alignItems: 'baseline' }}><i className={`dot ${s.stories[x.id]?.score !== undefined ? 'on' : s.stories[x.id]?.text ? 'half' : ''}`} />{x.q}</span></button>)}</div></details>)}</div></div>
}

const FIELDS: [string, string, string][] = [
  ['who', 'Who had the problem, and what did it cost them?', 'Support staff spent three hours a day copying orders between two systems'],
  ['hard', 'What made it hard?', 'The old system had no API and could not be changed'],
  ['built', 'What did you build? One plain sentence', 'A planner agent that splits the job, workers that run in parallel, and a verifier that checks each result'],
  ['choice', 'What did you decide, and what did you reject?', 'I chose separate verifier agents over one long prompt, because the author of a mistake rarely sees it'],
  ['failed', 'What went wrong on the way?', 'Workers overwrote each other’s files, so I gave each one its own list of files'],
  ['result', 'What changed? Use a number you can defend', 'Three hours a day became twenty minutes'],
  ['proof', 'How do you know?', 'We timed ten working days before and after'],
  ['next', 'What would you do differently?', 'Write the checks before the prompts'],
]
const line = (t = '') => { const x = t.trim().replace(/[.\s]+$/, ''); return x ? x[0].toUpperCase() + x.slice(1) + '.' : '' }
const join = (...x: (string | false | undefined)[]) => x.filter(Boolean).join(' ')
function Projects() {
  const s = useStore(), [id, setId] = useState(s.projects[0]?.id ?? ''), p = s.projects.find(x => x.id === id), [v, setV] = useState<'short' | 'long' | 'client'>('short'), [sure, setSure] = useState(false)
  const add = (name: string) => { const n: Project = { id: `p${Date.now()}`, name }; set(x => ({ projects: [...x.projects, n] })); setId(n.id) }, edit = (k: string, t: string) => set(x => ({ projects: x.projects.map(y => y.id === id ? { ...y, [k]: t } : y) }))
  if (!p) return <div className="panel stack"><h2>Build a project story once, tell it three ways</h2><p>Answer eight questions about something you made. You get a 30-second, a two-minute and a client version to edit and rehearse.</p><div className="row"><button className="main" onClick={() => add('My multi-agent harness')}>Start with your multi-agent harness</button><button onClick={() => add('New project')}>Another project</button></div></div>
  const text = { short: join(line(p.who), line(p.built), line(p.result)), long: join(line(p.who), p.hard && `The hard part: ${line(p.hard)}`, line(p.built), line(p.choice), p.failed && `It did not work first time. ${line(p.failed)}`, line(p.result), line(p.proof), p.next && `If I did it again: ${line(p.next)}`), client: join(line(p.who), line(p.result), line(p.proof), p.built && `How it works: ${line(p.built)}`) }[v]
  const gaps = FIELDS.filter(([k]) => !p[k]?.trim())
  return <div className="two"><section className="panel stack"><div className="row between"><select aria-label="Project" value={id} onChange={e => setId(e.target.value)}>{s.projects.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select><button onClick={() => add('New project')}>Add a project</button></div><label>Name<input id="p-name" value={p.name} onChange={e => edit('name', e.target.value)} /></label>
    {FIELDS.map(([k, q, ex]) => <label key={k}>{q}<textarea id={`p-${k}`} style={{ minHeight: 74 }} value={p[k] ?? ''} placeholder={`Example: ${ex}`} onChange={e => edit(k, e.target.value)} /></label>)}
    <div className="row">{sure ? <><button className="lamp" onClick={() => { set(x => ({ projects: x.projects.filter(y => y.id !== id) })); setId(s.projects.find(y => y.id !== id)?.id ?? ''); setSure(false) }}>Delete “{p.name}”</button><button onClick={() => setSure(false)}>Keep it</button></> : <button className="plain" onClick={() => setSure(true)}>Delete this project</button>}</div></section>
    <aside className="panel stack"><h3>Your story</h3><Tabs label="Version" all={[['short', '30 seconds'], ['long', 'Two minutes'], ['client', 'For a client']]} on={v} set={setV} /><p className="lead">{text || 'Fill in the questions and the story appears here.'}</p>{text && <p className="mute">{words(text)} words, about {mmss(words(text) / 145 * 60)}</p>}<Talk seconds={v === 'long' ? 120 : 30} />
      {gaps.length > 0 && <div className="well"><h4>Still missing</h4><ul className="md">{gaps.map(([k, q]) => <li key={k}>{q}</li>)}</ul></div>}{p.result && !/\d/.test(p.result) && <p className="bad">The result has no number. An interviewer will ask for one.</p>}{text && <CopyBox text={text} label="Copy this version" />}</aside></div>
}
const PITCH: [string, string][] = [['Problem', 'What hurts today, for whom, and how often? Use their words.'], ['Cost', 'What does it cost them each month in money, time or risk?'], ['Idea', 'What will you do about it, in one sentence without jargon?'], ['Proof', 'Why should they believe you? A result, a demo or a small test.'], ['Risk', 'What is their biggest worry, and how do you reduce it?'], ['Ask', 'What exactly do you want them to agree to, and by when?']]
function Pitch() {
  const s = useStore(), get = (k: string) => s.stories[`pitch-${k}`]?.text ?? '', text = PITCH.map(([k]) => line(get(k))).filter(Boolean).join(' ')
  return <div className="two"><section className="panel stack"><h2>Pitch an idea in 60 seconds</h2>{PITCH.map(([k, q]) => <label key={k}>{k}<span className="mute" style={{ fontWeight: 400 }}>{q}</span><textarea id={`pitch-${k}`} style={{ minHeight: 70 }} value={get(k)} onChange={e => saveStory(`pitch-${k}`, e.target.value)} /></label>)}</section><aside className="panel stack"><h3>Read it aloud</h3><p className="lead">{text || 'Your pitch builds up here as you write.'}</p>{text && <p className="mute">{words(text)} words. Aim for about 150.</p>}<Talk seconds={60} />{text && <CopyBox text={text} label="Copy the pitch" />}<p><a href="#lesson-story-pitch">How to structure a pitch</a></p></aside></div>
}
function Anything() {
  const deck = useMemo(() => shuffle(lessonList), []), [i, setI] = useState(0), who = (['child', 'client', 'engineer'] as const)[i % 3], [open, setO] = useState(false), l = deck[i % deck.length].lesson
  return <article className="panel stack" style={{ maxWidth: 860 }}><p className="mute">{deck[i % deck.length].track.name}</p><h2>{l.title}</h2><p className="lead">You have 60 seconds. Explain it to {who === 'child' ? 'a ten-year-old' : who === 'client' ? 'a client who is paying for it' : 'a senior engineer who will push back'}.</p><Talk key={i} seconds={60} />
    {open ? <div className="stack"><Md className="well lead">{l.layers[who]}</Md><p className="mute">Did you use a word your listener would not know? Did you say why it matters?</p></div> : <div><button onClick={() => setO(true)}>Compare with one good version</button></div>}<div className="row"><button className="main" onClick={() => { setI(i + 1); setO(false) }}>Another idea</button><a href={`#lesson-${l.id}`}>Open the lesson</a></div></article>
}
export function Studio() {
  const [t, set] = useState<'q' | 'p' | 'i' | 'x' | 'c'>('q'), s = useStore()
  return <main><div className="stack tight"><h1>Story studio</h1><p className="lead">Prepare what you will say, then say it until it sounds like you.</p></div><Tabs label="Studio section" all={[['q', 'Interview questions'], ['p', 'My projects'], ['i', 'Pitch an idea'], ['x', 'Explain anything'], ['c', 'Client conversations']]} on={t} set={set} />
    {t === 'q' ? <Questions /> : t === 'p' ? <Projects /> : t === 'i' ? <Pitch /> : t === 'x' ? <Anything /> : <div className="grid">{content.scenes.filter(x => x.kind === 'client').map(x => <a key={x.id} href={`#game-client-${x.id}`} style={{ textDecoration: 'none', color: 'inherit' }}><div className="panel pick"><div className="row"><i className={`dot ${s.games[`client/${x.id}`] ? 'on' : ''}`} /><span className="mute">{x.role}</span></div><h3>{x.title}</h3><Md className="mute">{x.prompt}</Md></div></a>)}</div>}</main>
}

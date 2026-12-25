import { useState } from 'react'
import { labs } from '../labs'
import { trackOf } from '../content'
import { useStore, winLab } from '../store'
import { Md, Reveal } from '../ui'

export function Labs() {
  const s = useStore()
  return <main><div className="stack tight"><h1>Labs</h1><p className="lead" style={{ maxWidth: 700 }}>Small working models of real systems. Break them, then reach the goals.</p></div><div className="grid">{labs.map(l => <a key={l.id} href={`#lab-${l.id}`} style={{ textDecoration: 'none', color: 'inherit' }}><div className="panel pick"><h3>{l.title}</h3><p>{l.blurb}</p><p className="mute">{trackOf.get(l.track)?.name}, {s.labs[l.id]?.length ?? 0} of {l.goals.length} goals</p></div></a>)}</div></main>
}
export function LabPage({ id }: { id: string }) {
  const s = useStore(), l = labs.find(x => x.id === id), [note, setNote] = useState('')
  if (!l) return <main><p>There is no lab with that name. <a href="#labs">See all labs</a></p></main>
  const won = s.labs[id] ?? [], win = (g: string) => { if (l.goals.some(x => x.id === g) && !won.includes(g)) { winLab(id, g); setNote(`Goal reached: ${l.goals.find(x => x.id === g)!.text}`); setTimeout(() => setNote(''), 4500) } }
  return <main><header className="stack tight"><p><a href="#labs">All labs</a></p><h1>{l.title}</h1><p className="lead" style={{ maxWidth: 760 }}>{l.blurb}</p></header>
    <section className="well stack tight"><h3>Goals</h3><ul style={{ listStyle: 'none', padding: 0, margin: 0 }} className="stack tight">{l.goals.map(g => <li key={g.id} className="row" style={{ flexWrap: 'nowrap', alignItems: 'baseline' }}><i className={`dot ${won.includes(g.id) ? 'on' : ''}`} /><span>{g.text}</span></li>)}</ul></section>
    <l.View win={win} won={won} />
    <section className="stack read"><h2>What this shows</h2><Md>{l.teach}</Md></section><section className="panel stack"><h3>An interviewer asks</h3><Md>{l.ask}</Md><Reveal label="Answer aloud, then compare"><Md className="well">{l.answer}</Md></Reveal></section>
    {note && <div className="toast" role="status">{note}</div>}</main>
}

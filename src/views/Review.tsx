import { useState } from 'react'
import { confidentMisses, dueCards, dueGames, mix } from '../progress'
import { recordCard, useStore } from '../store'
import { Md } from '../ui'
import { Session, type Run } from './Arcade'

function Cards({ done }: { done: () => void }) {
  const s = useStore(), [deck, setDeck] = useState(() => dueCards(s).slice(0, 30)), [i, setI] = useState(0), [open, setO] = useState(false), c = deck[i]
  if (!c) return <main className="read"><section className="panel stack"><h1>Cards done</h1><p className="lead">You went through {deck.length} cards.</p><div><button className="main" onClick={done}>Back to review</button></div></section></main>
  const rate = (score: number) => { recordCard(c.cid, score); if (score < 0.5 && deck.filter(x => x.cid === c.cid).length < 3) setDeck([...deck, c]); setI(i + 1); setO(false) }
  return <main className="read"><div className="row between"><p>{i + 1} of {deck.length}</p><button onClick={done}>Stop</button></div><section className="panel stack" style={{ minHeight: 280 }}><p className="mute">{c.title}</p><Md className="lead">{c.q}</Md>{open ? <><Md className="well lead">{c.a}</Md><div className="row"><button onClick={() => rate(0)}>Forgot</button><button onClick={() => rate(0.6)}>Partly</button><button className="main" autoFocus onClick={() => rate(1)}>Knew it</button></div></> : <div><button className="main" autoFocus onClick={() => setO(true)}>Say your answer, then show it</button></div>}</section></main>
}
export function Review() {
  const s = useStore(), [run, go] = useState<Run | 'cards' | null>(null), g = dueGames(s), c = dueCards(s), m = confidentMisses(s)
  if (run === 'cards') return <Cards done={() => go(null)} />
  if (run) return <Session run={run} onExit={() => go(null)} />
  return <main><div className="stack tight"><h1>Review</h1><p className="lead" style={{ maxWidth: 700 }}>Bringing an idea back just as it starts to fade is the strongest study habit there is. Do this first each day.</p></div>
    <div className="grid"><section className="panel stack"><p className="num big">{c.length}</p><h3>Cards due</h3><p className="mute">Short questions from lessons you have read. Answer aloud before you look.</p><div><button className="main" disabled={!c.length} onClick={() => go('cards')}>Review {Math.min(30, c.length)} cards</button></div></section>
      <section className="panel stack"><p className="num big">{g.length}</p><h3>Games due</h3><p className="mute">Games you have played that are ready to come back, misses first.</p><div><button className="main" disabled={!g.length} onClick={() => go({ title: 'Due games', gids: g.slice(0, 12).map(e => e.gid) })}>Replay {Math.min(12, g.length)} games</button></div></section>
      <section className="panel stack"><p className="num big">{m.length}</p><h3>Confident misses</h3><p className="mute">You were certain and it was wrong. Correcting these moves you fastest.</p><div><button className="main" disabled={!m.length} onClick={() => go({ title: 'Confident misses', gids: m.map(e => e.gid) })}>Fix them</button></div></section></div>
    {!g.length && !c.length && <p>Nothing is due. Start <a href="#today">today’s plan</a>, or <button className="plain" onClick={() => go({ title: 'Mixed ten', gids: mix(s, 10) })}>play ten mixed games</button></p>}</main>
}

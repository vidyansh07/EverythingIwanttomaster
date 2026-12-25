import { Component, useEffect, useState, type ReactNode } from 'react'
import { saved, useStore } from './store'
import { dueCards, dueGames } from './progress'
import { Start, Today } from './views/Today'
import { Plan } from './views/Plan'
import { LessonPage, Topics } from './views/Learn'
import { Arcade, One } from './views/Arcade'
import { LabPage, Labs } from './views/Labs'
import { MockPage, Mocks } from './views/Mocks'
import { Studio } from './views/Studio'
import { Review } from './views/Review'
import { Logbook } from './views/Logbook'

const NAV = [['today', 'Today'], ['plan', 'Plan'], ['topics', 'Topics'], ['arcade', 'Arcade'], ['labs', 'Labs'], ['interviews', 'Interviews'], ['studio', 'Story studio'], ['review', 'Review'], ['logbook', 'Logbook']]
const OWNER: Record<string, string> = { lesson: 'topics', track: 'topics', lab: 'labs', mock: 'interviews', game: 'arcade' }

class Guard extends Component<{ children: ReactNode }, { e?: Error }> {
  state: { e?: Error } = {}
  static getDerivedStateFromError(e: Error) { return { e } }
  render() { return this.state.e ? <main><div className="panel stack"><h2>This page hit an error</h2><p>Your progress is safe. The message was: {this.state.e.message}</p><p><a href="#today" onClick={() => this.setState({ e: undefined })}>Back to today</a></p></div></main> : this.props.children }
}
export function App() {
  const [hash, set] = useState(location.hash.slice(1)), s = useStore()
  useEffect(() => { const f = () => { set(location.hash.slice(1)); scrollTo(0, 0) }; addEventListener('hashchange', f); return () => removeEventListener('hashchange', f) }, [])
  const at = hash || 'today', cut = at.indexOf('-'), kind = cut < 0 ? at : at.slice(0, cut), id = cut < 0 ? '' : at.slice(cut + 1), due = dueGames(s).length + dueCards(s).length
  const view = !s.start && at === 'today' ? <Start /> : kind === 'lesson' ? <LessonPage id={id} /> : kind === 'track' ? <Topics open={id} /> : kind === 'lab' ? <LabPage id={id} /> : kind === 'mock' ? <MockPage id={id} /> : kind === 'game' ? <One slug={id} />
    : ({ plan: <Plan />, topics: <Topics />, arcade: <Arcade />, labs: <Labs />, interviews: <Mocks />, studio: <Studio />, review: <Review />, logbook: <Logbook /> } as Record<string, ReactNode>)[at] ?? <Today />
  const cur = OWNER[kind] ?? at
  useEffect(() => { document.querySelector('.bar [aria-current]')?.scrollIntoView({ block: 'nearest', inline: 'center' }) }, [cur])
  return <><header className="bar"><nav aria-label="Main">{NAV.map(([k, n]) => <a key={k} href={`#${k}`} aria-current={cur === k ? 'page' : undefined}>{n}{k === 'review' && due > 0 && <b>{due}</b>}</a>)}</nav></header>
    {!saved && <div className="result no" role="alert">This browser is not letting the app save. Progress will be lost when you close this page.</div>}
    <Guard key={at}>{view}</Guard></>
}

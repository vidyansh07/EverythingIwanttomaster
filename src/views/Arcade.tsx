import { useMemo, useState } from 'react'
import { byGid, content, entries, levelName, trackOf, typeName, type Entry } from '../content'
import { GameView } from '../games/GameView'
import { confidentMisses, mix, shuffle } from '../progress'
import { useStore } from '../store'
import type { GameType } from '../types'
import { mmss, useClock } from '../ui'

export type Run = { title: string; gids: string[]; lives?: number; seconds?: number; pass?: number }
export function Session({ run, onExit }: { run: Run; onExit: () => void }) {
  const [i, setI] = useState(0), [sc, setSc] = useState<number[]>([]), [over, end] = useState(false), clock = useClock(!!run.seconds && !over), left = (run.seconds ?? 0) - clock.s, lost = sc.filter(x => x < 0.8).length
  const e = byGid.get(run.gids[i]), out = over || !e, won = sc.filter(x => x >= 0.8).length
  if (out) return <main><section className="panel stack"><h1>{run.title}</h1><p className="num big">{won} of {sc.length}</p><p className="lead">{run.pass ? won / run.gids.length >= run.pass ? 'Passed. You can defend this topic in an interview.' : `Not passed. You need ${Math.ceil(run.pass * run.gids.length)} of ${run.gids.length}. Review the misses, then come back tomorrow.` : run.lives && lost >= run.lives ? `Out of lives after ${sc.length} games.` : 'Set complete.'}</p>
    {sc.some(x => x < 0.8) && <div className="stack tight"><h3>Go back to</h3>{run.gids.slice(0, sc.length).map((g, k) => sc[k] < 0.8 && <a key={g + k} href={byGid.get(g)!.lesson ? `#lesson-${byGid.get(g)!.lesson}` : `#game-${g.replace('/', '-')}`}>{byGid.get(g)!.game.title}</a>)}</div>}<div><button className="main" onClick={onExit}>Done</button></div></section></main>
  return <main className="read"><div className="row between"><div className="row"><h2>{run.title}</h2><span className="mute">{run.gids.length > 60 ? `Game ${i + 1}` : `${i + 1} of ${run.gids.length}`}</span></div><div className="row">{!!run.lives && <b>{Math.max(0, run.lives - lost)} lives left</b>}{!!run.seconds && <span className={`clock ${left < 30 ? 'bad' : ''}`} role="timer">{left > 0 ? mmss(left) : 'Last game'}</span>}<button onClick={() => end(true)}>Stop</button></div></div>
    <p className="mute">{trackOf.get(e!.track)?.name}{e!.lesson && `, ${content.lessons[e!.lesson].title}`}</p>
    <GameView key={i} gid={e!.gid} game={e!.game} onDone={x => setSc([...sc, x])} next={<button className="main" autoFocus onClick={() => { if ((run.lives && lost >= run.lives) || (run.seconds && left <= 0)) end(true); else setI(i + 1) }}>Next</button>} /></main>
}

export function One({ slug }: { slug: string }) {
  const e = entries.find(x => x.gid.replace('/', '-') === slug)
  return <main className="read"><p><a href="#today">Today</a> <a href="#arcade" style={{ marginInlineStart: 12 }}>Arcade</a></p>{e ? <GameView gid={e.gid} game={e.game} next={<a href="#today">Back to today</a>} /> : <p>There is no game with that name.</p>}</main>
}

export function Arcade() {
  const s = useStore(), [run, go] = useState<Run | null>(null), [track, setT] = useState(() => { try { const t = sessionStorage.getItem('arcade') ?? ''; sessionStorage.removeItem('arcade'); return t } catch { return '' } }), [type, setY] = useState<GameType | ''>(''), [lvl, setL] = useState(0), [st, setSt] = useState(''), [n, setN] = useState(24)
  const list = useMemo(() => entries.filter(e => (!track || e.track === track) && (!type || e.game.type === type) && (!lvl || e.game.level === lvl) && (!st || (st === 'new' ? !s.games[e.gid] : s.games[e.gid] && s.games[e.gid].last < 0.8))), [track, type, lvl, st, s])
  if (run) return <Session run={run} onExit={() => go(null)} />
  const quick = (e: Entry) => ['choice', 'sort', 'match', 'fill', 'bug', 'output', 'order', 'estimate'].includes(e.game.type), miss = confidentMisses(s)
  const final = (t: string) => shuffle(entries.filter(e => e.track === t && e.game.type !== 'explain' && e.game.type !== 'code').sort((a, b) => b.game.level - a.game.level).slice(0, 20)).slice(0, 10).map(e => e.gid)
  const modes: { t: string; d: string; run: () => Run; off?: boolean }[] = [
    { t: 'Mixed ten', d: 'Ten games from everything you have met, weakest first, never the same topic twice in a row.', run: () => ({ title: 'Mixed ten', gids: mix(s, 10) }) },
    { t: 'Three lives', d: 'Hard and brutal games only. Three misses end the run. How far can you get?', run: () => ({ title: 'Three lives', gids: shuffle(entries.filter(e => e.game.level >= 4 && e.game.type !== 'explain' && e.game.type !== 'code')).map(e => e.gid), lives: 3 }) },
    { t: 'Eight-minute sprint', d: 'Quick formats against the clock. Practises deciding before you feel ready.', run: () => ({ title: 'Eight-minute sprint', gids: shuffle(entries.filter(quick)).map(e => e.gid), seconds: 480 }) },
    { t: 'Confident misses', d: miss.length ? `${miss.length} answers you were certain about and got wrong.` : 'Nothing here yet. Answers you were certain about but got wrong collect here.', run: () => ({ title: 'Confident misses', gids: miss.map(e => e.gid) }), off: !miss.length },
    { t: 'Incident night', d: 'Five production incidents in a row. You are on call.', run: () => ({ title: 'Incident night', gids: shuffle(entries.filter(e => e.kind === 'incident' || (e.game.type === 'sim' && ['reliability', 'databases', 'caching', 'async-systems', 'security'].includes(e.track)))).slice(0, 5).map(e => e.gid) }) },
    { t: 'Client day', d: 'Four difficult conversations: discovery, objections, a broken demo.', run: () => ({ title: 'Client day', gids: shuffle(entries.filter(e => e.kind === 'client' || (e.game.type === 'sim' && ['fde', 'storytelling'].includes(e.track)))).slice(0, 4).map(e => e.gid) }) },
  ]
  return <main><div className="stack tight"><h1>Arcade</h1><p className="lead">{entries.length.toLocaleString('en')} games. You have solved {entries.filter(e => (s.games[e.gid]?.best ?? 0) >= 0.8).length}.</p></div>
    <section className="grid">{modes.map(m => <button key={m.t} className="pick panel" disabled={m.off} onClick={() => { scrollTo(0, 0); go(m.run()) }}><h3>{m.t}</h3><span>{m.d}</span></button>)}</section>
    <section className="stack"><h2>Every game</h2><div className="row"><select id="f-track" aria-label="Topic" value={track} onChange={e => { setT(e.target.value); setN(24) }}><option value="">All topics</option>{content.tracks.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}</select><select id="f-type" aria-label="Game type" value={type} onChange={e => { setY(e.target.value as GameType); setN(24) }}><option value="">All types</option>{Object.entries(typeName).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select><select id="f-level" aria-label="Difficulty" value={lvl} onChange={e => { setL(+e.target.value); setN(24) }}><option value={0}>Any difficulty</option>{[1, 2, 3, 4, 5].map(x => <option key={x} value={x}>{levelName[x]}</option>)}</select><select id="f-state" aria-label="Status" value={st} onChange={e => { setSt(e.target.value); setN(24) }}><option value="">Any status</option><option value="new">Not played</option><option value="weak">Missed last time</option></select>
      {track && <button className="lamp" onClick={() => { scrollTo(0, 0); go({ title: `${trackOf.get(track)!.name} final`, gids: final(track), pass: 0.8 }) }}>Take the {trackOf.get(track)!.name} final</button>}{list.length > 1 && <button onClick={() => { scrollTo(0, 0); go({ title: 'Your selection', gids: shuffle(list).slice(0, 10).map(e => e.gid) }) }}>Play ten of these</button>}</div>
      <p className="mute">{list.length} games match</p><div className="grid">{list.slice(0, n).map(e => <a key={e.gid} href={`#game-${e.gid.replace('/', '-')}`} style={{ textDecoration: 'none', color: 'inherit' }}><div className="panel pick"><div className="row"><i className={`dot ${s.games[e.gid] ? s.games[e.gid].last >= 0.8 ? 'on' : 'half' : ''}`} /><span className="mute">{typeName[e.game.type]}, {levelName[e.game.level].toLowerCase()}</span></div><h4>{e.game.title}</h4><small className="mute">{trackOf.get(e.track)?.name}</small></div></a>)}</div>{list.length > n && <div><button onClick={() => setN(n + 48)}>Show more</button></div>}</section></main>
}

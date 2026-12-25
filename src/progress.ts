import { content, entries, cards, lessonList, type Entry } from './content'
import { labs } from './labs'
import { dayKey, daysBetween, hold, makePlan, type DayPlan } from './schedule'
import type { State } from './store'

const mocksByRound = (() => { // rotate the rounds so that consecutive mocks differ
  const g = new Map<string, string[]>(); content.mocks.forEach(m => g.set(m.round, [...(g.get(m.round) ?? []), m.id]))
  const order = ['behavioral', 'system-design', 'ai', 'fde-case', 'full-stack', 'coding', 'debugging', 'security'], out: string[] = []
  while ([...g.values()].some(v => v.length)) for (const r of order) { const x = g.get(r)?.shift(); if (x) out.push(x) }
  return out
})()
const scenes = (() => { const c = content.scenes.filter(s => s.kind === 'client'), i = content.scenes.filter(s => s.kind === 'incident'), out: string[] = []; for (let n = 0; n < Math.max(c.length, i.length); n++) { if (c[n]) out.push(`client/${c[n].id}`); if (i[n]) out.push(`incident/${i[n].id}`) } return out })()
const problems = [...content.problems].sort((a, b) => a.level - b.level).map(p => `problem/${p.id}`)
export const plan: DayPlan[] = makePlan({ tracks: content.tracks, problems, mocks: mocksByRound, labs: labs.map(l => l.id), stories: content.stories.map(s => s.id), scenes })

export const dayNumber = (s: State, now = Date.now()) => s.start ? Math.min(30, Math.max(1, daysBetween(s.start, dayKey(now)) + 1)) : 1
export const lessonGames = (id: string) => entries.filter(e => e.lesson === id)
const gamesIn = new Map<string, Entry[]>(); entries.forEach(e => gamesIn.set(e.track, [...(gamesIn.get(e.track) ?? []), e]))
export const mastery = (s: State, track: string, now = Date.now()) => { const g = gamesIn.get(track) ?? []; return g.length ? g.reduce((a, e) => a + hold(s.games[e.gid], now), 0) / g.length : 0 }
export const lessonMastery = (s: State, id: string, now = Date.now()) => { const g = content.lessons[id].games; return g.reduce((a, x) => a + hold(s.games[`${id}/${x.id}`], now), 0) / g.length }
export const lessonDone = (s: State, id: string) => content.lessons[id].games.every(g => s.games[`${id}/${g.id}`])
/** Interview readiness: mastery of the first-14-days material, weighted by how often the track comes up. */
export function readiness(s: State, now = Date.now()) {
  let a = 0, w = 0
  for (const { lesson, track, phase } of lessonList) if (phase === 1) { a += track.weight * lessonMastery(s, lesson.id, now); w += track.weight }
  return w ? a / w : 0
}
export const dueGames = (s: State, now = Date.now()) => entries.filter(e => s.games[e.gid] && s.games[e.gid].due <= now).sort((a, b) => Number(!!s.games[b.gid].miss) - Number(!!s.games[a.gid].miss) || s.games[a.gid].due - s.games[b.gid].due)
export const confidentMisses = (s: State) => entries.filter(e => s.games[e.gid]?.miss)
export const dueCards = (s: State, now = Date.now()) => cards.filter(c => s.cards[c.cid] ? s.cards[c.cid].due <= now : s.read[c.lesson])
export function calibration(s: State) {
  return [0, 1, 2].map(k => { const m = Object.values(s.games).filter(x => x.sure === k); return { n: m.length, right: m.length ? m.filter(x => x.last >= 0.8).length / m.length : 0 } })
}
const maxXp = entries.reduce((a, e) => a + e.game.level * 20, 0) + lessonList.length * 15
const RANKS: [number, string][] = [[0, 'Trainee'], [0.03, 'Console operator'], [0.1, 'Systems engineer'], [0.22, 'Flight controller'], [0.4, 'Lead controller'], [0.6, 'Flight director'], [0.85, 'Mission director']]
export function rank(xp: number) { const i = RANKS.findLastIndex(([f]) => xp >= f * maxXp), next = RANKS[i + 1]; return { name: RANKS[i][1], next: next?.[1], left: next ? Math.ceil(next[0] * maxXp - xp) : 0 } }
export const shuffle = <T,>(xs: T[]) => { const a = [...xs]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]] } return a }
/** Interleaved practice: due items first, then weak or unseen ones, never two from one track in a row when avoidable. */
export function mix(s: State, n: number, pool = entries.filter(e => !['explain', 'code'].includes(e.game.type) && (!e.lesson || s.read[e.lesson] || s.games[e.gid]))) {
  const now = Date.now(), base = pool.length >= n ? pool : [...pool, ...entries.filter(e => e.kind === 'lesson' && !['explain', 'code'].includes(e.game.type) && !pool.includes(e))]
  const pick = shuffle(base).sort((a, b) => hold(s.games[a.gid], now) - hold(s.games[b.gid], now) + (s.games[b.gid]?.miss ? 1 : 0) - (s.games[a.gid]?.miss ? 1 : 0)).slice(0, n)
  const out: Entry[] = []; while (pick.length) { const i = pick.findIndex(e => e.track !== out.at(-1)?.track); out.push(...pick.splice(i < 0 ? 0 : i, 1)) }
  return out.map(e => e.gid)
}

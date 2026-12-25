// Pure functions: spaced repetition, mastery and the 30-day plan. Tested in tests/schedule.test.ts.
import type { Track } from './types'

export const DAY = 86_400_000
export type Mem = { n: number; best: number; last: number; at: number; due: number; ivl: number; ease: number; sure?: number; miss?: boolean }
export type Sure = 0 | 1 | 2 // guessing, fairly sure, certain

/** SM-2 in spirit, capped at 12 days because the whole plan lasts 30. A confident miss comes back the same day. */
export function remember(m: Mem | undefined, score: number, now: number, sure?: Sure): Mem {
  const prev = m ?? { n: 0, best: 0, last: 0, at: 0, due: 0, ivl: 0, ease: 2.3 }
  const good = score >= 0.8
  let { ivl, ease } = prev
  if (good) {
    ease = Math.min(2.8, ease + (sure === 2 ? 0.1 : sure === 0 ? -0.15 : 0))
    ivl = ivl < 1 ? (sure === 0 ? 1 : 2) : Math.min(12, ivl * ease)
  } else { ease = Math.max(1.4, ease - 0.25); ivl = 0 }
  const wait = good ? ivl * DAY : score >= 0.5 ? DAY : sure === 2 ? 20 * 60_000 : 6 * 3_600_000
  return { n: prev.n + 1, best: Math.max(prev.best, score), last: score, at: now, due: now + wait, ivl, ease, sure, miss: !good && sure === 2 }
}

/** Chance-like estimate that it would still go well today: the last score, fading once the review is overdue. */
export function hold(m: Mem | undefined, now: number): number {
  if (!m) return 0
  const over = Math.max(0, now - m.due) / DAY
  return m.last * 2 ** (-over / (2 * Math.max(1, m.ivl)))
}

export const dayKey = (t: number | Date) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }
export const fromKey = (k: string) => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d) }
/** Calendar days between two date keys, safe across daylight saving. */
export const daysBetween = (a: string, b: string) => { const u = (k: string) => { const [y, m, d] = k.split('-').map(Number); return Date.UTC(y, m - 1, d) }; return Math.round((u(b) - u(a)) / DAY) }

export function streak(days: string[], today: string): number {
  const s = new Set(days); let n = 0, d = fromKey(today)
  if (!s.has(today)) d.setDate(d.getDate() - 1)
  while (s.has(dayKey(d))) { n++; d.setDate(d.getDate() - 1) }
  return n
}

export type DayPlan = { day: number; theme: string; light: boolean; lessons: { id: string; must: boolean }[]; problems: string[]; mock?: string; lab?: string; stories: string[]; scene?: string }
export type PlanInput = { tracks: Track[]; problems: string[]; mocks: string[]; labs: string[]; stories: string[]; scenes: string[] }

const LIGHT = new Set([7, 14, 21, 28])
const spread = <T,>(xs: T[], days: number[], w: (d: number) => number) => {
  const total = days.reduce((a, d) => a + w(d), 0), out = new Map<number, T[]>()
  let acc = 0, i = 0
  for (const d of days) { acc += w(d); const end = d === days.at(-1) ? xs.length : Math.round(xs.length * acc / total); out.set(d, xs.slice(i, end)); i = end }
  return out
}
export function makePlan(p: PlanInput): DayPlan[] {
  const days = Array.from({ length: 30 }, (_, i) => i + 1), first = days.slice(0, 14), rest = days.slice(14)
  const queue = (phase: number) => p.tracks.flatMap(t => { const ls = t.lessons.filter(l => l.phase === phase); return ls.map((l, i) => ({ id: l.id, w: t.weight, k: (i + 0.5) / ls.length * (1.2 - 0.06 * t.weight) })) }).sort((a, b) => a.k - b.k)
  const w = (d: number) => LIGHT.has(d) ? 0.5 : 1
  const a = spread(queue(1), first, w), b = spread(queue(2), rest, w)
  const problems = spread(p.problems, days, () => 1), stories = spread(p.stories, days.slice(0, 20), () => 1)
  const mockDays = [...days.filter(d => d >= 3 && d <= 14), ...rest.filter(d => d % 2 === 0), ...rest.filter(d => d % 2)].slice(0, p.mocks.length)
  return days.map(d => {
    const ls = [...(a.get(d) ?? b.get(d) ?? [])], must = new Set([...ls].sort((x, y) => y.w - x.w).slice(0, Math.ceil(ls.length * 0.6)).map(l => l.id))
    const mi = mockDays.indexOf(d)
    return {
      day: d, light: LIGHT.has(d), theme: d === 1 ? 'Launch' : d <= 7 ? 'Interview core, first pass' : d <= 14 ? 'Interview core, under pressure' : d <= 23 ? 'Depth and the wide map' : 'Full rehearsals',
      lessons: ls.map(l => ({ id: l.id, must: must.has(l.id) })), problems: problems.get(d) ?? [], stories: stories.get(d) ?? [],
      mock: mi >= 0 ? p.mocks[mi] : undefined, lab: p.labs[d - 1], scene: p.scenes[d - 1],
    }
  })
}

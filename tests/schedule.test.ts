import { describe, expect, it } from 'vitest'
import { DAY, dayKey, daysBetween, fromKey, hold, makePlan, remember, streak } from '../src/schedule'

const t0 = new Date(2026, 11, 25, 10).getTime()
describe('memory', () => {
  it('grows the gap after each success and caps it', () => { let m = remember(undefined, 1, t0, 1), last = 0; for (let i = 0; i < 8; i++) { expect(m.ivl).toBeGreaterThanOrEqual(last); last = m.ivl; m = remember(m, 1, m.due, 1) } expect(m.ivl).toBe(12) })
  it('brings a confident miss back the same day, sooner than an unsure one', () => { const sure = remember(undefined, 0, t0, 2), unsure = remember(undefined, 0, t0, 0); expect(sure.miss).toBe(true); expect(sure.due).toBeLessThan(unsure.due); expect(unsure.miss).toBe(false) })
  it('clears the confident miss after success', () => expect(remember(remember(undefined, 0, t0, 2), 1, t0 + DAY, 1).miss).toBe(false))
  it('fades only when overdue', () => { const m = remember(undefined, 1, t0, 1); expect(hold(m, m.due)).toBe(1); expect(hold(m, m.due + 4 * DAY)).toBeCloseTo(0.5) })
})
describe('dates', () => {
  it('counts calendar days', () => { expect(daysBetween('2026-12-25', '2027-01-03')).toBe(9); expect(daysBetween('2026-03-28', '2026-03-30')).toBe(2); expect(dayKey(fromKey('2026-02-01'))).toBe('2026-02-01') })
  it('keeps a streak alive until the end of the next day', () => { expect(streak(['2026-12-23', '2026-12-24'], '2026-12-25')).toBe(2); expect(streak(['2026-12-22'], '2026-12-25')).toBe(0) })
})
describe('plan', () => {
  const tracks = ['a', 'b', 'c'].map((id, k) => ({ id, name: id, blurb: '', group: '', weight: 5 - k, lessons: Array.from({ length: 50 }, (_, i) => ({ id: `${id}${i}`, title: '', phase: i < 30 ? 1 : 2 })) }))
  const seq = (p: string, n: number) => Array.from({ length: n }, (_, i) => p + i), plan = makePlan({ tracks, problems: seq('p', 36), mocks: seq('m', 23), labs: seq('l', 20), stories: seq('s', 36), scenes: seq('c', 20) })
  it('places every item exactly once', () => { const ls = plan.flatMap(d => d.lessons.map(l => l.id)); expect(ls.length).toBe(150); expect(new Set(ls).size).toBe(150); expect(plan.flatMap(d => d.problems).length).toBe(36); expect(plan.flatMap(d => d.stories).length).toBe(36); expect(new Set(plan.map(d => d.mock).filter(Boolean)).size).toBe(23) })
  it('finishes the interview core by day 14', () => expect(plan.slice(14).flatMap(d => d.lessons).every(l => +l.id.slice(1) >= 30)).toBe(true))
  it('keeps each track in order', () => { const a = plan.flatMap(d => d.lessons.map(l => l.id)).filter(x => x[0] === 'a').map(x => +x.slice(1)); expect(a).toEqual([...a].sort((x, y) => x - y)) })
  it('makes day 7 lighter and starts mocks on day 3', () => { expect(plan[6].lessons.length).toBeLessThan(plan[5].lessons.length); expect(plan[1].mock).toBeUndefined(); expect(plan[2].mock).toBe('m0') })
})

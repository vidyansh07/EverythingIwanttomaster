import { useSyncExternalStore } from 'react'
import { dayKey, remember, type Mem, type Sure } from './schedule'
import { byGid } from './content'

export type Project = { id: string; name: string; [field: string]: string }
export type State = {
  v: 1; start: string; interview: string; hours: number; wake: string
  read: Record<string, number>; games: Record<string, Mem>; cards: Record<string, Mem>; labs: Record<string, string[]>
  mocks: Record<string, { at: number; score: number; weak: string[] }>; stories: Record<string, { text: string; score?: number; at: number }>; projects: Project[]
  ticks: Record<string, true>; log: Record<string, { ms: number; xp: number; games: number }>; xp: number; exported?: number
}
const KEY = 'flight-plan-v1'
const fresh = (): State => ({ v: 1, start: '', interview: '', hours: 9, wake: '09:00', read: {}, games: {}, cards: {}, labs: {}, mocks: {}, stories: {}, projects: [], ticks: {}, log: {}, xp: 0 })

/** Accepts only what looks like our own backup, field by field, so that a bad paste cannot break the app. */
export function parseBackup(text: string): State | null {
  try {
    const d = JSON.parse(text); if (!d || d.v !== 1) return null
    const base = fresh() as unknown as Record<string, unknown>
    for (const k of Object.keys(base)) { const b = base[k], x = d[k]; if (x !== undefined && x !== null && typeof x === typeof b && Array.isArray(x) === Array.isArray(b)) base[k] = x }
    if (typeof d.exported === 'number') base.exported = d.exported
    return base as unknown as State
  } catch { return null }
}
export let saved = true
const boot = (): State => { try { return parseBackup(localStorage.getItem(KEY) ?? '') ?? fresh() } catch { saved = false; return fresh() } }
let state = boot()
const subs = new Set<() => void>()
const emit = () => subs.forEach(f => f())
export const get = () => state
export function set(fn: (s: State) => Partial<State>) {
  state = { ...state, ...fn(state) }
  try { localStorage.setItem(KEY, JSON.stringify(state)); saved = true } catch { saved = false }
  emit()
}
addEventListener('storage', e => { if (e.key === KEY && e.newValue) { const s = parseBackup(e.newValue); if (s) { state = s; emit() } } })
export const useStore = () => useSyncExternalStore(f => { subs.add(f); return () => subs.delete(f) }, get)
export const replaceAll = (s: State) => set(() => s)
export const reset = () => set(() => ({ ...fresh(), exported: undefined }))

const bump = (s: State, d: Partial<{ ms: number; xp: number; games: number }>) => {
  const k = dayKey(Date.now()), o = s.log[k] ?? { ms: 0, xp: 0, games: 0 }
  return { log: { ...s.log, [k]: { ms: o.ms + (d.ms ?? 0), xp: o.xp + (d.xp ?? 0), games: o.games + (d.games ?? 0) } }, xp: s.xp + (d.xp ?? 0) }
}
/** Points reward improvement, then a small amount for retrieval practice when a review is due. */
export function points(prev: Mem | undefined, score: number, level: number, now: number) {
  const gain = Math.max(0, score - (prev?.best ?? 0)) * level * 20
  return Math.round(gain + (prev && now >= prev.due && score >= 0.8 ? level * 5 : 0))
}
export function recordGame(gid: string, score: number, sure?: Sure) {
  const now = Date.now(), prev = state.games[gid]
  if (prev && now - prev.at < 600_000) return -1 // the answer was just on screen: practice, not evidence
  const xp = points(prev, score, byGid.get(gid)?.game.level ?? 1, now)
  set(s => ({ games: { ...s.games, [gid]: remember(s.games[gid], score, now, sure) }, ...bump(s, { xp, games: 1 }) }))
  return xp
}
export const recordCard = (cid: string, score: number) => set(s => ({ cards: { ...s.cards, [cid]: remember(s.cards[cid], score, Date.now()) }, ...bump(s, { xp: score >= 0.8 ? 3 : 1 }) }))
export const markRead = (id: string) => set(s => s.read[id] ? {} : { read: { ...s.read, [id]: Date.now() }, ...bump(s, { xp: 15 }) })
export const winLab = (lab: string, goal: string) => set(s => s.labs[lab]?.includes(goal) ? {} : { labs: { ...s.labs, [lab]: [...(s.labs[lab] ?? []), goal] }, ...bump(s, { xp: 40 }) })
export const recordMock = (id: string, score: number, weak: string[]) => set(s => ({ mocks: { ...s.mocks, [id]: { at: Date.now(), score, weak } }, ...bump(s, { xp: Math.round(60 + 140 * score) }) }))
export const saveStory = (id: string, text: string, score?: number) => set(s => ({ stories: { ...s.stories, [id]: { text, score: score ?? s.stories[id]?.score, at: Date.now() } }, ...(score !== undefined ? bump(s, { xp: 20 }) : {}) }))
export const tick = (k: string) => set(s => { const t = { ...s.ticks }; if (t[k]) delete t[k]; else t[k] = true; return { ticks: t } })

// Study time counts only while the page is visible and was used in the last two minutes.
let active = Date.now()
for (const e of ['pointerdown', 'keydown', 'scroll']) addEventListener(e, () => { active = Date.now() }, { passive: true, capture: true })
setInterval(() => { if (document.visibilityState === 'visible' && Date.now() - active < 120_000 && state.start) set(s => bump(s, { ms: 15_000 })) }, 15_000)

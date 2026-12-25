import data from './generated/content.json'
import type { Game, GameType, Lesson, Track } from './types'

export const content = data
export type Entry = { gid: string; game: Game; track: string; lesson?: string; kind: 'lesson' | 'client' | 'incident' | 'problem' }

export const entries: Entry[] = [
  ...content.tracks.flatMap(t => t.lessons.flatMap(l => content.lessons[l.id].games.map((game): Entry => ({ gid: `${l.id}/${game.id}`, game, track: t.id, lesson: l.id, kind: 'lesson' })))),
  ...content.scenes.map((s): Entry => ({ gid: `${s.kind}/${s.id}`, game: s, track: s.kind === 'client' ? 'fde' : 'reliability', kind: s.kind })),
  ...content.problems.map((p): Entry => ({ gid: `problem/${p.id}`, game: p, track: 'dsa', kind: 'problem' })),
]
export const byGid = new Map(entries.map(e => [e.gid, e]))
export const trackOf = new Map<string, Track>(content.tracks.map(t => [t.id, t]))
export const lessonList: { lesson: Lesson; track: Track; phase: number }[] = content.tracks.flatMap(t => t.lessons.map(l => ({ lesson: content.lessons[l.id], track: t, phase: l.phase })))
export const cards = lessonList.flatMap(({ lesson }) => lesson.cards.map((c, i) => ({ cid: `${lesson.id}#${i}`, lesson: lesson.id, title: lesson.title, ...c })))

export const typeName: Record<GameType, string> = {
  choice: 'Judgement call', fill: 'Fill the blanks', match: 'Match pairs', order: 'Put in order', sort: 'Sort the evidence', bug: 'Bug hunt', output: 'Predict the output',
  estimate: 'Estimate', trace: 'Step through it', sim: 'Live scenario', design: 'Build within budget', code: 'Write the code', explain: 'Say it aloud',
}
export const levelName = ['', 'Warm-up', 'Basic', 'Solid', 'Hard', 'Brutal']

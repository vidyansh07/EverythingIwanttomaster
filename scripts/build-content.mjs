// Turns content/*.yaml into one JSON file the app bundles. Broken files are skipped with a warning; `npm test` is the strict check.
import fs from 'node:fs'
import path from 'node:path'
import { Lesson, Mock, Scenes, Problems, Stories } from './schema.mjs'
import { c, read, files, root, syllabus } from './load.mjs'
let bad = 0
const ok = (S, f) => { try { const r = S.safeParse(read(f)); if (r.success) return r.data; bad++; console.warn('skipped', path.relative(root, f), r.error.issues[0].path.join('.'), r.error.issues[0].message) } catch (e) { bad++; console.warn('skipped', path.relative(root, f), e.message.split('\n')[0]) } }
const all = (S, d) => files(c(d)).map(f => ok(S, f)).filter(Boolean)
const syl = syllabus(), lessons = Object.fromEntries(all(Lesson, 'lessons').map(l => [l.id, l]))
const out = {
  tracks: syl.tracks.map(t => ({ ...t, lessons: t.lessons.filter(l => lessons[l.id]) })).filter(t => t.lessons.length),
  lessons, mocks: all(Mock, 'mocks'), scenes: all(Scenes, 'scenes').flatMap(s => s.items.map(i => ({ ...i, kind: s.kind }))),
  problems: all(Problems, 'problems').flatMap(p => p.items.map(i => ({ ...i, pattern: p.pattern }))), stories: all(Stories, 'stories').flat(),
}
fs.mkdirSync(path.join(root, 'src/generated'), { recursive: true })
fs.writeFileSync(path.join(root, 'src/generated/content.json'), JSON.stringify(out))
const games = Object.values(lessons).reduce((a, l) => a + l.games.length, 0) + out.scenes.length + out.problems.length
console.log(`${Object.keys(lessons).length} lessons, ${games} games, ${out.mocks.length} mocks, ${out.stories.length} story prompts, ${bad} skipped`)

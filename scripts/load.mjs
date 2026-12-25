import fs from 'node:fs'
import path from 'node:path'
import { parse } from 'yaml'
export const root = path.resolve(import.meta.dirname, '..')
export const c = (...p) => path.join(root, 'content', ...p)
export const read = f => parse(fs.readFileSync(f, 'utf8'))
export const files = d => fs.existsSync(d) ? fs.readdirSync(d, { recursive: true }).map(String).filter(f => f.endsWith('.yaml')).sort().map(f => path.join(d, f)) : []
export const syllabus = () => { const s = read(c('syllabus.yaml')); return { tracks: s.tracks.map(t => ({ ...t, lessons: t.lessons.map(l => { const [slug, title, p] = l.split(' | '); return { id: slug, title, phase: +p } }) })) } }

// node scripts/validate.mjs [path fragment ...]   Checks shape, then actually runs every answer that can be run.
import { spawnSync } from 'node:child_process'
import vm from 'node:vm'
import fs from 'node:fs'
import path from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import { Lesson, Mock, Scenes, Problems, Stories, Syllabus } from './schema.mjs'
import { c, read, files, root, syllabus } from './load.mjs'

const only = process.argv.slice(2).filter(a => !a.startsWith('--'))
const complete = process.argv.includes('--complete')
const errs = [], warns = []
let where = ''
const err = m => errs.push(`${where}: ${m}`), warn = m => warns.push(`${where}: ${m}`)
const norm = s => String(s).trim().replace(/\r/g, '').replace(/[ \t]+$/gm, '')
const canon = (v, un) => { v = JSON.parse(JSON.stringify(v ?? null)); return un && Array.isArray(v) ? v.map(x => JSON.stringify(Array.isArray(x) ? [...x].sort() : x)).sort() : v }

function run(lang, code) {
  const r = lang === 'python' ? spawnSync('python3', ['-I', '-c', code], { encoding: 'utf8', timeout: 8000 }) : spawnSync('node', ['-e', code], { encoding: 'utf8', timeout: 8000 })
  return r.status === 0 ? { out: r.stdout } : { err: (r.stderr || String(r.error)).slice(-300) }
}
export function checkGame(g) {
  const w = where; where = `${w} › ${g.id} (${g.type})`
  if (g.type === 'choice') {
    const ok = g.options.filter(o => o.ok)
    if (!ok.length) err('no option has ok: true')
    if (ok.length === g.options.length) err('every option is correct')
    if (ok.length > 1 && !/all|every|which .*(are|two|three)|select|pick/i.test(g.prompt)) warn('several correct options, but the prompt does not say so')
    if (ok.length === 1) { const L = o => o.t.length, m = Math.max(...g.options.filter(o => !o.ok).map(L)); if (L(ok[0]) > 1.5 * m && L(ok[0]) > 60) warn('correct option is far longer than the others, which gives it away') }
    if (/\boption [A-G1-7]\b|\b(first|second|third|last) option\b/i.test(g.why + g.options.map(o => o.why).join())) err('refers to option positions, but options are shuffled')
  }
  if (g.type === 'fill') {
    const n = [...g.text.matchAll(/___(\d+)___/g)].map(m => +m[1]), u = [...new Set(n)].sort((a, b) => a - b)
    if (!isDeepStrictEqual(u, g.blanks.map((_, i) => i + 1))) err(`text uses blanks ${u}, but blanks has ${g.blanks.length} entries (use ___1___, ___2___ ...)`)
    if (g.bank?.some(b => g.blanks.flat().includes(b))) err('bank must hold wrong answers only; the right ones are added automatically')
  }
  if (g.type === 'match') { const r = [...g.pairs.map(p => p.r), ...(g.decoys ?? [])]; if (new Set(r).size !== r.length || new Set(g.pairs.map(p => p.l)).size !== g.pairs.length) err('duplicate sides') }
  if (g.type === 'order' && new Set(g.items).size !== g.items.length) err('duplicate items')
  if (g.type === 'sort') { if (g.items.some(i => i.b >= g.buckets.length)) err('bucket index out of range'); g.buckets.forEach((b, i) => g.items.some(x => x.b === i) || err(`bucket "${b}" is empty`)) }
  if (g.type === 'bug') { const n = g.code.split('\n').filter(l => l.trim() === g.bug.trim()).length; if (n !== 1) err(`bug text must equal exactly one whole line of code (found ${n})`); if (/#.*\b(bug|wrong|fixme)\b|\/\/.*\b(bug|wrong|fixme)\b/i.test(g.code)) err('a comment in the code gives the bug away') }
  if (g.type === 'output') { const r = run(g.lang, g.code); if (r.err) err('code fails: ' + r.err); else if (norm(r.out) !== norm(g.answer)) err(`answer is ${JSON.stringify(g.answer)} but the code prints ${JSON.stringify(norm(r.out))}`) }
  if (g.type === 'estimate') { let v; try { v = vm.runInNewContext(g.calc, { Math }, { timeout: 500 }) } catch (e) { err('calc fails: ' + e.message) } if (typeof v === 'number' && Math.abs(v - g.answer) > Math.abs(v) * 0.03) err(`calc gives ${v}, answer says ${g.answer}`) }
  if (g.type === 'trace') g.steps.forEach((s, i) => { if (s.options && !s.a.every(a => s.options.includes(a))) err(`step ${i + 1}: the answer is not one of the options`); if (!s.options && s.a[0].length > 40) err(`step ${i + 1}: typed answers must be short; add options`) })
  if (g.type === 'sim') {
    const ids = new Set(g.meters.map(m => m.id)), seen = new Set(), ends = new Set(), q = [g.start]
    while (q.length) { const k = q.pop(); if (seen.has(k)) continue; seen.add(k); const n = g.nodes[k]; if (!n) { err(`missing node "${k}"`); continue } if (n.end) ends.add(n.end); else n.choices.forEach(ch => { q.push(ch.to); Object.keys(ch.fx ?? {}).forEach(f => ids.has(f) || err(`unknown meter "${f}"`)) }) }
    Object.keys(g.nodes).forEach(k => seen.has(k) || err(`node "${k}" is unreachable`))
    if (!ends.has('win')) err('no winning ending can be reached'); if (!ends.has('fail') && !ends.has('partial')) err('no losing ending can be reached')
  }
  if (g.type === 'design') {
    const cost = Object.fromEntries(g.parts.map(p => [p.id, p.cost])), sum = g.model.reduce((a, m) => a + (cost[m] ?? NaN), 0)
    if (!(sum <= g.budget)) err(`model costs ${sum}, budget is ${g.budget}`)
    for (const k of g.checks) { [...(k.all ?? []), ...(k.any ?? []), ...(k.none ?? [])].forEach(p => p in cost || err(`check "${k.label}" names unknown part ${p}`))
      if (!((k.all ?? []).every(p => g.model.includes(p)) && (!k.any || k.any.some(p => g.model.includes(p))) && !(k.none ?? []).some(p => g.model.includes(p)))) err(`model fails its own check "${k.label}"`) }
    if (g.parts.reduce((a, p) => a + p.cost, 0) <= g.budget && !g.checks.some(k => k.none?.length)) err('buying everything wins, so there is no decision to make')
  }
  if (g.type === 'code') {
    try { const f = vm.runInNewContext(`${g.solution}\n;${g.fn}`, { console }, { timeout: 2000 })
      g.tests.forEach((t, i) => { let v; try { v = f(...structuredClone(t.in)) } catch (e) { return err(`solution throws on test ${i + 1}: ${e.message}`) } if (!isDeepStrictEqual(canon(v, g.unordered), canon(t.out, g.unordered))) err(`solution fails test ${i + 1}: got ${JSON.stringify(v)?.slice(0, 120)}, expected ${JSON.stringify(t.out).slice(0, 120)}`) })
    } catch (e) { err('solution does not load: ' + e.message) }
    try { const f = vm.runInNewContext(`${g.starter}\n;${g.fn}`, {}, { timeout: 500 }); if (typeof f !== 'function') err('starter does not define ' + g.fn); else { let pass = 0; g.tests.forEach(t => { try { if (isDeepStrictEqual(canon(f(...structuredClone(t.in)), g.unordered), canon(t.out, g.unordered))) pass++ } catch {} }); if (pass === g.tests.length) err('the starter already passes every test') } } catch (e) { err('starter does not load: ' + e.message) }
    const py = `import json\n${g.python}\n_t=json.loads(${JSON.stringify(JSON.stringify(g.tests))})\nprint("\\n@@"+json.dumps([${g.fn}(*t["in"]) for t in _t]))`
    const r = run('python', py)
    if (r.err) err('python solution fails (it must define the same function name): ' + r.err)
    else { const v = JSON.parse(r.out.split('@@').pop()); v.forEach((x, i) => isDeepStrictEqual(canon(x, g.unordered), canon(g.tests[i].out, g.unordered)) || err(`python fails test ${i + 1}: got ${JSON.stringify(x)?.slice(0, 120)}`)) }
  }
  where = w
}
const shape = (S, d) => { const r = S.safeParse(d); if (r.success) return true; r.error.issues.slice(0, 8).forEach(i => err(`${i.path.join('.')}: ${i.message}${i.errors ? ' ' + JSON.stringify(i.errors.map(e => e[0]?.message)).slice(0, 160) : ''}`)); return false }
const uniq = (list, what) => { const s = new Set(); list.forEach(x => s.has(x) ? err(`duplicate ${what} "${x}"`) : s.add(x)) }

where = 'syllabus'; shape(Syllabus, read(c('syllabus.yaml')))
const syl = syllabus(), known = new Map(syl.tracks.flatMap(t => t.lessons.map(l => [`${t.id}/${l.id}`, l])))
uniq([...known.keys()].map(k => k.split('/')[1]), 'lesson id')
const stats = { lessons: 0, games: {}, levels: {} }
const count = g => { stats.games[g.type] = (stats.games[g.type] ?? 0) + 1; stats.levels[g.level] = (stats.levels[g.level] ?? 0) + 1 }
const pick = d => files(c(d)).filter(f => !only.length || only.some(o => f.includes(o)))
const load = f => { where = path.relative(root, f).replace('content/', ''); try { return read(f) } catch (e) { err('YAML: ' + e.message.split('\n').slice(0, 4).join(' ')) } }

for (const f of pick('lessons')) {
  const d = load(f); if (!d || !shape(Lesson, d)) continue
  const key = path.relative(c('lessons'), f).replace('.yaml', '')
  if (!known.has(key)) err('not in the syllabus'); if (`${d.track}/${d.id}` !== key) err('id or track does not match the file path')
  stats.lessons++; uniq(d.games.map(g => g.id), 'game id'); d.games.forEach(g => { count(g); checkGame(g) })
  if (new Set(d.games.map(g => g.type)).size < 4) err('needs at least 4 different game types')
  if (d.games.filter(g => g.level >= 4).length < Math.ceil(d.games.length / 2)) err('at least half of the games must be level 4 or 5')
  const words = d.sections.map(s => s.md).join(' ').split(/\s+/).length; if (words < 450) err(`sections hold ${words} words; at least 450 needed`)
  if (d.diagram) { const g = d.diagram, ids = new Set(g.nodes.map(n => n.id)); uniq(g.nodes.map(n => `${n.x},${n.y}`), 'diagram cell'); g.edges.forEach(e => (ids.has(e.from) && ids.has(e.to)) || err(`edge ${e.from}→${e.to} names an unknown node`)); g.steps.forEach(s => s.focus.forEach(x => ids.has(x) || err(`diagram step names unknown node ${x}`))) }
}
for (const f of pick('mocks')) { const d = load(f); if (d && shape(Mock, d)) { const s = d.stages.reduce((a, x) => a + x.minutes, 0); if (Math.abs(s - d.minutes) > 5) err(`stages add to ${s} minutes, not ${d.minutes}`) } }
for (const f of pick('scenes')) { const d = load(f); if (d && shape(Scenes, d)) { uniq(d.items.map(i => i.id), 'id'); d.items.forEach(g => { count(g); checkGame(g) }) } }
for (const f of pick('problems')) { const d = load(f); if (d && shape(Problems, d)) { uniq(d.items.map(i => i.id), 'id'); d.items.forEach(g => { count(g); checkGame(g) }) } }
for (const f of pick('stories')) { const d = load(f); if (d) shape(Stories, d) }
if (complete) { where = 'syllabus'; for (const k of known.keys()) if (!fs.existsSync(c('lessons', k + '.yaml'))) err(`${k} has not been written`) }

warns.forEach(w => console.log('warn  ' + w)); errs.forEach(e => console.log('ERROR ' + e))
console.log(`${stats.lessons} lessons, ${Object.values(stats.games).reduce((a, b) => a + b, 0)} games`, JSON.stringify(stats.games), 'levels', JSON.stringify(stats.levels))
console.log(errs.length ? `${errs.length} errors` : 'OK'); process.exit(errs.length ? 1 : 0)

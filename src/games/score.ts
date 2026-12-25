import type { Design, SimNode } from '../types'

const clean = (s: string) => s.trim().replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/\s+/g, ' ')
/** Exact text first; then ignores case, spaces and trailing punctuation, so that a correct answer is not lost to typing. */
export function same(input: string, accepted: string[]) {
  const loose = (s: string) => clean(s).toLowerCase().replace(/\s*([^\p{L}\p{N}\s])\s*/gu, '$1').replace(/(?<=.)[.;]$/, '')
  return !!input.trim() && accepted.some(a => clean(a) === clean(input) || loose(a) === loose(input))
}
export const sameOutput = (input: string, answer: string) => { const n = (s: string) => s.trim().split('\n').map(l => l.trim()).join('\n'); return n(input) === n(answer) }
/** Reads 1.2e9, 1,200,000, 40k, 3.5M, 2B, 1T. Plain "m" is million; units are given on screen. */
export function parseNumber(s: string) {
  const m = s.trim().replace(/[,_\s]/g, '').match(/^([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)([kmbgt])?$/i)
  return m ? parseFloat(m[1]) * ({ k: 1e3, m: 1e6, b: 1e9, g: 1e9, t: 1e12 }[m[2]?.toLowerCase() ?? ''] ?? 1) : NaN
}
export function near(v: number, answer: number, within: number) {
  if (!Number.isFinite(v)) return false
  if (answer === 0 || Math.sign(v) !== Math.sign(answer)) return v === answer
  const r = v / answer; return r <= within * 1.001 && r >= 1 / within / 1.001
}
export function judgeDesign(g: Design, on: string[]) {
  const has = (x: string) => on.includes(x), cost = g.parts.filter(p => has(p.id)).reduce((a, p) => a + p.cost, 0)
  const checks = g.checks.map(c => ({ ...c, pass: (c.all ?? []).every(has) && (!c.any || c.any.some(has)) && !(c.none ?? []).some(has) }))
  const over = cost > g.budget
  return { cost, over, checks, score: over || !on.length ? 0 : checks.filter(c => c.pass).length / checks.length }
}
/** Fraction of positions that sit next to the right neighbour, so one misplaced item does not zero the score. */
export function orderScore(got: number[]) { if (got.every((x, i) => x === i)) return 1; let n = 0; for (let i = 1; i < got.length; i++) if (got[i] === got[i - 1] + 1) n++; return Math.min(0.75, n / (got.length - 1)) }
export const simScore = (end: SimNode['end']) => end === 'win' ? 1 : end === 'partial' ? 0.6 : 0.2
export const canon = (v: unknown, unordered?: boolean): string => { const x = JSON.parse(JSON.stringify(v ?? null)); return JSON.stringify(unordered && Array.isArray(x) ? x.map(y => JSON.stringify(Array.isArray(y) ? [...y].sort() : y)).sort() : x, (_k, o) => o && typeof o === 'object' && !Array.isArray(o) ? Object.fromEntries(Object.entries(o).sort(([a], [b]) => a < b ? -1 : 1)) : o) }

// The content contract. Every lesson, game, mock, scene and problem must satisfy this file.
import { z } from 'zod'

const md = z.string().min(1)
const slug = z.string().regex(/^[a-z0-9-]+$/)
const base = {
  id: slug,
  title: z.string().min(3).max(80),
  level: z.number().int().min(1).max(5),
  prompt: md,
  why: md,
  hint: md.optional(),
}
const lang = z.enum(['python', 'javascript', 'typescript', 'sql', 'bash', 'yaml', 'json', 'go', 'c', 'cpp', 'rust', 'solidity', 'dockerfile', 'http', 'nginx', 'lua', 'text', 'hcl', 'java'])

const choice = z.strictObject({ ...base, type: z.literal('choice'), code: z.string().optional(), lang: lang.optional(),
  options: z.array(z.strictObject({ t: md, ok: z.boolean().optional(), why: md })).min(3).max(7) })
const fill = z.strictObject({ ...base, type: z.literal('fill'), lang: lang.optional(), text: md,
  blanks: z.array(z.array(z.string().min(1)).min(1)).min(1).max(10), bank: z.array(z.string()).optional() })
const match = z.strictObject({ ...base, type: z.literal('match'),
  pairs: z.array(z.strictObject({ l: md, r: md })).min(4).max(8), decoys: z.array(z.string()).max(3).optional() })
const order = z.strictObject({ ...base, type: z.literal('order'), items: z.array(md).min(4).max(10) })
const sort = z.strictObject({ ...base, type: z.literal('sort'), buckets: z.array(z.string()).min(2).max(5),
  items: z.array(z.strictObject({ t: md, b: z.number().int().min(0), why: md.optional() })).min(5).max(14) })
const bug = z.strictObject({ ...base, type: z.literal('bug'), lang, code: md, bug: z.string().min(1), fix: md })
const output = z.strictObject({ ...base, type: z.literal('output'), lang: z.enum(['python', 'javascript']), code: md, answer: z.string().min(1).max(200) })
const estimate = z.strictObject({ ...base, type: z.literal('estimate'), calc: z.string(), answer: z.number(), unit: z.string(),
  within: z.number().min(1).max(10), steps: z.array(md).min(2).max(8) })
const trace = z.strictObject({ ...base, type: z.literal('trace'), setup: md,
  steps: z.array(z.strictObject({ q: md, a: z.array(z.string()).min(1), options: z.array(z.string()).optional(), why: md })).min(3).max(10) })
const sim = z.strictObject({ ...base, type: z.literal('sim'), role: z.string(),
  meters: z.array(z.strictObject({ id: slug, label: z.string(), start: z.number().min(0).max(100) })).min(1).max(4),
  start: z.string(),
  nodes: z.record(z.string(), z.union([
    z.strictObject({ text: md, choices: z.array(z.strictObject({ t: md, to: z.string(), fx: z.record(z.string(), z.number()).optional(), say: md })).min(2).max(5) }),
    z.strictObject({ text: md, end: z.enum(['win', 'partial', 'fail']) }),
  ])) })
const design = z.strictObject({ ...base, type: z.literal('design'), budget: z.number(), unit: z.string(),
  needs: z.array(md).min(3).max(8),
  parts: z.array(z.strictObject({ id: slug, name: z.string(), cost: z.number().min(0), note: z.string() })).min(6).max(16),
  checks: z.array(z.strictObject({ label: z.string(), all: z.array(z.string()).optional(), any: z.array(z.string()).optional(), none: z.array(z.string()).optional(), why: md })).min(3).max(9),
  model: z.array(z.string()).min(2) })
const code = z.strictObject({ ...base, type: z.literal('code'), fn: z.string(), starter: md,
  tests: z.array(z.strictObject({ in: z.array(z.any()), out: z.any() })).min(4).max(14),
  unordered: z.boolean().optional(),
  solution: md, python: md, hints: z.array(md).min(2).max(5), complexity: z.string(), say: md })
const explain = z.strictObject({ ...base, type: z.literal('explain'), audience: z.string(), seconds: z.number().int().min(30).max(600),
  rubric: z.array(md).min(3).max(9), model: md })

export const Game = z.discriminatedUnion('type', [choice, fill, match, order, sort, bug, output, estimate, trace, sim, design, code, explain])

export const Diagram = z.strictObject({
  caption: z.string(),
  nodes: z.array(z.strictObject({ id: slug, label: z.string().max(22), sub: z.string().max(30).optional(), x: z.number().int().min(0).max(4), y: z.number().int().min(0).max(5),
    kind: z.enum(['actor', 'service', 'store', 'queue', 'external', 'compute']) })).min(3).max(12),
  edges: z.array(z.strictObject({ from: slug, to: slug, label: z.string().max(22).optional(), dashed: z.boolean().optional() })).min(2).max(18),
  steps: z.array(z.strictObject({ focus: z.array(slug).min(1), say: md })).min(3).max(9),
})

export const Lesson = z.strictObject({
  id: slug, track: slug, title: z.string(), minutes: z.number().int().min(10).max(60),
  hook: md,
  predict: z.strictObject({ q: md, a: md }),
  layers: z.strictObject({ child: md, client: md, engineer: md }),
  diagram: Diagram.optional(),
  sections: z.array(z.strictObject({ h: z.string(), md, reveal: z.strictObject({ q: md, a: md }).optional() })).min(3).max(8),
  real: z.strictObject({ name: z.string(), md }),
  numbers: z.array(z.strictObject({ n: z.string(), what: z.string() })).max(8).optional(),
  say: md,
  traps: z.array(md).min(2).max(6),
  cards: z.array(z.strictObject({ q: md, a: md })).min(4).max(10),
  links: z.array(z.strictObject({ t: z.string(), u: z.url() })).max(4),
  games: z.array(Game).min(4).max(9),
})

export const Mock = z.strictObject({
  id: slug, title: z.string(), round: z.enum(['coding', 'system-design', 'ai', 'fde-case', 'behavioral', 'debugging', 'full-stack', 'security']),
  level: z.number().int().min(1).max(5), minutes: z.number().int().min(20).max(75), brief: md, interviewer: z.string(),
  stages: z.array(z.strictObject({ minutes: z.number().min(1).max(40), ask: md, nudges: z.array(md).min(1).max(4), listen: z.array(md).min(3).max(8), strong: md, redflags: z.array(md).min(1).max(5) })).min(3).max(8),
  debrief: md,
})
export const Scenes = z.strictObject({ kind: z.enum(['client', 'incident']), items: z.array(sim).min(1) })
export const Problems = z.strictObject({ pattern: z.string(), items: z.array(code).min(1) })
export const Stories = z.array(z.strictObject({ id: slug, q: z.string(), group: z.string(), tests: md, structure: z.array(z.string()).min(3).max(7), weak: md, strong: md, followups: z.array(z.string()).min(2).max(5) }))
export const Syllabus = z.strictObject({ tracks: z.array(z.strictObject({ id: slug, name: z.string(), blurb: z.string(), weight: z.number().min(1).max(5), group: z.enum(['Interview core', 'AI core', 'People', 'Wide map']), lessons: z.array(z.string().regex(/^[a-z0-9-]+ \| .+ \| [12]$/)) })) })

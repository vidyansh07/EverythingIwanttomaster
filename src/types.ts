type Base = { id: string; title: string; level: number; prompt: string; why: string; hint?: string }
export type Choice = Base & { type: 'choice'; code?: string; lang?: string; options: { t: string; ok?: boolean; why: string }[] }
export type Fill = Base & { type: 'fill'; lang?: string; text: string; blanks: string[][]; bank?: string[] }
export type Match = Base & { type: 'match'; pairs: { l: string; r: string }[]; decoys?: string[] }
export type Order = Base & { type: 'order'; items: string[] }
export type Sort = Base & { type: 'sort'; buckets: string[]; items: { t: string; b: number; why?: string }[] }
export type Bug = Base & { type: 'bug'; lang: string; code: string; bug: string; fix: string }
export type Output = Base & { type: 'output'; lang: string; code: string; answer: string }
export type Estimate = Base & { type: 'estimate'; calc: string; answer: number; unit: string; within: number; steps: string[] }
export type Trace = Base & { type: 'trace'; setup: string; steps: { q: string; a: string[]; options?: string[]; why: string }[] }
export type SimNode = { text: string; end?: 'win' | 'partial' | 'fail'; choices?: { t: string; to: string; fx?: Record<string, number>; say: string }[] }
export type Sim = Base & { type: 'sim'; role: string; meters: { id: string; label: string; start: number }[]; start: string; nodes: Record<string, SimNode> }
export type Design = Base & { type: 'design'; budget: number; unit: string; needs: string[]; parts: { id: string; name: string; cost: number; note: string }[]; checks: { label: string; all?: string[]; any?: string[]; none?: string[]; why: string }[]; model: string[] }
export type Code = Base & { type: 'code'; fn: string; starter: string; tests: { in: unknown[]; out: unknown }[]; unordered?: boolean; solution: string; python: string; hints: string[]; complexity: string; say: string }
export type Explain = Base & { type: 'explain'; audience: string; seconds: number; rubric: string[]; model: string }
export type Game = Choice | Fill | Match | Order | Sort | Bug | Output | Estimate | Trace | Sim | Design | Code | Explain
export type GameType = Game['type']

export type Diagram = {
  caption: string
  nodes: { id: string; label: string; sub?: string; x: number; y: number; kind: string }[]
  edges: { from: string; to: string; label?: string; dashed?: boolean }[]
  steps: { focus: string[]; say: string }[]
}
export type QA = { q: string; a: string }
export type Lesson = {
  id: string; track: string; title: string; minutes: number; hook: string; predict: QA
  layers: { child: string; client: string; engineer: string }
  diagram?: Diagram; sections: { h: string; md: string; reveal?: QA }[]; real: { name: string; md: string }
  numbers?: { n: string; what: string }[]; say: string; traps: string[]; cards: QA[]; links: { t: string; u: string }[]; games: Game[]
}
export type Mock = {
  id: string; title: string; round: string; level: number; minutes: number; brief: string; interviewer: string; debrief: string
  stages: { minutes: number; ask: string; nudges: string[]; listen: string[]; strong: string; redflags: string[] }[]
}
export type Story = { id: string; q: string; group: string; tests: string; structure: string[]; weak: string; strong: string; followups: string[] }
export type Track = { id: string; name: string; blurb: string; group: string; weight: number; lessons: { id: string; title: string; phase: number }[] }
export type Content = { tracks: Track[]; lessons: Record<string, Lesson>; mocks: Mock[]; scenes: (Sim & { kind: 'client' | 'incident' })[]; problems: (Code & { pattern: string })[]; stories: Story[] }

import { useState } from 'react'
import type { Lab, LabProps } from './index'

/** A fictional company, Tidemark, that repairs instruments for boats. */
export const HANDBOOK: [string, string[]][] = [
  ['Travel', ['Book trains and flights through the travel desk.', 'We reimburse meals on work trips, up to 45 dollars a day.', 'Send receipts to finance within 30 days.', 'Later claims need a signature from a director.']],
  ['Refunds', ['A support agent may approve a customer refund of up to 500 dollars.', 'Above that, the regional manager must approve it.', 'The money goes back to the card that paid.', 'It arrives in five working days.']],
  ['Working from home', ['Office staff may work from home two days a week.', 'Workshop staff work on site, because the tools are there.', 'A contractor follows the rules of the team that hired them.', 'Agree on your days with your manager first.']],
  ['Pressure sensors', ['Fault code E-4016 means the cable is loose.', 'Fault code E-4017 means water got past the seal.', 'Fault code E-4071 means the battery is low.', 'Dry a pressure sensor before you open it.']],
  ['Wind gauges', ['Fault code E-4107 means the vane is stuck.', 'Fault code E-4170 means the heater has failed.', 'What a flashing light means is printed inside the lid.', 'Clean the bearing with fresh water only.']],
  ['Depth sounders', ['Test every sounder in the tank before it ships.', 'A repaired sounder has a warranty of twelve months.', 'The warranty ends if anyone else opens the case.', 'Write the serial number on the job card.']],
  ['Lost equipment', ['If a laptop is lost or stolen, call the security desk.', 'Call within one hour, even at night.', 'The desk locks the machine and wipes it.', 'Your manager orders a new one the next day.']],
  ['Passwords', ['Use the password manager for every work account.', 'Never send a password by email or chat.', 'The security desk will never ask for your password.', 'Sign in with a hardware key where you can.']],
  ['New parents', ['Either parent may take sixteen weeks of paid leave.', 'You can split it into two blocks.', 'Tell the people team eight weeks before you start.', 'You keep your full pension during this time.']],
  ['Sickness', ['Tell your manager before nine if you are too ill to work.', 'After five days, we need a note from a doctor.', 'Sick leave is paid in full for ten weeks a year.', 'Your leave days are not used up while you are sick.']],
  ['Holidays', ['Everyone gets 25 days of paid holiday leave a year.', 'Ask for long holidays two months ahead.', 'You may carry five days into the next year.', 'The workshop closes for the last week of December.']],
  ['Shipping', ['We pay the shipping on a warranty return.', 'The customer pays the shipping for all other repairs.', 'Pack instruments in the grey foam boxes.', 'Boxes over 20 kilos go by freight.']],
]
export type Q = { id: string; q: string; a: string; gold: [number, number][] }
export const QUESTIONS: Q[] = [
  { id: 'code', q: 'My pressure sensor stopped and the screen says E-4017. What is wrong?', a: 'Water got past the seal.', gold: [[3, 1]] },
  { id: 'refund', q: 'Who can approve a refund above 500 dollars?', a: 'The regional manager.', gold: [[1, 1]] },
  { id: 'travel', q: 'What is the deadline for travel reimbursement?', a: 'Send receipts within 30 days.', gold: [[0, 2]] },
  { id: 'contract', q: 'Which policy do subcontractors follow?', a: 'It depends on the rules of the team that hired them.', gold: [[2, 2]] },
  { id: 'laptop', q: 'My laptop was stolen. Who do I call, and how fast?', a: 'The security desk, within one hour.', gold: [[6, 0], [6, 1]] },
  { id: 'warranty', q: 'How long is the warranty on a repaired sounder, and who pays the shipping on a return?', a: 'Twelve months, and we pay.', gold: [[5, 1], [11, 0]] },
]
export type Chunk = { id: number; text: string; ids: number[]; tokens: number }
export const SIZES = [1, 2, 4, 8]
/** Split the handbook every `size` sentences. Headings are dropped, as a careless loader does. */
export function chunk(size: number): Chunk[] {
  const all = HANDBOOK.flatMap(([, s], i) => s.map((text, j) => ({ text, id: i * 4 + j }))), out: Chunk[] = []
  for (let i = 0; i < all.length; i += size) { const part = all.slice(i, i + size), text = part.map(p => p.text).join(' '); out.push({ id: out.length, text, ids: part.map(p => p.id), tokens: Math.round(text.split(' ').length * 4 / 3) }) }
  return out
}
const STOP = new Set('a an the is are was be to of on in it if and or for do does i my we you your what who how can may that this by with'.split(' '))
export const words = (s: string) => (s.toLowerCase().match(/[a-z]+-\d+|[a-z]+|\d+/g) ?? []).filter(w => !STOP.has(w))
/** Okapi BM25, k1 = 1.2 and b = 0.75, on exact words with no stemming. */
export function bm25(q: string, docs: string[]) {
  const d = docs.map(words), avg = d.reduce((a, x) => a + x.length, 0) / d.length, qs = [...new Set(words(q))]
  return d.map(x => qs.reduce((sum, w) => { const f = x.filter(y => y === w).length; if (!f) return sum; const n = d.filter(y => y.includes(w)).length; return sum + Math.log(1 + (d.length - n + .5) / (n + .5)) * f * 2.2 / (f + 1.2 * (.25 + .75 * x.length / avg)) }, 0))
}
export const DIM = 256
/** Letter triples of every word, hashed into 256 buckets, then scaled to length 1. */
export function embed(s: string) {
  const v = new Array<number>(DIM).fill(0)
  for (const w of words(s)) { const p = `<${w}>`; for (let i = 0; i + 3 <= p.length; i++) { let h = 2166136261; for (let j = i; j < i + 3; j++) h = Math.imul(h ^ p.charCodeAt(j), 16777619); v[((h ^ h >>> 15) >>> 0) % DIM]++ } }
  const n = Math.hypot(...v) || 1; return v.map(x => x / n)
}
export const cosine = (a: number[], b: number[]) => a.reduce((s, x, i) => s + x * b[i], 0)
const norm = (xs: number[]) => { const lo = Math.min(...xs), hi = Math.max(...xs); return xs.map(x => hi > lo ? (x - lo) / (hi - lo) : 0) }
const near = (a: string, b: string) => a === b || !/\d/.test(a + b) && Math.min(a.length, b.length) > 4 && a.slice(0, 5) === b.slice(0, 5)
/** Reads the question and one chunk together: the share of question words covered, where words with the same first 5 letters match, plus a bonus for matching neighbours. */
export function rescore(q: string, text: string) {
  const a = words(q), b = words(text), hit = a.map(w => b.findIndex(x => near(w, x))), cover = hit.filter(x => x >= 0).length / a.length
  return cover + .5 * a.slice(1).filter((w, i) => b.some((x, j) => near(a[i], x) && b[j + 1] !== undefined && near(w, b[j + 1]))).length / Math.max(1, a.length - 1)
}
export type Cfg = { size: number; k: number; kw: number; rerank: boolean }
export const POOL = 10
export type Hit = { c: Chunk; key: number; vec: number; score: number; re: number | null }
export function search(q: string, cfg: Cfg): Hit[] {
  const cs = chunk(cfg.size), b = norm(bm25(q, cs.map(c => c.text))), e = embed(q), v = norm(cs.map(c => cosine(e, embed(c.text))))
  const rb = bm25(q, cs.map(c => c.text))
  const all: Hit[] = cs.map((c, i) => ({ c, key: cfg.kw * b[i], vec: (1 - cfg.kw) * v[i], score: cfg.kw * b[i] + (1 - cfg.kw) * v[i], re: null })).filter(h => (cfg.kw > 0 && rb[h.c.id] > 0) || (cfg.kw < 1 && cosine(e, embed(h.c.text)) > 0)).sort((x, y) => y.score - x.score || x.c.id - y.c.id)
  if (!cfg.rerank) return all
  const pool = all.slice(0, POOL).map(h => ({ ...h, re: rescore(q, h.c.text) })).sort((x, y) => y.re - x.re || y.score - x.score); return [...pool, ...all.slice(POOL)]
}
const gid = (q: Q) => q.gold.map(([s, i]) => s * 4 + i)
export function grade(q: Q, cfg: Cfg) {
  const hits = search(q.q, cfg), need = gid(q), ranks = need.map(g => hits.findIndex(h => h.c.ids.includes(g)) + 1), found = ranks.filter(r => r > 0 && r <= cfg.k).length
  return { hits, ranks, recall: found / need.length, ok: found === need.length, tokens: hits.slice(0, cfg.k).reduce((a, h) => a + h.c.tokens, 0) }
}
export function evaluate(cfg: Cfg) { const rows = QUESTIONS.map(q => grade(q, cfg)); return { rows, recall: rows.reduce((a, r) => a + r.recall, 0) / rows.length, tokens: Math.round(rows.reduce((a, r) => a + r.tokens, 0) / rows.length) } }
export const BUDGET = 100
export function judge(c: Cfg) {
  const now = evaluate(c), won: string[] = [], kw = evaluate({ ...c, kw: 1, rerank: false }), vec = evaluate({ ...c, kw: 0, rerank: false }), plain = c.rerank ? evaluate({ ...c, rerank: false }) : null
  if (!c.rerank && c.kw > 0 && now.rows.some((r, i) => r.ok && kw.rows[i].ok && !vec.rows[i].ok)) won.push('keyword')
  if (now.recall === 1 && now.tokens <= BUDGET) won.push('budget')
  if (plain && now.rows.some((r, i) => !r.ok && plain.rows[i].ok)) won.push('rerank')
  return won
}
export function why(q: Q, c: Cfg): string {
  const g = grade(q, c); if (g.ok) return `Found within ${c.k === 1 ? 'the first chunk' : `the first ${c.k} chunks`}.`
  const n = g.ranks.findIndex(r => r === 0 || r > c.k), r = g.ranks[n], id = gid(q)[n], ch = chunk(c.size).find(x => x.ids.includes(id))!, shared = [...new Set(words(q.q).filter(w => words(ch.text).includes(w)))]
  const before = c.rerank ? grade(q, { ...c, rerank: false }).ranks[n] : 0, half = q.gold.length > 1 && g.recall > 0 ? 'Only half of the answer was found. ' : '', place = r ? `The ${q.gold.length > 1 ? 'missing part' : 'answer'} is at place ${r}, but you send only ${c.k}.` : 'The chunk with the answer did not match at all.'
  return `${half}${place} ${before && before <= c.k ? `The reranker pushed it down from place ${before}.` : shared.length ? `Exact words it shares with the question: ${shared.join(', ')}.` : 'It shares no exact word with the question.'}`
}

const S0: Cfg = { size: 1, k: 3, kw: 0, rerank: false }, Mark = ({ ok }: { ok: boolean }) => <b className={ok ? 'good' : 'bad'}>{ok ? 'Found' : 'Missed'}</b>
function View({ win }: LabProps) {
  const [c, setC] = useState(S0), [qi, setQ] = useState(0), e = evaluate(c), kw = evaluate({ ...c, kw: 1, rerank: false }), vec = evaluate({ ...c, kw: 0, rerank: false }), q = QUESTIONS[qi], row = e.rows[qi], need = gid(q)
  const set = (x: Partial<Cfg>) => { const n = { ...c, ...x }; setC(n); judge(n).forEach(win) }, all = HANDBOOK.flatMap(([, s]) => s)
  return <div className="stack" style={{ gap: 24 }}>
    <div className="two"><section className="panel stack">
      <label>Chunk size: {c.size === 1 ? '1 sentence' : `${c.size} sentences`}, {48 / c.size} chunks<input type="range" min="0" max="3" value={SIZES.indexOf(c.size)} onChange={x => set({ size: SIZES[+x.target.value] })} /></label>
      <label>Top-k: send {c.k} {c.k === 1 ? 'chunk' : 'chunks'} to the model<input type="range" min="1" max="8" value={c.k} onChange={x => set({ k: +x.target.value })} /></label>
      <label>Search mix: {Math.round(c.kw * 100)}% keyword, {Math.round(100 - c.kw * 100)}% vector<input type="range" min="0" max="10" value={Math.round(c.kw * 10)} onChange={x => set({ kw: +x.target.value / 10 })} /></label>
      <label className="row"><input type="checkbox" checked={c.rerank} onChange={x => set({ rerank: x.target.checked })} />Rerank the best {POOL}</label></section>
      <section className="panel stack" role="status"><div className="row" style={{ gap: 28, alignItems: 'end' }}><div><p className={`num big ${e.recall === 1 ? 'good' : ''}`}>{Math.round(e.recall * 100)}%</p><p>recall@{c.k}</p></div><div><p className={`num big ${e.tokens > BUDGET ? 'bad' : ''}`}>{e.tokens}</p><p>tokens per question</p></div></div>
        <div className="meter"><i style={{ width: `${Math.min(100, e.tokens / BUDGET / 2 * 100)}%`, background: e.tokens > BUDGET ? 'var(--red)' : undefined }} /></div><p className="mute">The budget is {BUDGET} tokens, at the middle of this bar. Recall is the share of a question’s needed facts that reached the model. Both numbers are averages over the six questions.</p></section></div>
    <section className="panel stack"><h3>Six questions</h3>{QUESTIONS.map((x, i) => <button key={x.id} className="opt" aria-pressed={i === qi} onClick={() => setQ(i)}><span className="row between"><b style={{ flex: '1 1 220px' }}>{x.q}</b><Mark ok={e.rows[i].ok} /></span>{!e.rows[i].ok && <span className="mute">{why(x, c)}</span>}</button>)}</section>
    <section className="panel stack"><h3>What search returned for: {q.q}</h3><p>Answer: {q.a} {why(q, c)}</p>
      <p>With these settings and no rerank, keyword search alone: <Mark ok={kw.rows[qi].ok} />. Vector search alone: <Mark ok={vec.rows[qi].ok} />.</p>
      <ol className="stack" style={{ listStyle: 'none', padding: 0, margin: 0 }}>{row.hits.slice(0, Math.max(6, c.k + 2)).map((h, i) => { const gold = h.c.ids.some(x => need.includes(x)); return <li key={h.c.id}>
        {i === c.k && <p className="mute" style={{ borderTop: '2px dashed var(--red)', paddingTop: 6, marginBottom: 14 }}>Below this line, nothing reaches the model.</p>}
        <div style={{ display: 'grid', gridTemplateColumns: '26px minmax(0,1fr)', gap: 8, opacity: i < c.k ? 1 : .7 }}><b className="num mid">{i + 1}</b><div className="stack tight"><div style={{ display: 'flex', height: 12, background: 'var(--well)', borderRadius: 3, overflow: 'hidden' }} role="img" aria-label={`Keyword part ${h.key.toFixed(2)}, vector part ${h.vec.toFixed(2)}`}><i style={{ width: `${h.key * 100}%`, background: '#d9a021' }} /><i style={{ width: `${h.vec * 100}%`, background: 'var(--blue)' }} /></div>
          <p>{h.c.ids.map(x => <span key={x} style={need.includes(x) ? { background: 'var(--good-bg)', fontWeight: 600 } : undefined}>{all[x]} </span>)}{gold && <small className="good">holds {need.length > 1 ? 'part of the answer' : 'the answer'}</small>}</p>
          {h.re !== null && <small className="mute">Rerank score {h.re.toFixed(2)}</small>}</div></div></li> })}</ol>
      {row.hits.length <= c.k && <p className="mute">Nothing else matched, so only {row.hits.length} {row.hits.length === 1 ? 'chunk was' : 'chunks were'} sent.</p>}
      <p className="mute"><small>Yellow: keyword part of the score. Blue: vector part. Green text: the facts the question needs.{c.rerank ? ' The rerank score sets the order of the first ten.' : ''}</small></p></section></div>
}

const lab: Lab = {
  id: 'rag-workbench', title: 'Tune a search that feeds a model', track: 'rag-evals', View,
  blurb: 'Tidemark, a made-up firm that repairs boat instruments, has a small handbook and six questions. Set how it is cut, searched and ranked, and see which answers never reach the model.',
  goals: [
    { id: 'keyword', text: 'With rerank off, rescue a question that keyword search alone finds and vector search alone misses' },
    { id: 'budget', text: `Reach 100% recall with at most ${BUDGET} tokens of context per question on average` },
    { id: 'rerank', text: 'Turn on rerank and lose an answer that the same settings find without it' },
  ],
  teach: 'The model can only use what search sends it. So measure **recall@k** first: of the facts a question needs, how many are in the top k chunks?\n\n**Chunk size** decides what survives. A lone sentence such as “Send receipts to finance within 30 days” no longer says it is about travel. **Keyword** search is best for codes and names. **Vector** search copes with other word forms. A **reranker** reads question and chunk together, but it can only reorder what search already found.\n\nWhat is real here: BM25 (k1 = 1.2, b = 0.75) and cosine similarity. What is simplified: the vector is a hashed count of three-letter pieces, not a neural embedding. It knows spelling, not meaning. The reranker is a word-overlap formula, not a trained model. Tokens are estimated as four for every three words.',
  ask: 'Recall@20 is 98 percent, but the assistant still gives wrong answers to one in four questions. Where do you look, and in what order?',
  answer: 'Search finds the fact, so stop tuning the index and follow the failures downstream.\n\n1. **What was sent?** Recall@20 means little if only the top 5 reach the prompt. Measure recall at the k you really send.\n2. **Was it readable?** Look for split tables, missing headings, old versions, and chunks that contradict each other.\n3. **Was it used?** Give the model only the correct chunk. If it now answers well, the noise around it is the problem: rerank and send less. If it still fails, fix the prompt or the model.\n4. **Is the grading right?** Check a sample of “wrong” answers by hand.\n\nSort 50 failures into these groups before you change anything.',
}
export default lab

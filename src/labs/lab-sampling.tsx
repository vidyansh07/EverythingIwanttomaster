import { useState } from 'react'
import type { Lab, LabProps } from './index'

export type Prompt = { id: string; name: string; text: string; right?: string; decoy?: string; tokens: [string, number][] }
/** Hand-written logits, highest first. */
export const PROMPTS: Prompt[] = [
  { id: 'fact', name: 'A fact', text: 'The capital of Australia is', right: 'Canberra', decoy: 'Sydney', tokens: [['Canberra', 6.4], ['Sydney', 4.4], ['Melbourne', 2.9], ['the', 2.5], ['a', 1.9], ['not', 1.6], ['Perth', 1.4], ['located', 1.1], ['Vienna', 0.2], ['banana', -2.5]] },
  { id: 'code', name: 'Code', text: 'for i in range(', right: 'len', tokens: [['len', 4.1], ['10', 3.7], ['n', 3.6], ['1', 3.2], ['0', 3.1], ['5', 2.2], ['100', 2.1], ['num', 1.6], ['"', -1.2], ['Sydney', -4]] },
  { id: 'story', name: 'A story', text: 'She opened the door and saw', tokens: [['a', 3.2], ['the', 3], ['her', 2.7], ['that', 2.5], ['an', 2.2], ['nothing', 2.1], ['two', 1.9], ['something', 1.8], ['him', 1.7], ['banana', -1]] },
]
export function softmax(xs: number[]) { const m = Math.max(...xs), e = xs.map(x => Math.exp(x - m)), s = e.reduce((a, b) => a + b, 0); return e.map(x => x / s) }
/** Temperature first, then top-k, then top-p on what is left, renormalised. A top-p of 1 is off. Logits must be sorted from high to low. Temperature 0 means greedy. */
export function filter(logits: number[], t: number, k: number, p: number) {
  const base = t === 0 ? logits.map((_, i) => i === 0 ? 1 : 0) : softmax(logits.map(x => x / t))
  const byK = base.map((_, i) => i >= k), left = base.reduce((a, x, i) => a + (byK[i] ? 0 : x), 0); let sum = 0
  const byP = base.map((x, i) => { if (byK[i]) return false; const cut = p < 1 && i > 0 && sum >= p - 1e-9; sum += x / left; return cut })
  const kept = base.reduce((a, x, i) => a + (byK[i] || byP[i] ? 0 : x), 0)
  return { base, byK, byP, probs: base.map((x, i) => byK[i] || byP[i] ? 0 : x / kept) }
}
/** How many tokens each filter would cut when it works alone. */
export function cuts(logits: number[], t: number, k: number, p: number) { return { k: Math.max(0, logits.length - k), p: filter(logits, t, logits.length, p).byP.filter(Boolean).length } }
export function rng(seed: number) { let a = seed >>> 0; return () => { a = a + 0x6d2b79f5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 2 ** 32 } }
export function draw(probs: number[], r: number) { let c = 0, last = 0; for (let i = 0; i < probs.length; i++) { if (!probs[i]) continue; last = i; c += probs[i]; if (r < c) return i } return last }

const logitsOf = (x: Prompt) => x.tokens.map(t => t[1]), ALL = 10, pct = (x: number) => x === 0 ? '0%' : x < .001 ? '<0.1%' : `${(x * 100).toFixed(1)}%`
function View({ win }: LabProps) {
  const [pid, setPid] = useState('fact'), [t, setT] = useState(1), [k, setK] = useState(ALL), [p, setP] = useState(1), [got, setGot] = useState<number[]>([]), [seed, setSeed] = useState(7)
  const pr = PROMPTS.find(x => x.id === pid)!, f = filter(logitsOf(pr), t, k, p), count = pr.tokens.map((_, i) => got.filter(g => g === i).length), cutting = f.byK.some(Boolean) || f.byP.some(Boolean), top = Math.max(.01, ...f.base, ...f.probs)
  const set = (nt: number, nk: number, np: number) => {
    setT(nt); setK(nk); setP(np); setGot([])
    const a = cuts(logitsOf(PROMPTS[0]), nt, nk, np), b = cuts(logitsOf(PROMPTS[2]), nt, nk, np)
    if (a.p > a.k && b.p < b.k) win('adapt')
  }
  const sample = (n: number) => {
    const r = rng(seed), out = Array.from({ length: n }, () => draw(f.probs, r())), next = n === 1 && got.length < 200 ? [...got, ...out] : out
    setSeed(seed + 1); setGot(next); if (pid !== 'fact' || n !== 200) return
    const c = (w: string) => next.filter(i => pr.tokens[i][0] === w).length
    if (c('Sydney') >= 40) win('wrong'); if (t >= 1.5 && k === ALL && c('Canberra') === 200) win('tame')
  }
  return <div className="two"><section className="panel stack">
    <div className="tabs" role="group" aria-label="Prompt">{PROMPTS.map(x => <button key={x.id} aria-pressed={x.id === pid} onClick={() => { setPid(x.id); setGot([]) }}>{x.name}</button>)}</div>
    <p className="lead"><code>{pr.text}</code> <span className="mute">what comes next?</span></p>
    <div className="stack" style={{ gap: 9 }}>{pr.tokens.map(([w, l], i) => { const cut = f.byK[i] ? 'cut by top-k' : f.byP[i] ? 'cut by top-p' : ''; return <div key={w} style={{ display: 'grid', gridTemplateColumns: '76px minmax(0,1fr) 82px', gap: 8, alignItems: 'center' }}>
      <span style={{ lineHeight: 1.15, color: w === pr.decoy ? 'var(--red)' : undefined }}><b style={{ textDecoration: cut ? 'line-through' : 'none' }}>{w}</b><br /><small className="mute">logit {l}</small></span>
      <div aria-hidden="true" className="stack" style={{ gap: 2 }}><div style={{ height: 20, position: 'relative' }}>{cutting && <i style={{ position: 'absolute', inset: 0, right: 'auto', width: `${f.base[i] / top * 100}%`, border: '2px dashed var(--mute)', borderRadius: 3 }} />}<i style={{ position: 'absolute', inset: 0, right: 'auto', width: `${f.probs[i] / top * 100}%`, background: w === pr.decoy ? 'var(--red)' : 'var(--act)', borderRadius: 3 }} /></div>
        {got.length > 0 && <div style={{ height: 7, width: `${count[i] / got.length / top * 100}%`, maxWidth: '100%', background: 'var(--blue)', borderRadius: 2 }} />}</div>
      <span style={{ lineHeight: 1.15 }}>{cut ? <small className="bad">{cut}</small> : <b className="num">{pct(f.probs[i])}</b>}{got.length > 0 && <><br /><small style={{ color: 'var(--blue)' }}>{count[i]} drawn</small></>}</span></div> })}</div>
    <p className="mute"><small>Solid bar: chance of being picked. Dashed outline: the chance before top-k and top-p. Blue: what your draws gave.</small></p>
  </section><section className="panel stack">
    <label>Temperature: {t === 0 ? '0 (always the top token)' : t.toFixed(1)}<input type="range" min="0" max="2" step="0.1" value={t} onChange={e => set(+e.target.value, k, p)} /></label>
    <label>Top-k: {k === ALL ? 'off, keep all 10' : `keep the best ${k}`}<input type="range" min="1" max={ALL} value={k} onChange={e => set(t, +e.target.value, p)} /></label>
    <label>Top-p: {p === 1 ? 'off, keep all' : `keep tokens until they cover ${Math.round(p * 100)}%`}<input type="range" min="0.05" max="1" step="0.05" value={p} onChange={e => set(t, k, +e.target.value)} /></label>
    <div className="row"><button className="main" onClick={() => sample(200)}>Draw 200 tokens</button><button onClick={() => sample(1)}>Draw one</button><button className="plain" onClick={() => set(1, ALL, 1)}>Reset controls</button></div>
    <div role="status">{got.length === 0 ? <p>The bars move as you change the controls. Draw to see what a user would really get.</p> : got.length === 1 ? <p>{pr.text} <b>{pr.tokens[got[0]][0]}</b></p> : pr.decoy ? <><p className={`num big ${count[1] / got.length >= .2 ? 'bad' : ''}`}>{Math.round(count[1] / got.length * 100)}%</p><p>of {got.length} draws said {pr.decoy}. The right answer, {pr.right}, came up {count[0]} times.</p></> : <p>{count.filter(Boolean).length} different tokens came up in {got.length} draws.</p>}</div>
    <h3>Tokens each filter would cut alone</h3><div className="md"><table><thead><tr><th>Prompt</th><th style={{ minWidth: 60 }}>Top-k</th><th style={{ minWidth: 60 }}>Top-p</th></tr></thead><tbody>{PROMPTS.map(x => { const c = cuts(logitsOf(x), t, k, p); return <tr key={x.id}><td>{x.name}</td><td>{c.k}</td><td>{c.p}</td></tr> })}</tbody></table></div>
  </section></div>
}

const lab: Lab = {
  id: 'sampling', title: 'Pick the next token', track: 'llm', View,
  blurb: 'A model gives every candidate token a score. Temperature, top-k and top-p decide which one the user sees. Make a good model say something wrong, then stop it.',
  goals: [
    { id: 'wrong', text: 'On the fact prompt, make Sydney win at least 20% of 200 draws' },
    { id: 'adapt', text: 'Find one setting where top-p cuts more tokens than top-k on the fact prompt, but fewer than top-k on the story prompt' },
    { id: 'tame', text: 'Keep temperature at 1.5 or more and top-k off, yet draw Canberra 200 times out of 200' },
  ],
  teach: 'The model outputs **logits**, one score for each token. Softmax turns `logit / temperature` into probabilities. A low temperature stretches the gaps, so the top token wins more. A high one shrinks them, so wrong but plausible tokens get through. The model has not changed its mind: Canberra always has the best score.\n\n**Top-k** keeps a fixed number of tokens. **Top-p** keeps the smallest set that covers a share of the probability, so it cuts hard when the model is sure and gently when it is not. Here the order is temperature, top-k, top-p, as in several common libraries. A hot temperature therefore also makes top-p keep more.\n\nSimplified: ten candidates with hand-written logits. A real model scores a vocabulary of many thousands, where the long tail adds up.',
  ask: 'A client sets temperature to 0 and says the assistant can no longer hallucinate, and that every answer will be identical. What do you tell them?',
  answer: 'Neither is true. Temperature 0 picks the **most likely** token, not the **true** one. If the model puts most weight on a wrong fact, greedy decoding returns that wrong fact every time. Reduce that risk with retrieval, citations, checks and permission to say "I do not know".\n\nIt is also not a strict promise of identical output. Hosted models batch requests, and floating point sums can change with batch size and hardware. When two logits are almost equal, that flips a token, and every later token then follows from it. If you need repeatable results, pin the model version, cache answers, and test on meaning, not on exact strings.',
}
export default lab

import { useState } from 'react'
import type { Lab, LabProps } from './index'

export type Pool = { eth: number; usd: number }
export type Dir = 'buy' | 'sell'
/** Constant product swap. "buy" pays dollars for ETH. The fee is taken from the input and stays in the pool. */
export function swap(p: Pool, dir: Dir, amountIn: number, fee: number): { out: number; pool: Pool } {
  const net = amountIn * (1 - fee)
  if (dir === 'buy') { const out = p.eth * net / (p.usd + net); return { out, pool: { usd: p.usd + amountIn, eth: p.eth - out } } }
  const out = p.usd * net / (p.eth + net); return { out, pool: { eth: p.eth + amountIn, usd: p.usd - out } }
}
export const spot = (p: Pool) => p.usd / p.eth
/** Share of the ETH you lose against the spot price before the swap, because of your own size. The fee is not counted. */
export const impact = (p: Pool, usdIn: number, fee: number) => { const net = usdIn * (1 - fee); return net / (p.usd + net) }

export function sandwich(p: Pool, size: number, usdIn: number, minOut: number, fee: number, cost: number) {
  const front = swap(p, 'buy', size, fee), victim = swap(front.pool, 'buy', usdIn, fee), back = swap(victim.pool, 'sell', front.out, fee)
  return { front, victim, back, ok: victim.out >= minOut * (1 - 1e-12), profit: back.out - size - cost }
}
/** The attacker's best size: search every size that still lets the victim's swap pass its limit. */
export function bestAttack(p: Pool, usdIn: number, minOut: number, fee: number, cost: number, capital = 5_000_000) {
  const at = (a: number) => sandwich(p, a, usdIn, minOut, fee, cost)
  if (!at(0).ok) return null
  let lo = 0, hi = capital
  if (at(hi).ok) lo = hi; else for (let i = 0; i < 60; i++) { const m = (lo + hi) / 2; if (at(m).ok) lo = m; else hi = m }
  let a = 0, b = lo
  for (let i = 0; i < 80; i++) { const m1 = a + (b - a) / 3, m2 = b - (b - a) / 3; if (at(m1).profit < at(m2).profit) a = m1; else b = m2 }
  const size = at(lo).profit >= at((a + b) / 2).profit ? lo : (a + b) / 2
  return { size, ...at(size) }
}

export const POOL: Pool = { eth: 1000, usd: 3_000_000 }, OTHERS = 6000, COST = 150
export type Step = { who: string; text: string; pool: Pool; fill: string }
export type Outcome = { steps: Step[]; reverted: boolean; attacked: boolean; got: number; quote: number; minOut: number; impact: number; best: number | null; fair: number }
export function simulate(usdIn: number, tol: number, fee: number, watched: boolean): Outcome {
  const quote = swap(POOL, 'buy', usdIn, fee).out, minOut = quote * (1 - tol), steps: Step[] = [{ who: 'Pool', text: 'The pool when you ask for a quote', pool: POOL, fill: '#e8e6c9' }]
  const early = swap(POOL, 'buy', OTHERS, fee); let pool = early.pool
  steps.push({ who: 'Someone else', text: `Buys $${n0(OTHERS)} of ETH before you. This is not an attack`, pool, fill: '#c9d8ee' })
  const fair = swap(pool, 'buy', usdIn, fee).out, plan = watched ? bestAttack(pool, usdIn, minOut, fee, COST) : null, attacked = !!plan && plan.profit > 0
  if (attacked) { pool = plan!.front.pool; steps.push({ who: 'Attacker', text: `Buys first: $${n0(plan!.size)} of ETH`, pool, fill: '#f2a48f' }) }
  const mine = swap(pool, 'buy', usdIn, fee), reverted = mine.out < minOut * (1 - 1e-12), im = impact(pool, usdIn, fee)
  if (!reverted) pool = mine.pool
  steps.push({ who: 'You', text: reverted ? `The swap fails. It would give ${n3(mine.out)} ETH, below your minimum of ${n3(minOut)}` : `Get ${n3(mine.out)} ETH for $${n0(usdIn)}`, pool, fill: '#f3cf7a' })
  if (attacked) { pool = plan!.back.pool; steps.push({ who: 'Attacker', text: `Sells the ETH back for $${n0(plan!.back.out)}`, pool, fill: '#f2a48f' }) }
  return { steps, reverted, attacked, got: reverted ? 0 : mine.out, quote, minOut, impact: im, best: plan ? plan.profit : null, fair }
}
export function judge(usdIn: number, fee: number, watched: boolean, o: Outcome): string[] {
  const g: string[] = []; if (o.reverted) return g
  if (o.impact > .1) g.push('impact')
  if (o.attacked) g.push('hit')
  // The limit must be what stops the attack: with a loose limit the same swap has to be worth attacking.
  if (watched && !o.attacked && usdIn >= 50_000 && simulate(usdIn, .05, fee, true).attacked) g.push('safe')
  return g
}

const n0 = (x: number) => Math.round(x).toLocaleString('en-US'), n3 = (x: number) => x.toFixed(3), pc = (x: number) => `${(x * 100).toFixed(2)}%`

function Curve({ steps }: { steps: Step[] }) {
  const W = 360, H = 300, L = 52, B = 262, T = 52, xs = steps.map(s => s.pool.eth), lo0 = Math.min(...xs), hi0 = Math.max(...xs), pad = Math.max((hi0 - lo0) * .18, 12), lo = lo0 - pad, hi = hi0 + pad, k = POOL.eth * POOL.usd
  const yHi = k / lo, yLo = k / hi, X = (e: number) => L + (e - lo) / (hi - lo) * (W - L - 14), Y = (u: number) => B - (u - yLo) / (yHi - yLo) * (B - T)
  const path = Array.from({ length: 41 }, (_, i) => lo + (hi - lo) * i / 40).map(e => `${X(e)},${Y(k / e)}`).join(' L')
  // Numbered labels sit in one row above the curve, pushed apart so that they never overlap.
  const lab = steps.map((s, i) => ({ i, x: X(s.pool.eth) })).sort((a, b) => a.x - b.x || b.i - a.i)
  for (let j = 1; j < lab.length; j++) lab[j].x = Math.max(lab[j].x, lab[j - 1].x + 30)
  const spill = Math.max(0, lab.at(-1)!.x - (W - 18)); lab.forEach(l => { l.x -= spill })
  return <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Pool curve with ${steps.length} numbered states. The price goes from $${n0(spot(steps[0].pool))} to $${n0(spot(steps.at(-1)!.pool))}.`} style={{ display: 'block', width: '100%', maxHeight: 420 }}>
    <path d={`M${L} ${T - 6}V${B}H${W - 8}`} fill="none" stroke="var(--line)" strokeWidth="1.5" /><path d={`M${path}`} fill="none" stroke="var(--act)" strokeWidth="3" />
    <text x={L + 6} y={B - 8} fill="var(--mute)" fontSize="15">less ETH in the pool</text><text x={W - 10} y={B + 18} textAnchor="end" fill="var(--mute)" fontSize="15">ETH in the pool: {n0(hi)}</text><text x={L} y={B + 18} fill="var(--mute)" fontSize="15">{n0(lo)}</text>
    <text x={L - 5} y={T + 10} textAnchor="end" fill="var(--mute)" fontSize="15">${(yHi / 1e6).toFixed(2)}M</text><text x={L - 5} y={B} textAnchor="end" fill="var(--mute)" fontSize="15">${(yLo / 1e6).toFixed(2)}M</text>
    {lab.map(({ i, x }) => { const s = steps[i], px = X(s.pool.eth), py = Y(s.pool.usd); return <g key={i}><path d={`M${x} 30L${px} ${py}`} stroke="var(--mute)" strokeWidth="1" /><circle cx={px} cy={py} r="5" fill={s.fill} stroke="var(--ink)" strokeWidth="1.5" /><circle cx={x} cy="20" r="13" fill={s.fill} stroke="#14211d" strokeWidth="1" /><text x={x} y="25" textAnchor="middle" fill="#14211d" fontSize="14" fontWeight="600">{i + 1}</text></g> })}
  </svg>
}

function View({ win }: LabProps) {
  const [size, setSize] = useState(60_000), [tol, setTol] = useState(3), [fee, setFee] = useState(.003), [watched, setWatched] = useState(false), [res, setRes] = useState<Outcome | null>(null), [shown, setShown] = useState(1)
  const quote = swap(POOL, 'buy', size, fee), quoteImpact = impact(POOL, size, fee)
  const change = (f: () => void) => { f(); setRes(null) }
  const send = () => { const o = simulate(size, tol / 100, fee, watched); setRes(o); setShown(o.steps.length); judge(size, fee, watched, o).forEach(win) }
  const steps: Step[] = res ? res.steps.slice(0, shown) : [{ who: 'Pool', text: 'The pool now', pool: POOL, fill: '#e8e6c9' }, { who: 'Your quote', text: `$${n0(size)} should buy ${n3(quote.out)} ETH`, pool: quote.pool, fill: '#f3cf7a' }]
  const lost = res && !res.reverted ? res.fair - res.got : 0
  return <div className="two"><section className="panel stack"><h3>{res ? 'What happened to the pool' : 'What your swap should do'}</h3><Curve steps={steps} />
    <ol style={{ listStyle: 'none', margin: 0, padding: 0 }} className="stack tight">{steps.map((s, i) => <li key={i} style={{ display: 'grid', gridTemplateColumns: '26px minmax(0,1fr) auto', gap: 10, alignItems: 'start' }}><b style={{ background: s.fill, color: '#14211d', borderRadius: 13, height: 26, textAlign: 'center' }}>{i + 1}</b><span><b>{s.who}.</b> {s.text}.</span><span style={{ textAlign: 'right' }}><span className="num" style={{ fontSize: 19 }}>${n0(spot(s.pool))}</span><br /><small className="mute">for 1 ETH</small></span></li>)}</ol>
    {res && <div className="row">{shown < res.steps.length ? <><button className="main" onClick={() => setShown(shown + 1)}>Next step</button><button onClick={() => setShown(res.steps.length)}>Show all steps</button></> : <button onClick={() => setShown(1)}>Replay one step at a time</button>}</div>}</section>
    <section className="panel stack"><h3>Your swap: dollars for ETH</h3>
      <label>You pay: ${n0(size)}<input type="range" min="5000" max="600000" step="5000" value={size} onChange={e => change(() => setSize(+e.target.value))} /></label>
      <label>Slippage limit: {tol.toFixed(2)}%<input type="range" min="0" max="5" step="0.05" value={tol} onChange={e => change(() => setTol(+e.target.value))} /></label>
      <p className="mute">If you would get less than {n3(quote.out * (1 - tol / 100))} ETH, the swap fails.</p>
      <div className="stack tight"><b style={{ fontWeight: 500 }}>Pool fee</b><div className="tabs" role="group" aria-label="Pool fee">{[.0005, .003, .01].map(f => <button key={f} aria-pressed={fee === f} onClick={() => change(() => setFee(f))}>{f * 100}%</button>)}</div></div>
      <label className="row" style={{ flexWrap: 'nowrap' }}><input type="checkbox" checked={watched} onChange={e => change(() => setWatched(e.target.checked))} />Attackers can see my swap before it runs</label>
      <button className="main" onClick={send}>Send the swap</button>
      <div className="stack tight"><div className="row between"><span>Price impact</span><b className={`num mid ${(res ? res.impact : quoteImpact) > .1 ? 'bad' : ''}`}>{pc(res && !res.reverted ? res.impact : quoteImpact)}</b></div><p className="mute">How much less ETH you get than the pool price suggests, because of your own size. The fee is extra.</p></div>
      <div role="status">{res ? <div className={`result ${res.reverted || res.attacked ? 'no' : 'ok'} stack tight`}><h4>{res.reverted ? 'Your swap failed' : res.attacked ? 'You were sandwiched' : 'Your swap went through'}</h4>
        {res.reverted ? <p>The price moved past your limit before your turn came. You keep your dollars, but you pay for the failed transaction.</p> : <p>You got {n3(res.got)} ETH, which is {pc(1 - res.got / res.quote)} below the quote.</p>}
        {res.attacked && <p>The attack cost you {n3(lost)} ETH, worth about ${n0(lost * spot(res.steps.at(-1)!.pool))} at the final pool price. The attacker made ${n0(res.best!)} after ${COST} of costs.</p>}
        {watched && !res.attacked && !res.reverted && <p>{Math.round(res.best!) <= -COST ? 'No attack size makes money here.' : `The best possible attack makes $${n0(res.best! + COST)} before costs of $${COST}, so nobody tries.`}{size < 50_000 && ' But this swap is under $50,000.'}</p>}</div> : <p className="mute">Change a setting, then send the swap. Every run starts from the same pool.</p>}</div></section></div>
}

const lab: Lab = {
  id: 'amm', title: 'Swap in a pool while attackers watch', track: 'blockchain', View,
  blurb: 'A pool with 1,000 ETH and 3 million dollars sets its price by one rule: x × y = k. Move the price, get attacked, then defend yourself.',
  goals: [
    { id: 'impact', text: 'Complete a swap with more than 10% price impact' },
    { id: 'hit', text: 'Get sandwiched: an attacker trades around your swap at a profit' },
    { id: 'safe', text: 'With attackers watching, swap at least $50,000 under a limit that stops the attack without stopping your swap' },
  ],
  teach: 'The pool holds two assets and keeps their product steady: **x × y = k**. Taking ETH out makes the rest more expensive. That is **price impact**, and you cause it. **Slippage** is the difference between your quote and your result.\n\nA pending swap can be public. An attacker buys first, lets you push the price up, then sells. Your slippage limit is the attacker\'s budget: here they push the price until you get your exact minimum, if that pays best.\n\nA limit of zero is no answer. Ordinary trades also land before yours, and the swap then fails.\n\nSimplifications: one pool, invented reserves, one ordinary trade, a fixed $150 attack cost, full-range liquidity, and an attacker who always wins the ordering race. Educational only, not financial advice.',
  ask: 'A wallet sends large swaps with a 5 percent slippage limit "so that they never fail". What do you change, and what is left to worry about?',
  answer: 'Set the limit from the expected impact and recent price movement, not from a constant. Then reduce what an attacker can see and earn: send through a **private order flow** service, use a **batch auction** or an intent system where solvers compete, or split the order over pools and time.\n\nThe risks move rather than vanish. A private relay or solver is a trusted party that may delay you or leak the order. Splitting costs more gas and exposes later parts to price changes. A tight limit causes more failed swaps. Track the difference between quote and result for each route, and the failure rate.',
}
export default lab

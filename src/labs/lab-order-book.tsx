import { useState } from 'react'
import type { Lab, LabProps } from './index'

/** Prices are whole cents, because floating point prices do not compare safely. */
export type Side = 'buy' | 'sell'
export type Order = { id: number; side: Side; price: number; qty: number; mine: boolean }
export type Trade = { price: number; qty: number; taker: Side; mineTook: boolean; mineRested: boolean }
/** Each side is kept in matching order: best price first, then oldest first. */
export type Book = { bids: Order[]; asks: Order[]; next: number }
export type Req = { side: Side; type: 'limit' | 'market'; price: number; qty: number; mine: boolean; postOnly?: boolean }
export type Report = { trades: Trade[]; rested: Order | null; rejected: boolean; unfilled: number; emptied: number; selfCancelled: number }

export const crosses = (b: Book, side: Side, price: number) => side === 'buy' ? !!b.asks.length && price >= b.asks[0].price : !!b.bids.length && price <= b.bids[0].price

export function submit(book: Book, r: Req): { book: Book; report: Report } {
  const b: Book = { bids: book.bids.map(o => ({ ...o })), asks: book.asks.map(o => ({ ...o })), next: book.next }
  const report: Report = { trades: [], rested: null, rejected: false, unfilled: 0, emptied: 0, selfCancelled: 0 }
  if (r.type === 'limit' && r.postOnly && crosses(b, r.side, r.price)) { report.rejected = true; return { book, report } }
  const other = r.side === 'buy' ? b.asks : b.bids; let left = r.qty
  while (left > 0 && other.length && (r.type === 'market' || crosses(b, r.side, r.price))) {
    const top = other[0]
    if (top.mine && r.mine) { other.shift(); report.selfCancelled += top.qty; continue }
    const q = Math.min(left, top.qty); left -= q; top.qty -= q
    report.trades.push({ price: top.price, qty: q, taker: r.side, mineTook: r.mine, mineRested: top.mine })
    if (!top.qty) other.shift()
  }
  report.emptied = [...new Set(report.trades.map(t => t.price))].filter(p => !other.some(o => o.price === p)).length
  if (left && r.type === 'limit') {
    const own = r.side === 'buy' ? b.bids : b.asks, o: Order = { id: b.next++, side: r.side, price: r.price, qty: left, mine: r.mine }
    const at = own.findIndex(x => r.side === 'buy' ? x.price < r.price : x.price > r.price)
    own.splice(at < 0 ? own.length : at, 0, o); report.rested = o
  } else report.unfilled = left
  return { book: b, report }
}
export const cancel = (b: Book, id: number): Book => ({ ...b, bids: b.bids.filter(o => o.id !== id), asks: b.asks.filter(o => o.id !== id) })
/** Shares that must trade or cancel at this price before the order gets a fill. */
export function ahead(b: Book, id: number) { for (const s of [b.bids, b.asks]) { const i = s.findIndex(o => o.id === id); if (i >= 0) return s.slice(0, i).filter(o => o.price === s[i].price).reduce((n, o) => n + o.qty, 0) } return 0 }
/** Prices to draw, highest first. A wide spread is cut in the middle, so that both best prices stay in view. */
export function ladder(b: Book): number[] {
  const x = b.bids[0]?.price, y = b.asks[0]?.price, down = (top: number, n: number) => Array.from({ length: n }, (_, i) => top - i)
  const rows = x && y ? (y - x > 11 ? [...down(y + 5, 6), ...down(x, 6)] : down(Math.round((x + y) / 2) + 6, 13)) : down(x ? x + 3 : y ? y + 9 : 10008, 13)
  return rows.filter(p => p > 0)
}
export function start(): Book {
  let b: Book = { bids: [], asks: [], next: 1 }
  const add = (side: Side, price: number, ...qs: number[]) => qs.forEach(qty => { b = submit(b, { side, type: 'limit', price, qty, mine: false }).book })
  add('buy', 10000, 200, 100, 100); add('buy', 9999, 300); add('buy', 9998, 200, 400); add('buy', 9996, 500, 300)
  add('sell', 10004, 200, 100); add('sell', 10005, 300, 200); add('sell', 10006, 400); add('sell', 10008, 600, 300)
  return b
}

const usd = (c: number) => (c / 100).toFixed(2), COL = { buy: '#8fb8a4', sell: '#f2a48f', mine: '#f3cf7a' }
const sum = (os: Order[]) => os.reduce((n, o) => n + o.qty, 0)

function View({ win }: LabProps) {
  const [book, setBook] = useState(start), [side, setSide] = useState<Side>('buy'), [type, setType] = useState<'limit' | 'market'>('limit'), [price, setPrice] = useState('100.00'), [qty, setQty] = useState('100')
  const [post, setPost] = useState(false), [race, setRace] = useState(false), [tape, setTape] = useState<Trade[]>([]), [msg, setMsg] = useState<{ text: string; bad?: boolean } | null>(null)
  const bid = book.bids[0]?.price, ask = book.asks[0]?.price, cents = Math.round(+price * 100), q = Math.floor(+qty), valid = q > 0 && q <= 5000 && (type === 'market' || (cents > 0 && cents < 1e6))
  const keep = (b: Book, trades: Trade[]) => { setBook(b); if (trades.length) setTape(t => [...trades].reverse().concat(t).slice(0, 8)) }
  const send = () => {
    if (!valid) return
    let b = book, note = ''; const looked = type === 'limit' && crosses(book, side, cents)
    // The rival order lands one tick inside the spread, on the side you want to trade against.
    const near = side === 'buy' ? b.bids[0]?.price : b.asks[0]?.price, far = side === 'buy' ? b.asks[0]?.price : b.bids[0]?.price, up = side === 'buy' ? 1 : -1, p = near ? near + up : far ? far - up : 0
    if (race && p > 0) { b = submit(b, { side: side === 'buy' ? 'sell' : 'buy', type: 'limit', price: p, qty: 200, mine: false }).book; note = `First, another trader's order to ${side === 'buy' ? 'sell' : 'buy'} 200 at ${usd(p)} arrived. ` }
    const best = side === 'buy' ? b.bids[0]?.price : b.asks[0]?.price, { book: next, report: r } = submit(b, { side, type, price: cents, qty: q, mine: true, postOnly: post })
    const filled = r.trades.reduce((n, t) => n + t.qty, 0), avg = filled ? r.trades.reduce((n, t) => n + t.qty * t.price, 0) / filled : 0
    if (r.rejected) { note += `Your order would have traded at once, so the exchange refused it. Nothing was filled.`; if (race && !looked) win('nocross') }
    else {
      if (filled) note += `You ${side === 'buy' ? 'bought' : 'sold'} ${filled} at an average of ${(avg / 100).toFixed(4)}, over ${new Set(r.trades.map(t => t.price)).size} price level${new Set(r.trades.map(t => t.price)).size > 1 ? 's' : ''}. `
      if (r.emptied) note += `${r.emptied} level${r.emptied > 1 ? 's are' : ' is'} now empty. `
      if (r.rested) { const a = ahead(next, r.rested.id); note += `${r.rested.qty} wait in the book at ${usd(cents)}, with ${a} ahead of you. ` }
      if (r.unfilled) note += `${r.unfilled} could not be filled, because that side of the book ran out. `
      if (r.selfCancelled) note += `The exchange cancelled your own resting ${r.selfCancelled}, so that you did not trade with yourself. `
      if (type === 'limit' && filled && !looked) note += 'The price looked safe on your screen, but the book had moved.'
      if (type === 'market' && r.emptied >= 2) win('sweep')
      if (r.rested && best && (side === 'buy' ? cents > best : cents < best) && ahead(next, r.rested.id) === 0) win('first')
    }
    setMsg({ text: note, bad: type === 'limit' && filled > 0 && !looked }); keep(next, r.trades)
  }
  const flow = (s: Side) => { const { book: b, report: r } = submit(book, { side: s, type: 'market', price: 0, qty: 200, mine: false }), got = r.trades.filter(t => t.mineRested).reduce((n, t) => n + t.qty, 0); keep(b, r.trades); setMsg({ text: r.unfilled === 200 ? `Nobody is waiting to ${s === 'buy' ? 'sell' : 'buy'}, so nothing traded.` : `Another trader ${s === 'buy' ? 'bought' : 'sold'} ${200 - r.unfilled} at the market.${got ? ` ${got} of that filled your resting order.` : ' None of it reached you.'}` }) }
  const reset = () => { setBook(start()); setTape([]); setMsg(null) }
  const mine = [...book.bids, ...book.asks].filter(o => o.mine), rows = ladder(book), hidden = [...book.bids, ...book.asks].filter(o => !rows.includes(o.price)).length, biggest = Math.max(1, ...rows.map(p => sum([...book.bids, ...book.asks].filter(o => o.price === p))))
  const bar = (os: Order[], s: Side) => <div style={{ display: 'flex', flexDirection: s === 'buy' ? 'row-reverse' : 'row', gap: 2, height: 24 }}>{os.map(o => <span key={o.id} title={`${o.qty}${o.mine ? ', yours' : ''}`} style={{ width: `${o.qty / biggest * 100}%`, background: o.mine ? COL.mine : COL[s], color: '#14211d', borderRadius: 3, fontSize: 13, lineHeight: '24px', textAlign: 'center', overflow: 'hidden', minWidth: 3, border: o.mine ? '1px solid #14211d' : 0 }}>{o.mine && o.qty / biggest > .22 ? 'You' : ''}</span>)}</div>
  return <div className="two"><section className="panel stack">
    <div className="row between"><div><span className="mute">Best bid</span><div className="num mid">{bid ? usd(bid) : 'None'}</div></div><div><span className="mute">Spread</span><div className="num mid">{bid && ask ? `${ask - bid} tick${ask - bid > 1 ? 's' : ''}` : 'None'}</div></div><div style={{ textAlign: 'right' }}><span className="mute">Best ask</span><div className="num mid">{ask ? usd(ask) : 'None'}</div></div></div>
    <div role="group" aria-label="Order book. Choose a price to put it in the ticket."><div style={{ display: 'grid', gridTemplateColumns: '1fr 72px 1fr', gap: 8 }} className="mute"><span>Buyers</span><span style={{ textAlign: 'center' }}>Price</span><span style={{ textAlign: 'right' }}>Sellers</span></div>
      {rows.map((p, i) => { const bs = book.bids.filter(o => o.price === p), as = book.asks.filter(o => o.price === p), n = sum(bs) || sum(as), inside = bid && ask && p > bid && p < ask
        return <div key={p} style={{ borderTop: i && rows[i - 1] - p > 1 ? '2px dashed var(--mute)' : undefined, display: 'grid', gridTemplateColumns: '34px minmax(0,1fr) 72px minmax(0,1fr) 34px', gap: 4, alignItems: 'center', background: inside ? 'var(--well)' : undefined }}><span className="num" style={{ textAlign: 'right' }}>{bs.length > 0 && n}</span>{bar(bs, 'buy')}<button aria-label={`Use price ${usd(p)}. ${n ? `${n} waiting to ${bs.length ? 'buy' : 'sell'}` : 'Empty'}`} aria-pressed={type === 'limit' && p === cents} onClick={() => { setPrice(usd(p)); setType('limit') }} className="num" style={{ minHeight: 34, padding: 0, textAlign: 'center', borderColor: type === 'limit' && p === cents ? 'var(--act)' : 'transparent', background: 'transparent', fontSize: 17 }}>{usd(p)}</button>{bar(as, 'sell')}<span className="num">{as.length > 0 && n}</span></div> })}</div>
    <p className="mute">Each block is one order. The block nearest the price trades first. Yellow blocks are yours.{rows.some((p, i) => i && rows[i - 1] - p > 1) && ' The dashed line marks empty prices that are left out.'}{hidden > 0 && ` ${hidden} order${hidden > 1 ? 's wait' : ' waits'} at prices outside this view.`}</p>
    <div className="row"><button onClick={() => flow('sell')}>Another trader sells 200</button><button onClick={() => flow('buy')}>Another trader buys 200</button><button onClick={reset}>Reset the book</button></div></section>
    <section className="panel stack"><h3>Your order</h3>
      <div className="row"><div className="tabs" role="group" aria-label="Side"><button aria-pressed={side === 'buy'} onClick={() => setSide('buy')}>Buy</button><button aria-pressed={side === 'sell'} onClick={() => setSide('sell')}>Sell</button></div><div className="tabs" role="group" aria-label="Type"><button aria-pressed={type === 'limit'} onClick={() => setType('limit')}>Limit</button><button aria-pressed={type === 'market'} onClick={() => setType('market')}>Market</button></div></div>
      <div className="pairs"><label>Quantity<input type="number" min="1" max="5000" value={qty} onChange={e => setQty(e.target.value)} /></label>{type === 'limit' && <label>Limit price<input type="number" step="0.01" min="0.01" value={price} onChange={e => setPrice(e.target.value)} /></label>}</div>
      {type === 'limit' && <label className="row" style={{ flexWrap: 'nowrap' }}><input type="checkbox" checked={post} onChange={e => setPost(e.target.checked)} />Post-only: refuse the order if it would trade at once</label>}
      <label className="row" style={{ flexWrap: 'nowrap' }}><input type="checkbox" checked={race} onChange={e => setRace(e.target.checked)} />Fast market: a rival order arrives just before mine</label>
      <button className="main" disabled={!valid} onClick={send}>Send order to {side} {valid ? q : ''} {type === 'limit' ? `at ${valid ? usd(cents) : ''}` : 'at the market'}</button>
      {!valid && <p className="bad">Use a quantity from 1 to 5,000 and a price above 0.</p>}
      <div role="status">{msg && <p className={`result ${msg.bad ? 'no' : ''}`}>{msg.text}</p>}</div>
      <h3>Your resting orders</h3>{mine.length ? mine.map(o => <div key={o.id} className="row between" style={{ flexWrap: 'nowrap' }}><span>{o.side === 'buy' ? 'Buy' : 'Sell'} {o.qty} at {usd(o.price)}<br /><span className="mute">{ahead(book, o.id) ? `${ahead(book, o.id)} ahead of you` : 'First at this price'}</span></span><button aria-label={`Cancel ${o.side} ${o.qty} at ${usd(o.price)}`} onClick={() => { setBook(cancel(book, o.id)); setMsg({ text: `Cancelled. You gave up your place in the queue at ${usd(o.price)}.` }) }}>Cancel</button></div>) : <p className="mute">None. A limit order that does not trade waits here.</p>}
      <h3>Trades, newest first</h3>{tape.length ? <ul className="links" style={{ listStyle: 'none', margin: 0, padding: 0 }}>{tape.map((t, i) => <li key={i} className="row between"><span>{t.qty} at {usd(t.price)}</span><span className="mute">{t.mineTook ? 'You took' : t.mineRested ? 'Filled your order' : `${t.taker === 'buy' ? 'Buyer' : 'Seller'} took`}</span></li>)}</ul> : <p className="mute">No trades yet.</p>}</section></div>
}

const lab: Lab = {
  id: 'order-book', title: 'Trade against a real order book', track: 'trading', View,
  blurb: 'A matching engine with price-time priority. Send limit, market and cancel orders, watch your place in the queue, and see what happens when the market moves first.',
  goals: [
    { id: 'sweep', text: 'Empty two price levels with one market order' },
    { id: 'first', text: 'Be first in the queue at a new best price' },
    { id: 'nocross', text: 'In the fast market, send a limit price that looks safe on screen but would trade on arrival, and get no fill' },
  ],
  teach: 'An exchange keeps two sorted lists. **Price** comes first, then **time**. A new order at an old price joins the back. To be first, you must arrive early or offer a better price.\n\nA **market** order takes whatever is there, so a large one walks through levels. A **limit** order that reaches the other side also trades at once, at the waiting order\'s price. Any rest then waits.\n\nThe book you see is always old. If the market moves while your order travels, a safe price can trade. **Post-only** makes the exchange check on arrival, which a check in your own code cannot do.\n\nSimplifications: one exchange, no fees, no hidden orders, a fixed rival, and a tick of one cent. Real order types differ between exchanges: some move a post-only order to a safe price instead of refusing it. Educational only, not financial advice.',
  ask: 'You have 500 resting with 200 ahead of you. You want to change the order to 600. Should you replace it, or send a second order?',
  answer: 'Usually send a **second order** for 100. On most price-time exchanges, raising the quantity or changing the price gives the order a new time, so all 500 go to the back of the queue. A second order leaves the first 500 where they are, and only the extra 100 join the back.\n\nReducing the quantity normally keeps your place. Check the rule book of the exchange, because some futures markets share fills by size (**pro rata**) rather than by time. Also count both orders in your risk limit before you send the second one.',
}
export default lab

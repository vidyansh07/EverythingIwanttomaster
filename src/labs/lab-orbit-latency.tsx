import { useEffect, useState } from 'react'
import type { Lab, LabProps } from './index'

export const R = 6371, C = 299792.458, MU = 398600.4418, FIBRE = C * 2 / 3
const rad = (d: number) => d * Math.PI / 180
export const speed = (h: number) => Math.sqrt(MU / (R + h))
export const period = (h: number) => 2 * Math.PI * Math.sqrt((R + h) ** 3 / MU)
/** Angle at the Earth's centre between the point below the satellite and the edge of its coverage. */
export const coverAngle = (h: number, elev: number) => Math.acos(R * Math.cos(rad(elev)) / (R + h)) - rad(elev)
/** Distance from a ground point to a satellite that is `a` radians away along the surface. */
export const slant = (h: number, a: number) => Math.sqrt(R * R + (R + h) ** 2 - 2 * R * (R + h) * Math.cos(a))
/** Ground to satellite to ground and back, for a user at the edge of coverage. Milliseconds. */
export const edgeRtt = (h: number, elev: number) => 4 * slant(h, coverAngle(h, elev)) / C * 1000
/** Near-polar "streets of coverage" design: p planes of s satellites, with one seam where planes move in opposite directions. */
export function constellation(h: number, elev: number) {
  const l = coverAngle(h, elev); let best = { planes: 0, each: 0, total: Infinity }
  for (let s = 3; s <= 400; s++) {
    if (Math.PI / s >= l) continue
    const c = Math.acos(Math.cos(l) / Math.cos(Math.PI / s)), p = Math.max(1, Math.ceil((Math.PI + l - c) / (l + c) - 1e-9))
    if (p * s < best.total) best = { planes: p, each: s, total: p * s }
  }
  return best
}
export type Route = { sats: number[]; km: number; ms: number }
/** Shortest path in the plane of the two cities: up, along laser links, down. */
export function route(h: number, elev: number, D: number): Route {
  const l = coverAngle(h, elev), hop = 2 * Math.acos((R + 80) / (R + h)), done = (sats: number[], km: number) => ({ sats, km, ms: 2 * km / C * 1000 })
  let best: Route | null = null
  const see = (x: Route) => { if (!best || x.km < best.km) best = x }
  if (D / 2 <= l) see(done([0], 2 * slant(h, D / 2)))
  const far = Math.min(l, D / 2)
  for (let i = 0; i <= 200; i++) { const a = far * i / 200, arc = D - 2 * a, n = Math.max(1, Math.ceil(arc / hop)); see(done(Array.from({ length: n + 1 }, (_, j) => -arc / 2 + arc * j / n), 2 * slant(h, a) + n * 2 * (R + h) * Math.sin(arc / n / 2))) }
  return best!
}
export const CITIES: Record<string, [number, number]> = { Chicago: [41.88, -87.63], Frankfurt: [50.11, 8.68], Istanbul: [41.01, 28.98], Johannesburg: [-26.2, 28.05], London: [51.51, -.13], Madrid: [40.42, -3.7], Mumbai: [19.08, 72.88], 'New York': [40.71, -74.01], 'San Francisco': [37.77, -122.42], 'São Paulo': [-23.55, -46.63], Singapore: [1.35, 103.82], Sydney: [-33.87, 151.21], Tokyo: [35.68, 139.69] }
export function between(a: string, b: string) { const [p, q] = CITIES[a].map(rad), [r, s] = CITIES[b].map(rad); return 2 * Math.asin(Math.sqrt(Math.sin((r - p) / 2) ** 2 + Math.cos(p) * Math.cos(r) * Math.sin((s - q) / 2) ** 2)) }

const STEPS = 300, GEO = 35786, LIMIT = 50, MIN_ELEV = 25, MAX_ELEV = 70
export const altAt = (i: number) => { const h = 340 * (GEO / 340) ** (i / STEPS); return i === STEPS ? GEO : Math.round(h / 10) * 10 }
/** Fewest satellites that any slider setting allows inside the latency limit. */
export const fewest = () => { let n = Infinity; for (let i = 0; i <= STEPS; i++) for (let e = MIN_ELEV; e <= MAX_ELEV; e++) { const h = altAt(i); if (edgeRtt(h, e) <= LIMIT) n = Math.min(n, constellation(h, e).total) } return n }
let target = 0
const PRESETS: [string, number][] = [['Low, 550 km', 550], ['Medium, 8,000 km', 8000], ['GPS, 20,200 km', 20200], ['Geostationary', GEO]]
const nf = (x: number) => Math.round(x).toLocaleString('en-US'), at = (r: number, a: number): [number, number] => [r * Math.sin(a), -r * Math.cos(a)]

function Picture({ h, elev, D, a, b, r }: { h: number; elev: number; D: number; a: string; b: string; r: Route }) {
  const W = 360, H = 310, l = coverAngle(h, elev), pts = [at(R, -D / 2), at(R, D / 2), ...r.sats.map(s => at(R + h, s)), at(R, r.sats[0] - l), at(R, r.sats[0] + l), at(R, 0)]
  const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), k = Math.min((W - 70) / (x1 - x0), (H - 96) / Math.max(y1 - y0, 1)), ox = W / 2 - (x0 + x1) / 2 * k, oy = (H - 14) / 2 - (y0 + y1) / 2 * k
  const p = (rr: number, t: number) => { const [x, y] = at(rr, t); return [x * k + ox, y * k + oy] as const }, A = p(R, -D / 2), B = p(R, D / 2), S = r.sats.map(s => p(R + h, s)), e0 = p(R, r.sats[0] - l), e1 = p(R, r.sats[0] + l), big = D > Math.PI ? 1 : 0
  const clamp = (x: number) => Math.max(48, Math.min(W - 48, x)), swap = Math.abs(clamp(A[0]) - clamp(B[0])) < 96
  return <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${a} to ${b} through ${r.sats.length} satellite${r.sats.length > 1 ? 's' : ''} at ${nf(h)} km, drawn to scale`} style={{ display: 'block', width: '100%', maxHeight: 460, overflow: 'hidden' }}>
    <circle cx={ox} cy={oy} r={R * k} fill="var(--well)" stroke="var(--line)" /><circle cx={ox} cy={oy} r={(R + h) * k} fill="none" stroke="var(--mute)" strokeDasharray="3 6" />
    <path d={`M${S[0]}L${e0}A${R * k} ${R * k} 0 ${l * 2 > Math.PI ? 1 : 0} 1 ${e1}Z`} fill="var(--blue)" opacity=".16" />
    <path d={`M${A}A${R * k} ${R * k} 0 ${big} 1 ${B}`} fill="none" stroke="var(--warn)" strokeWidth="5" />
    <path d={`M${[A, ...S, B].join('L')}`} fill="none" stroke="var(--red)" strokeWidth="2.5" />
    {S.map((s, i) => <rect key={i} x={s[0] - 6} y={s[1] - 6} width="12" height="12" rx="2" fill="var(--ink)" stroke="var(--panel)" strokeWidth="2" />)}
    {([[A, a, 22], [B, b, swap ? 42 : 22]] as const).map(([q, name, dy]) => <g key={name}><circle cx={q[0]} cy={q[1]} r="6" fill="var(--act)" stroke="var(--panel)" strokeWidth="2" /><text x={clamp(q[0])} y={Math.min(H - 6, q[1] + dy)} textAnchor="middle" fill="var(--ink)" fontSize="17" fontWeight="600" stroke="var(--panel)" strokeWidth="4" paintOrder="stroke">{name}</text></g>)}
    <text x={W / 2} y="17" textAnchor="middle" fill="var(--mute)" fontSize="16">{nf(h)} km up, drawn to scale</text></svg>
}

function View({ win }: LabProps) {
  const [i, setI] = useState(250), [geoH, setH] = useState<number | null>(null), [elev, setElev] = useState(40), [a, setA] = useState('London'), [b, setB] = useState('New York'), [bend, setBend] = useState(1)
  const h = geoH ?? altAt(i), D = between(a, b), r = route(h, elev, D), fibre = 2 * D * R * bend / FIBRE * 1000, straight = 2 * D * R / FIBRE * 1000, c = constellation(h, elev), edge = edgeRtt(h, elev), l = coverAngle(h, elev), t = period(h), wins = r.ms < fibre, top = Math.max(r.ms, fibre)
  const inside = elev >= MIN_ELEV && edge <= LIMIT; if (inside) target ||= fewest()
  const least = inside && c.total <= target
  // Wait until the controls rest, so that dragging a slider past an answer does not count.
  useEffect(() => { const t = setTimeout(() => {
    if (r.ms < straight) win('beat')
    if (h <= 600 && D * R > 1000 && r.ms > straight) win('near')
    if (least) win('few')
  }, 600); return () => clearTimeout(t) }, [h, elev, a, b])
  const city = (label: string, v: string, set: (s: string) => void, not: string) => <label>{label}<select value={v} onChange={e => set(e.target.value)}>{Object.keys(CITIES).filter(x => x !== not).map(x => <option key={x}>{x}</option>)}</select></label>
  const fact = (name: string, v: string, sub?: string) => <div className="stack tight" style={{ gap: 2 }}><span className="mute">{name}</span><b className="num mid">{v}</b>{sub && <span className="mute">{sub}</span>}</div>
  return <div className="stack" style={{ gap: 24 }}><div className="two"><section className="panel stack"><Picture h={h} elev={elev} D={D} a={a} b={b} r={r} />
    <p className="mute">Thin line through the satellites: radio and laser links. Thick line along the ground: fibre. Shaded cone: the area that one satellite can serve.</p></section>
    <section className="panel stack"><div className="pairs">{city('From', a, setA, b)}{city('To', b, setB, a)}</div>
      <label>Altitude: {nf(h)} km<input type="range" min="0" max={STEPS} value={i} onChange={e => { setI(+e.target.value); setH(null) }} /></label>
      <div className="row" style={{ gap: 6 }}>{PRESETS.map(([n, x]) => <button key={n} aria-pressed={h === x} className="chip" onClick={() => { setH(x); setI(Math.round(STEPS * Math.log(x / 340) / Math.log(GEO / 340))) }}>{n}</button>)}</div>
      <label>Lowest usable angle above the horizon: {elev}°<input type="range" min="5" max={MAX_ELEV} value={elev} onChange={e => setElev(+e.target.value)} /></label>
      <label>Fibre route: {bend === 1 ? 'dead straight' : `${bend.toFixed(1)}× the straight distance`}<input type="range" min="1" max="2" step="0.1" value={bend} onChange={e => setBend(+e.target.value)} /></label></section></div>
    <div className="two"><section className="panel stack"><h3>Round trip, {a} to {b}</h3><p className="mute">{nf(D * R)} km apart along the surface.</p>
      {([['Satellites', r.ms, '#f2a48f', `${nf(r.km)} km one way, ${r.sats.length} satellite${r.sats.length > 1 ? 's' : ''}, at the speed of light`], ['Fibre', fibre, '#f3cf7a', `${nf(D * R * bend)} km one way, at two-thirds of the speed of light`]] as const).map(([n, ms, col, sub]) => <div key={n} className="stack tight"><div className="row between"><span>{n}</span><b className="num mid">{ms.toFixed(1)} ms</b></div><div style={{ height: 26, background: 'var(--well)', borderRadius: 4 }}><div style={{ width: `${ms / top * 100}%`, minWidth: 3, height: '100%', background: col, borderRadius: 4 }} /></div><small className="mute">{sub}</small></div>)}
      <p role="status"><b>{wins ? 'Satellites win' : 'Fibre wins'}</b> by {Math.abs(r.ms - fibre).toFixed(1)} ms.</p></section>
      <section className="panel stack"><h3>Cover the whole Earth</h3><div className="pairs">{fact('Satellites needed', nf(c.total), `${c.planes} planes of ${c.each}`)}{fact('Worst round trip', `${edge.toFixed(1)} ms`, 'user, satellite, nearby station, and back')}</div>
        <p className={inside ? 'good' : 'bad'}>{elev < MIN_ELEV ? `Goal 3 needs an angle of at least ${MIN_ELEV}°.` : edge > LIMIT ? `Over the limit of ${LIMIT} ms.` : least ? `${c.total} is the fewest that fits inside ${LIMIT} ms.` : `Inside the limit of ${LIMIT} ms. Can you use fewer satellites?`}</p>
        <div className="pairs">{fact('One orbit takes', t < 7200 ? `${(t / 60).toFixed(1)} min` : `${(t / 3600).toFixed(1)} h`)}{fact('Speed', `${speed(h).toFixed(2)} km/s`)}{fact('Coverage radius', `${nf(l * R)} km`, 'along the ground')}{fact('One satellite sees', `${((1 - Math.cos(l)) * 50).toFixed(l < .2 ? 2 : 1)}%`, 'of the Earth')}</div></section></div></div>
}

const lab: Lab = {
  id: 'orbit-latency', title: 'Choose an orbit and race the fibre', track: 'space', View,
  blurb: 'Move satellites from 340 km to 35,786 km. Geometry and the speed of light decide the delay, the coverage and how many you need.',
  goals: [
    { id: 'beat', text: 'Beat a dead straight fibre between two cities' },
    { id: 'near', text: 'At 600 km or lower, find two cities over 1,000 km apart where dead straight fibre still wins' },
    { id: 'few', text: 'Cover the Earth with the fewest satellites this design allows, with a worst round trip of 50 ms or less and a lowest angle of 25° or more' },
  ],
  teach: 'Light in glass travels at about two-thirds of its speed in empty space. A satellite route adds a climb and a descent, but then runs faster. So fibre wins short routes, and low satellites can win long ones. A higher minimum angle moves that line, because the first satellite must be closer to overhead.\n\nHeight is a trade. A high satellite sees more of the Earth, so you need fewer. But its signal travels further. The worst delay is not straight up: a user at the edge of coverage is much further from the satellite.\n\nSimplifications: a round Earth, circular orbits, satellites exactly where the route needs them, and no processing, queueing or air effects. The count uses an ideal near-polar design. It covers the ground but says nothing about capacity. A geostationary satellite stays above the equator, so it cannot serve the poles; the count at that height still assumes near-polar orbits.',
  ask: 'Your model says 66 satellites cover the Earth. Why would a broadband operator launch thousands?',
  answer: '**Coverage is not capacity.** One satellite in view is enough to connect, but everyone inside its area shares its radio spectrum. More satellites mean smaller areas, more reuse of the same frequencies and more bandwidth for each user.\n\nMore satellites also allow a higher minimum angle, which avoids trees and buildings and shortens the path. They provide spares and choices for routing. The cost is a larger launch and replacement programme, more handovers, and more collision avoidance. Size the network from demand in the busiest area, not from the coverage formula.',
}
export default lab

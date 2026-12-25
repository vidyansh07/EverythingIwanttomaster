import { useMemo, useState, type ReactNode } from 'react'
import type { Bug, Choice, Code as CodeG, Design, Estimate, Explain, Fill, Game, Match, Order, Output, Sim, Sort, Trace } from '../types'
import { levelName, typeName } from '../content'
import { shuffle } from '../progress'
import { recordGame } from '../store'
import type { Sure } from '../schedule'
import { Checklist, Code, Md, Meter, Reveal, mmss, paint, useClock } from '../ui'
import { judgeDesign, near, orderScore, parseNumber, same, sameOutput, simScore } from './score'
import { runCode, type TestResult } from './run'

type P<G> = { g: G; done: boolean; submit: (score: number, sure?: Sure) => void }

/** The answer buttons ask for confidence at the same time. Being sure and wrong is the most useful thing to find. */
const Submit = ({ ready, on, wait }: { ready: boolean; on: (s: Sure) => void; wait: string }) => <div className="stack tight">
  <p className="mute">{ready ? 'Lock it in. How sure are you?' : wait}</p>
  <div className="row">{(['Guessing', 'Fairly sure', 'Certain'] as const).map((t, i) => <button key={t} className={i === 1 ? 'main' : ''} disabled={!ready} onClick={() => on(i as Sure)}>{t}</button>)}</div>
</div>

function ChoiceView({ g, done, submit }: P<Choice>) {
  const opts = useMemo(() => shuffle(g.options), [g]), multi = g.options.filter(o => o.ok).length > 1, [on, set] = useState<number[]>([])
  const score = () => { const right = opts.filter((o, i) => !!o.ok === on.includes(i)).length; return multi ? (right === opts.length ? 1 : Math.max(0, right / opts.length - 0.25)) : opts[on[0]].ok ? 1 : 0 }
  return <>{g.code && <Code code={g.code} lang={g.lang} />}
    <div className="stack tight">{opts.map((o, i) => <button key={i} className={`opt ${done && (o.ok ? 'right' : on.includes(i) ? 'wrong' : '')}`} disabled={done} aria-pressed={on.includes(i)} onClick={() => set(multi ? on.includes(i) ? on.filter(x => x !== i) : [...on, i] : [i])}>
      <Md inline>{o.t}</Md>{done && <small><b>{o.ok ? 'Right. ' : 'Not this. '}</b><Md inline>{o.why}</Md></small>}</button>)}</div>
    {!done && <Submit ready={on.length > 0} wait={multi ? 'Select every answer that applies.' : 'Pick one answer.'} on={s => submit(score(), s)} />}</>
}

function FillView({ g, done, submit }: P<Fill>) {
  const [v, set] = useState<string[]>(() => g.blanks.map(() => '')), [at, setAt] = useState(0)
  const bank = useMemo(() => g.bank && shuffle([...g.blanks.map(b => b[0]), ...g.bank]), [g])
  const used = (w: string) => v.filter(x => x === w).length >= (bank?.filter(x => x === w).length ?? 0)
  const put = (i: number, w: string) => { const n = v.map((x, j) => j === i ? w : x); set(n); const e = n.findIndex(x => !x); if (bank && w && e >= 0) setAt(e) }
  const seen = new Set<number>()
  return <><div className={`filltext ${g.lang && g.lang !== 'text' ? 'is-code' : ''}`}>{g.text.trimEnd().split(/(___\d+___)/).map((p, k) => {
    const m = p.match(/^___(\d+)___$/); if (!m) return g.lang && g.lang !== 'text' ? <span key={k} dangerouslySetInnerHTML={{ __html: paint(p, g.lang) }} /> : <Md inline key={k}>{p.replace(/^\s+|\s+$/g, s => s.replace(/ /g, ' '))}</Md>
    const i = +m[1] - 1, ok = same(v[i], g.blanks[i]), c = `slot ${v[i] ? 'full' : ''} ${done ? ok ? 'right' : 'wrong' : ''}`, again = seen.has(i); seen.add(i)
    if (again) return <span key={k} className={c}>{v[i] || '…'}</span>
    return <span key={k}>{bank ? <button className={c} disabled={done} aria-pressed={at === i} aria-label={`Blank ${i + 1}: ${v[i] || 'empty'}`} style={at === i && !done ? { borderColor: 'var(--blue)' } : {}} onClick={() => { if (v[i]) put(i, ''); setAt(i) }}>{v[i] || i + 1}</button>
      : <input className={c} disabled={done} value={v[i]} aria-label={`Blank ${i + 1}`} autoCapitalize="off" autoCorrect="off" spellCheck={false} onChange={e => put(i, e.target.value)} />}{done && !ok && <b className="good"> {g.blanks[i][0]}</b>}</span>
  })}</div>
    {bank && !done && <div className="row" aria-label="Word bank">{bank.map((w, i) => <button key={i} className="chip" disabled={used(w)} onClick={() => put(at, w)}><code>{w}</code></button>)}</div>}
    {!done && <Submit ready={v.every(x => x.trim())} wait={bank ? 'Tap a word to place it. Tap a filled blank to clear it.' : 'Type an answer in every blank.'} on={s => submit(v.filter((x, i) => same(x, g.blanks[i])).length / v.length, s)} />}</>
}

function MatchView({ g, done, submit }: P<Match>) {
  const right = useMemo(() => shuffle([...g.pairs.map(p => p.r), ...(g.decoys ?? [])]), [g]), left = useMemo(() => shuffle(g.pairs), [g])
  const [m, set] = useState<Record<string, string>>({}), [arm, setArm] = useState<string | null>(null)
  const no = (r: string) => { const i = left.findIndex(p => m[p.l] === r); return i < 0 ? '' : String(i + 1) }
  return <><div className="pairs"><div>{left.map((p, i) => <button key={p.l} disabled={done} className={`opt ${done ? m[p.l] === p.r ? 'right' : 'wrong' : ''}`} aria-pressed={arm === p.l} onClick={() => { setArm(p.l); if (m[p.l]) { const n = { ...m }; delete n[p.l]; set(n) } }}><span><b>{i + 1}</b>  <Md inline>{p.l}</Md></span>{done && m[p.l] !== p.r && <small>Goes with: <Md inline>{p.r}</Md></small>}</button>)}</div>
    <div>{right.map(r => <button key={r} className="opt" disabled={done || !arm} onClick={() => { if (!arm) return; const n = Object.fromEntries(Object.entries(m).filter(([, x]) => x !== r)); n[arm] = r; set(n); setArm(left.find(p => !n[p.l])?.l ?? null) }}><span>{no(r) && <><b>{no(r)}</b>  </>}<Md inline>{r}</Md></span></button>)}</div></div>
    {!done && <Submit ready={left.every(p => m[p.l])} wait="Tap an item on the left, then its partner on the right." on={s => submit(left.filter(p => m[p.l] === p.r).length / left.length, s)} />}</>
}

function OrderView({ g, done, submit }: P<Order>) {
  const [o, set] = useState(() => { const ix = g.items.map((_, i) => i); let a = shuffle(ix); while (a.every((x, i) => x === i)) a = shuffle(ix); return a })
  const move = (i: number, d: number) => { const n = [...o]; [n[i], n[i + d]] = [n[i + d], n[i]]; set(n) }
  return <><ol className="ordered">{o.map((x, i) => <li key={x} className={done ? x === i ? 'right' : 'wrong' : ''}><b className="num">{i + 1}</b><Md inline>{g.items[x]}</Md>{done ? <span>{x !== i && `Should be ${x + 1}`}</span> : <span className="row" style={{ flexWrap: 'nowrap', gap: 4 }}><button disabled={!i} aria-label="Move up" onClick={() => move(i, -1)}>↑</button><button disabled={i === o.length - 1} aria-label="Move down" onClick={() => move(i, 1)}>↓</button></span>}</li>)}</ol>
    {!done && <Submit ready wait="" on={s => submit(orderScore(o), s)} />}</>
}

function SortView({ g, done, submit }: P<Sort>) {
  const items = useMemo(() => shuffle(g.items), [g]), [at, set] = useState<Record<number, number>>({}), [arm, setArm] = useState<number | null>(0)
  const drop = (b: number) => { if (arm === null || done) return; const n = { ...at, [arm]: b }; set(n); const e = items.findIndex((_, i) => n[i] === undefined); setArm(e < 0 ? null : e) }
  const chip = (i: number) => <button key={i} className={`chip ${done ? items[i].b === at[i] ? 'right' : 'wrong' : ''}`} disabled={done} aria-pressed={arm === i} onClick={() => setArm(i)}><Md inline>{items[i].t}</Md>{done && <small style={{ display: 'block' }}>{items[i].b !== at[i] && <b>{g.buckets[items[i].b]}. </b>}{items[i].why && <Md inline>{items[i].why}</Md>}</small>}</button>
  const loose = items.map((_, i) => i).filter(i => at[i] === undefined)
  return <>{loose.length > 0 && <div className="stack tight">{loose.map(chip)}</div>}
    <div className="buckets">{g.buckets.map((b, k) => <div key={b} className={`bucket ${arm !== null && !done ? 'armed' : ''}`} onClick={e => { if (e.target === e.currentTarget) drop(k) }}><button disabled={done || arm === null} onClick={() => drop(k)}>{b}</button>{items.map((_, i) => i).filter(i => at[i] === k).map(chip)}</div>)}</div>
    {!done && <Submit ready={!loose.length} wait="The outlined item is selected. Tap the group it belongs to." on={s => submit(items.filter((x, i) => x.b === at[i]).length / items.length, s)} />}</>
}

function BugView({ g, done, submit }: P<Bug>) {
  const lines = g.code.trimEnd().split('\n'), bad = lines.findIndex(l => l.trim() === g.bug.trim()), [on, set] = useState<number | null>(null)
  return <><div className="codebox">{lines.map((l, i) => <button key={i} className={`codeline ${done ? i === bad ? 'right' : i === on ? 'wrong' : '' : ''}`} disabled={done || !l.trim()} aria-pressed={on === i} aria-label={`Line ${i + 1}: ${l}`} onClick={() => set(i)}><span>{i + 1}</span><code dangerouslySetInnerHTML={{ __html: paint(l, g.lang) || ' ' }} /></button>)}</div>
    {done ? <div className="stack tight"><h4>The fix</h4><Md>{g.fix}</Md></div> : <Submit ready={on !== null} wait="Tap the line that causes the problem." on={s => submit(on === bad ? 1 : 0, s)} />}</>
}

function OutputView({ g, done, submit }: P<Output>) {
  const [v, set] = useState('')
  return <><Code code={g.code} lang={g.lang} /><label>What does it print?<textarea className="editor" style={{ minHeight: 76 }} disabled={done} value={v} spellCheck={false} onChange={e => set(e.target.value)} /></label>
    {done ? <div className="stack tight"><h4>It prints</h4><Code code={g.answer} /></div> : <Submit ready={!!v.trim()} wait="Type the exact output. Line breaks count." on={s => submit(sameOutput(v, g.answer) ? 1 : 0, s)} />}</>
}

const nice = (n: number) => Math.abs(n) >= 1e15 || (Math.abs(n) < 0.001 && n !== 0) ? n.toExponential(2) : n.toLocaleString('en', { maximumFractionDigits: 3 })
function EstimateView({ g, done, submit }: P<Estimate>) {
  const [v, set] = useState(''), n = parseNumber(v)
  return <><label>Your estimate, in {g.unit}<input value={v} disabled={done} inputMode="text" autoComplete="off" placeholder="1.5e9, 40k and 2.5M all work" onChange={e => set(e.target.value)} style={{ width: 'min(100%, 360px)' }} /></label>
    {v && <p className="mute">{Number.isFinite(n) ? `Read as ${nice(n)} ${g.unit}` : 'That is not a number yet.'}</p>}
    {done ? <div className="stack tight"><h4>{nice(g.answer)} {g.unit}</h4><ol className="md">{g.steps.map((s, i) => <li key={i}><Md inline>{s}</Md></li>)}</ol></div> : <Submit ready={Number.isFinite(n)} wait={g.within > 1.05 ? `Anything within ${g.within}× of the answer counts.` : 'Work it out, then type a number.'} on={s => submit(near(n, g.answer, g.within) ? 1 : near(n, g.answer, Math.max(2, g.within * g.within)) ? 0.4 : 0, s)} />}</>
}

function TraceView({ g, done, submit }: P<Trace>) {
  const [i, setI] = useState(0), [got, setGot] = useState<boolean[]>([]), [v, set] = useState(''), opts = useMemo(() => g.steps.map(s => s.options && shuffle(s.options)), [g])
  const s = g.steps[i], shown = got.length > i
  const answer = (x: string) => { set(x); setGot([...got, same(x, s.a)]) }
  const next = () => { if (i + 1 < g.steps.length) { setI(i + 1); set('') } else submit(got.filter(Boolean).length / g.steps.length) }
  return <><Md className="well">{g.setup}</Md>
    {g.steps.slice(0, done ? undefined : i).map((p, k) => <div key={k} className="mute"><b className={got[k] ? 'good' : 'bad'}>{got[k] ? 'Right' : 'Missed'}.</b> <Md inline>{p.q}</Md> <b><Md inline>{p.a[0]}</Md></b></div>)}
    {!done && <div className="stack tight"><h4>Step {i + 1} of {g.steps.length}</h4><Md>{s.q}</Md>
      {opts[i] ? <div className="stack tight">{opts[i].map(o => <button key={o} className={`opt ${shown ? s.a.includes(o) ? 'right' : o === v ? 'wrong' : '' : ''}`} disabled={shown} onClick={() => answer(o)}><Md inline>{o}</Md></button>)}</div>
        : <form className="row" onSubmit={e => { e.preventDefault(); if (!shown && v.trim()) answer(v) }}><input value={v} disabled={shown} aria-label="Your answer" autoCapitalize="off" autoComplete="off" onChange={e => set(e.target.value)} /><button disabled={shown || !v.trim()}>Check step</button></form>}
      {shown && <div className={`result ${got[i] ? 'ok' : 'no'} stack tight`}>{!got[i] && <p><b>Answer:</b> <Md inline>{s.a[0]}</Md></p>}<Md>{s.why}</Md><div><button className="main" autoFocus onClick={next}>{i + 1 < g.steps.length ? 'Next step' : 'Finish'}</button></div></div>}</div>}</>
}

function SimView({ g, done, submit }: P<Sim>) {
  const [at, setAt] = useState(g.start), [m, setM] = useState(() => Object.fromEntries(g.meters.map(x => [x.id, x.start]))), [log, setLog] = useState<{ did: string; say: string }[]>([])
  const n = g.nodes[at], choices = useMemo(() => n.choices && shuffle(n.choices), [n]), last = log.at(-1)
  const go = (c: NonNullable<typeof choices>[number]) => { setM(x => { const y = { ...x }; for (const [k, d] of Object.entries(c.fx ?? {})) y[k] = Math.max(0, Math.min(100, y[k] + d)); return y }); setLog([...log, { did: c.t, say: c.say }]); setAt(c.to); const e = g.nodes[c.to].end; if (e) submit(simScore(e)) }
  return <><div className="row between"><p className="mute">You are the {g.role[0].toLowerCase() + g.role.slice(1)}</p></div>
    <div className="buckets">{g.meters.map(x => <div key={x.id} className="stack tight"><div className="row between"><span>{x.label}</span><b className="num">{m[x.id]}</b></div><Meter v={m[x.id] / 100} label={x.label} low={m[x.id] < 30} /></div>)}</div>
    {last && <div className="well stack tight"><p className="mute">You chose: <Md inline>{last.did}</Md></p><Md>{last.say}</Md></div>}
    <Md className="lead">{n.text}</Md>
    {choices && <div className="stack tight">{choices.map(c => <button key={c.t} className="opt" onClick={() => go(c)}><Md inline>{c.t}</Md></button>)}</div>}
    {done && log.length > 1 && <details><summary>Replay your decisions</summary><ol className="md">{log.map((l, i) => <li key={i}><b><Md inline>{l.did}</Md></b> <Md inline>{l.say}</Md></li>)}</ol></details>}</>
}

function DesignView({ g, done, submit }: P<Design>) {
  const [on, set] = useState<string[]>([]), r = judgeDesign(g, on), parts = useMemo(() => shuffle(g.parts), [g])
  return <><div className="well"><h4>It must</h4><ul className="md" style={{ marginBlock: 6 }}>{g.needs.map(n => <li key={n}><Md inline>{n}</Md></li>)}</ul></div>
    <div className="row between"><b>{r.cost} of {g.budget} {g.unit} used</b>{r.over && <b className="bad">Over budget</b>}</div><Meter v={r.cost / g.budget} label="Budget used" low={r.over} />
    <div className="grid" style={{ gap: 8 }}>{parts.map(p => <button key={p.id} className={`opt ${done && g.model.includes(p.id) ? 'right' : ''}`} disabled={done} aria-pressed={on.includes(p.id)} onClick={() => set(on.includes(p.id) ? on.filter(x => x !== p.id) : [...on, p.id])}><span className="row between" style={{ flexWrap: 'nowrap' }}><b>{p.name}</b><span className="num">{p.cost}</span></span><small>{p.note}</small></button>)}</div>
    {done ? <div className="stack tight"><h4>How your design held up</h4>{r.over && <p className="bad">It went over budget, so it scores nothing.</p>}{r.checks.map(c => <div key={c.label} className={`result ${c.pass ? 'ok' : 'no'}`}><b>{c.pass ? 'Holds: ' : 'Fails: '}{c.label}</b><Md>{c.why}</Md></div>)}<p className="mute">The green parts are one design that passes. Others may too.</p></div>
      : <Submit ready={on.length > 0 && !r.over} wait={r.over ? 'Remove something to get back under budget.' : 'Choose the parts you would build with.'} on={s => submit(judgeDesign(g, on).score, s)} />}</>
}

function CodeView({ g, done, submit }: P<CodeG>) {
  const [src, set] = useState(g.starter), [res, setRes] = useState<{ results: TestResult[]; error?: string } | null>(null), [busy, setBusy] = useState(false), [h, setH] = useState(0), [gave, setGave] = useState(false)
  const run = async () => { setBusy(true); const r = await runCode(g, src); setBusy(false); setRes(r); if (!done && !r.error && r.results.length === g.tests.length && r.results.every(x => x.pass)) submit(Math.max(0.6, 1 - h * 0.1)) }
  const passed = res?.results.filter(x => x.pass).length ?? 0
  return <><label>Your solution, in JavaScript so that it runs here. The Python version is shown afterwards.<textarea className="editor" value={src} spellCheck={false} autoCapitalize="off" autoCorrect="off" onChange={e => set(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); run() } }} /></label>
    <div className="row"><button className="main" disabled={busy} onClick={run}>{busy ? 'Running…' : 'Run tests'}</button>{h < g.hints.length && !done && <button onClick={() => setH(h + 1)}>Hint {h + 1} of {g.hints.length} (costs 10%)</button>}{!done && <button className="plain" onClick={() => { setGave(true); submit(0) }}>Give up and show the solution</button>}<span className="mute">Ctrl or Cmd + Enter runs the tests.</span></div>
    {g.hints.slice(0, h).map((x, i) => <Md key={i} className="well">{x}</Md>)}
    {res && <div className={`result stack tight ${passed === g.tests.length && !res.error ? 'ok' : 'no'}`} role="status"><b>{res.error ?? `${passed} of ${g.tests.length} tests pass`}</b>{res.results.map((r, i) => !r.pass && <div key={i} className="scroll"><code>{g.fn}({g.tests[i].in.map(a => JSON.stringify(a)).join(', ').slice(0, 300)})</code><br />expected <code>{JSON.stringify(g.tests[i].out).slice(0, 200)}</code>, got <code>{r.error ?? r.got?.slice(0, 200)}</code></div>).filter(Boolean).slice(0, 3)}</div>}
    {done && <div className="stack"><p><b>Complexity:</b> <Md inline>{g.complexity}</Md></p><details open={gave}><summary>Python solution</summary><Code code={g.python} lang="python" /></details><details><summary>JavaScript solution</summary><Code code={g.solution} lang="javascript" /></details><div className="well stack tight"><h4>How to say it in the interview</h4><Md>{g.say}</Md></div></div>}</>
}

function ExplainView({ g, done, submit }: P<Explain>) {
  const [phase, set] = useState<'ready' | 'talk' | 'score'>('ready'), { s, reset } = useClock(phase === 'talk'), [c, setC] = useState<boolean[]>([]), left = g.seconds - s
  return <><p><b>Your audience:</b> {g.audience}</p>
    {phase === 'ready' && <div className="row"><button className="main" onClick={() => { reset(); set('talk') }}>Start talking ({mmss(g.seconds)})</button><span className="mute">Say it out loud. Record yourself on your phone if you can.</span></div>}
    {phase === 'talk' && <div className="row"><span className={`clock ${left < 0 ? 'bad' : ''}`} role="timer">{mmss(left)}</span><button className="main" onClick={() => set('score')}>I am done</button></div>}
    {phase === 'score' && <><h4>Score yourself honestly: tick only what you actually said</h4><Checklist items={g.rubric} value={c} onChange={v => { if (!done) setC(v) }} />{!done && <div><button className="main" onClick={() => submit(g.rubric.filter((_, i) => c[i]).length / g.rubric.length)}>Save my score</button></div>}</>}
    {done && <div className="well stack tight"><h4>A strong answer</h4><Md>{g.model}</Md></div>}</>
}

const VIEWS: { [K in Game['type']]: (p: P<Extract<Game, { type: K }>>) => ReactNode } = { choice: ChoiceView, fill: FillView, match: MatchView, order: OrderView, sort: SortView, bug: BugView, output: OutputView, estimate: EstimateView, trace: TraceView, sim: SimView, design: DesignView, code: CodeView, explain: ExplainView }

export function GameView({ gid, game, onDone, next }: { gid: string; game: Game; onDone?: (score: number) => void; next?: ReactNode }) {
  const [round, setRound] = useState(0)
  return <Round key={`${gid}${round}`} gid={gid} game={game} onDone={onDone} next={next} again={onDone ? undefined : () => setRound(round + 1)} />
}
function Round({ gid, game: g, onDone, next, again }: { gid: string; game: Game; onDone?: (s: number) => void; next?: ReactNode; again?: () => void }) {
  const [res, set] = useState<{ score: number; sure?: Sure; xp: number } | null>(null), V = VIEWS[g.type] as (p: P<Game>) => ReactNode
  const submit = (score: number, sure?: Sure) => { if (res) return; set({ score, sure, xp: recordGame(gid, score, sure) }); onDone?.(score) }
  const good = !!res && res.score >= 0.8
  return <article className="panel stack">
    <header className="stack tight"><div className="row"><span className="tag">{typeName[g.type]}</span><span className={`tag ${g.level > 4 ? 'hot' : ''}`}>{levelName[g.level]}</span></div><h3>{g.title}</h3></header>
    <Md>{g.prompt}</Md>
    {g.hint && !res && <Reveal label="Give me a hint"><Md className="well">{g.hint}</Md></Reveal>}
    <V g={g} done={!!res} submit={submit} />
    {res && <div className={`result stack tight ${good ? 'ok' : 'no'}`} role="status"><h4>{good ? res.sure === 0 ? 'Right, by a guess. It will come back soon to make it solid.' : 'Solved.' : res.sure === 2 ? 'You were certain, and it was wrong. This is the best thing you will learn today.' : res.score >= 0.4 ? 'Partly right.' : 'Not yet.'} {res.xp > 0 && `+${res.xp} points`}</h4>{res.xp < 0 && <p className="mute">A retry within ten minutes is practice, so it does not change your record.</p>}<Md>{g.why}</Md><div className="row">{next}{again && <button onClick={again}>Try again</button>}</div></div>}
  </article>
}

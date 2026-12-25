import { useEffect, useRef, useState } from 'react'
import type { Lab, LabProps } from './index'

// ---------- Language: let, assignment, while, print, numbers, + - * / %, comparisons ----------
export type Token = { kind: 'num' | 'name' | 'word' | 'op' | 'end'; text: string; at: number }
export type Expr = { t: 'num'; v: number } | { t: 'var'; name: string; at: number } | { t: 'neg'; e: Expr } | { t: 'bin'; op: string; l: Expr; r: Expr }
export type Stmt = { t: 'let' | 'set'; name: string; e: Expr; at: number } | { t: 'print'; e: Expr } | { t: 'while'; c: Expr; body: Stmt[] }
export type Instr = { op: string; n?: number; name?: string }
export type Result = { out: string[]; steps: number; hits: number[]; error?: string; endless?: boolean }

export class LangError extends Error { at: number; constructor(msg: string, at: number) { super(msg); this.at = at } }
const WORDS = ['let', 'while', 'print']

export function lex(src: string): Token[] {
  const out: Token[] = []; let i = 0
  while (i < src.length) {
    const s = src.slice(i), skip = /^(\s+|\/\/[^\n]*)/.exec(s)
    if (skip) { i += skip[0].length; continue }
    const num = /^\d+(\.\d+)?/.exec(s), name = /^[A-Za-z_]\w*/.exec(s), op = /^(<=|>=|==|!=|[-+*/%<>=(){};])/.exec(s)
    const text = (num ?? name ?? op)?.[0]
    if (!text) throw new LangError(`I do not know the character "${src[i]}"`, i)
    out.push({ kind: num ? 'num' : name ? (WORDS.includes(text) ? 'word' : 'name') : 'op', text, at: i }); i += text.length
  }
  return [...out, { kind: 'end', text: 'end of program', at: src.length }]
}

/** Recursive descent parser. It also checks that every name is declared, once, and in scope. */
export function parse(tokens: Token[]): Stmt[] {
  let i = 0, depth = 0; const declared = new Set<string>(), scopes: Set<string>[] = [new Set()]
  const peek = () => tokens[i], is = (x: string) => peek().text === x && peek().kind !== 'end'
  const need = (x: string, where: string) => { if (!is(x)) throw new LangError(`Expected "${x}" ${where}, but found ${peek().kind === 'end' ? 'the end of the program' : `"${peek().text}"`}`, peek().at); i++ }
  const known = (n: Token) => { if (!scopes.some(s => s.has(n.text))) throw new LangError(declared.has(n.text) ? `"${n.text}" only exists inside the loop that declares it` : `"${n.text}" is not declared. Write let ${n.text} = ... first`, n.at) }
  const deeper = <T,>(f: () => T): T => { if (++depth > 60) throw new LangError('This is nested too deeply', peek().at); const r = f(); depth--; return r }
  const unary = (): Expr => deeper(() => {
    const k = peek()
    if (is('-')) { i++; return { t: 'neg', e: unary() } }
    if (is('(')) { i++; const e = compare(); need(')', 'to close the bracket'); return e }
    if (k.kind === 'num') { i++; return { t: 'num', v: +k.text } }
    if (k.kind === 'name') { known(k); i++; return { t: 'var', name: k.text, at: k.at } }
    throw new LangError(`Expected a number or a name, but found ${k.kind === 'end' ? 'the end of the program' : `"${k.text}"`}`, k.at)
  })
  const level = (ops: string[], next: () => Expr) => (): Expr => { let l = next(); while (peek().kind === 'op' && ops.includes(peek().text)) { const op = tokens[i++].text; l = { t: 'bin', op, l, r: next() } } return l }
  const compare = level(['<', '<=', '>', '>=', '==', '!='], level(['+', '-'], level(['*', '/', '%'], unary)))
  const statement = (): Stmt => {
    const k = peek()
    if (is('print')) { i++; const e = compare(); need(';', 'after the value to print'); return { t: 'print', e } }
    if (is('while')) { i++; const c = compare(); need('{', 'to open the loop body'); scopes.push(new Set()); const body = deeper(() => block(true)); scopes.pop(); need('}', 'to close the loop'); return { t: 'while', c, body } }
    const isLet = is('let'); if (isLet) i++
    const name = peek(); if (name.kind !== 'name') throw new LangError(isLet ? 'Expected a name after let' : `A statement starts with let, while, print or a name, not "${k.text}"`, name.at)
    if (!isLet) known(name); else if (declared.has(name.text)) throw new LangError(`"${name.text}" is already declared. To change it, leave out let`, name.at)
    i++; need('=', `after "${name.text}"`); const e = compare(); need(';', 'at the end of the statement')
    if (isLet) { declared.add(name.text); scopes.at(-1)!.add(name.text) }
    return { t: isLet ? 'let' : 'set', name: name.text, e, at: name.at }
  }
  const block = (inner: boolean) => { const b: Stmt[] = []; while (peek().kind !== 'end' && !(inner && is('}'))) b.push(statement()); return b }
  return block(false)
}

// ---------- Optimiser ----------
const calc = (op: string, a: number, b: number) => { switch (op) { case '+': return a + b; case '-': return a - b; case '*': return a * b; case '/': return a / b; case '%': return a % b; case '<': return +(a < b); case '<=': return +(a <= b); case '>': return +(a > b); case '>=': return +(a >= b); case '==': return +(a === b); default: return +(a !== b) } }
const num = (v: number): Expr => ({ t: 'num', v }), same = (e: Expr, v: number) => e.t === 'num' && e.v === v
const mapE = (e: Expr, f: (e: Expr) => Expr): Expr => f(e.t === 'neg' ? { ...e, e: mapE(e.e, f) } : e.t === 'bin' ? { ...e, l: mapE(e.l, f), r: mapE(e.r, f) } : e)
const mapS = (b: Stmt[], f: (e: Expr) => Expr): Stmt[] => b.map(s => s.t === 'while' ? { ...s, c: mapE(s.c, f), body: mapS(s.body, f) } : { ...s, e: mapE(s.e, f) })
const walkS = (b: Stmt[], f: (s: Stmt) => void) => b.forEach(s => { f(s); if (s.t === 'while') walkS(s.body, f) })
const vars = (e: Expr): string[] => e.t === 'var' ? [e.name] : e.t === 'neg' ? vars(e.e) : e.t === 'bin' ? [...vars(e.l), ...vars(e.r)] : []
/** Division can stop the program, so the optimiser may not delete it or move it unless the divisor is a non-zero number. */
export const canFail = (e: Expr): boolean => e.t === 'neg' ? canFail(e.e) : e.t === 'bin' ? canFail(e.l) || canFail(e.r) || ('/%'.includes(e.op) && !(e.r.t === 'num' && e.r.v !== 0)) : false
export const show = (e: Expr): string => e.t === 'num' ? String(e.v) : e.t === 'var' ? e.name : e.t === 'neg' ? `-${show(e.e)}` : `(${show(e.l)} ${e.op} ${show(e.r)})`

export function optimise(prog: Stmt[]): { prog: Stmt[]; log: string[] } {
  const log: string[] = []
  const fold = (e: Expr): Expr => {
    if (e.t === 'neg' && e.e.t === 'num') return num(-e.e.v)
    if (e.t !== 'bin') return e
    if (e.l.t === 'num' && e.r.t === 'num') { if ('/%'.includes(e.op) && e.r.v === 0) return e; const v = calc(e.op, e.l.v, e.r.v); if (!Number.isFinite(v)) return e; log.push(`Folded ${show(e)} into ${v}`); return num(v) }
    const keep = (e.op === '+' && same(e.r, 0)) || (e.op === '-' && same(e.r, 0)) || ('*/'.includes(e.op) && same(e.r, 1)) ? e.l : (e.op === '+' && same(e.l, 0)) || (e.op === '*' && same(e.l, 1)) ? e.r : null
    if (keep) { log.push(`Simplified ${show(e)} to ${show(keep)}`); return keep } return e
  }
  const simplify = (p: Stmt[]) => {
    for (let before = -1; before !== log.length;) {
      before = log.length
      const changed = new Set<string>(), fixed = new Map<string, number>(), reads = new Set<string>(), unsafe = new Set<string>()
      p = mapS(p, fold)
      walkS(p, s => { if (s.t === 'set') changed.add(s.name) }); walkS(p, s => { if (s.t === 'let' && s.e.t === 'num' && !changed.has(s.name)) fixed.set(s.name, s.e.v) })
      p = mapS(p, e => { if (e.t === 'var' && fixed.has(e.name)) { const line = `Replaced ${e.name} with ${fixed.get(e.name)}, because it never changes`; if (!log.includes(line)) log.push(line); return num(fixed.get(e.name)!) } return e })
      walkS(p, s => { vars(s.t === 'while' ? s.c : s.e).forEach(v => reads.add(v)); if ((s.t === 'let' || s.t === 'set') && canFail(s.e)) unsafe.add(s.name) })
      const prune = (b: Stmt[]): Stmt[] => b.flatMap((s): Stmt[] => {
        if (s.t === 'while') { if (same(s.c, 0)) { log.push('Removed a loop that can never start'); return [] } return [{ ...s, body: prune(s.body) }] }
        if (s.t !== 'print' && !reads.has(s.name) && !unsafe.has(s.name)) { log.push(`Removed ${s.t === 'let' ? 'let ' : ''}${s.name} = ${show(s.e)}, because nothing reads ${s.name}`); return [] }
        return [s]
      })
      p = prune(p)
    }
    return p
  }
  let temp = 0
  // Outer loops first, so that a value moves as far out as it can.
  const hoist = (b: Stmt[]): Stmt[] => b.flatMap((s): Stmt[] => {
    if (s.t !== 'while') return [s]
    const written = new Set<string>(), moved = new Map<string, string>(), before: Stmt[] = []
    walkS(s.body, x => { if (x.t === 'let' || x.t === 'set') written.add(x.name) })
    const lift = (e: Expr): Expr => {
      if ((e.t === 'bin' || e.t === 'neg') && !canFail(e) && vars(e).length && vars(e).every(v => !written.has(v))) {
        const key = show(e); if (!moved.has(key)) { const name = `$${++temp}`; moved.set(key, name); before.push({ t: 'let', name, e, at: 0 }); log.push(`Moved ${key} out of the loop, into ${name}`) }
        return { t: 'var', name: moved.get(key)!, at: 0 }
      }
      return e.t === 'neg' ? { ...e, e: lift(e.e) } : e.t === 'bin' ? { ...e, l: lift(e.l), r: lift(e.r) } : e
    }
    const liftS = (x: Stmt[]): Stmt[] => x.map(y => y.t === 'while' ? { ...y, c: lift(y.c), body: liftS(y.body) } : { ...y, e: lift(y.e) })
    const c = lift(s.c), body = liftS(s.body)
    return [...before, { ...s, c, body: hoist(body) }]
  })
  const done = simplify(hoist(simplify(prog)))
  return { prog: done, log }
}

// ---------- Bytecode and stack machine ----------
const OPS: Record<string, string> = { '+': 'ADD', '-': 'SUB', '*': 'MUL', '/': 'DIV', '%': 'MOD', '<': 'LT', '<=': 'LE', '>': 'GT', '>=': 'GE', '==': 'EQ', '!=': 'NE' }
const SYMBOL = Object.fromEntries(Object.entries(OPS).map(([k, v]) => [v, k]))
export function compile(prog: Stmt[]): Instr[] {
  const code: Instr[] = []
  const ex = (e: Expr) => { if (e.t === 'num') code.push({ op: 'PUSH', n: e.v }); else if (e.t === 'var') code.push({ op: 'LOAD', name: e.name }); else if (e.t === 'neg') { ex(e.e); code.push({ op: 'NEG' }) } else { ex(e.l); ex(e.r); code.push({ op: OPS[e.op] }) } }
  const st = (s: Stmt) => {
    if (s.t === 'print') { ex(s.e); code.push({ op: 'PRINT' }) }
    else if (s.t === 'while') { const top = code.length; ex(s.c); const exit: Instr = { op: 'JUMP_IF_0' }; code.push(exit); s.body.forEach(st); code.push({ op: 'JUMP', n: top }); exit.n = code.length }
    else { ex(s.e); code.push({ op: 'STORE', name: s.name }) }
  }
  prog.forEach(st); code.push({ op: 'HALT' }); return code
}
export type VM = { pc: number; stack: number[]; vars: Record<string, number>; out: string[]; steps: number; halted: boolean; error?: string }
export const boot = (): VM => ({ pc: 0, stack: [], vars: Object.create(null), out: [], steps: 0, halted: false })
/** Runs one instruction and changes the machine in place. */
export function tick(code: Instr[], m: VM) {
  const i = code[m.pc++]; m.steps++
  switch (i.op) {
    case 'PUSH': m.stack.push(i.n!); break
    case 'LOAD': m.stack.push(m.vars[i.name!]); break
    case 'STORE': m.vars[i.name!] = m.stack.pop()!; break
    case 'NEG': m.stack.push(-m.stack.pop()!); break
    case 'PRINT': m.out.push(String(m.stack.pop())); break
    case 'JUMP': m.pc = i.n!; break
    case 'JUMP_IF_0': if (m.stack.pop() === 0) m.pc = i.n!; break
    case 'HALT': m.halted = true; break
    default: { const b = m.stack.pop()!, a = m.stack.pop()!; if ((i.op === 'DIV' || i.op === 'MOD') && b === 0) { m.error = 'Division by zero'; m.halted = true } else m.stack.push(calc(SYMBOL[i.op], a, b)) }
  }
}
export const BUDGET = 200_000
export function run(code: Instr[], budget = BUDGET): Result {
  const m = boot(), hits = code.map(() => 0)
  while (!m.halted && m.steps < budget) { hits[m.pc]++; tick(code, m) }
  return { out: m.out, steps: m.steps, hits, error: m.error, endless: !m.halted }
}
export function build(src: string) { const tokens = lex(src), tree = parse(tokens), opt = optimise(tree); return { tokens, tree, log: opt.log, optTree: opt.prog, raw: compile(tree), opt: compile(opt.prog) } }
export function judge(a: Result, b: Result): string[] {
  if (a.endless || b.endless || a.error || b.error || !a.out.length) return []
  const g: string[] = []
  if (a.steps >= 100 && b.steps * 2 <= a.steps) g.push('halve')
  if (a.steps >= 100 && b.steps === a.steps) g.push('stuck')
  if (b.steps > a.steps) g.push('backfire')
  return g
}

// ---------- View ----------
const START = `let width = 6;
let height = 7;
let total = 0;
let i = 0;
while i < 10 {
  total = total + i * (width * height);
  i = i + 1;
}
print total;`
const ENDLESS = `let i = 1;
while i > 0 {
  i = i + 1;
}
print i;`
const RULES = `let n = 3;        // declare a name once
n = n * 2 + 1;    // change it later
while n > 0 {     // 0 is false, all else is true
  n = n - 1;
}
print n;          // + - * / % < <= > >= == !=`
const lineCol = (src: string, at: number) => { const l = src.slice(0, at).split('\n'); return `Line ${l.length}, column ${l.at(-1)!.length + 1}` }
function treeLines(b: Stmt[]): string[] {
  const out: string[] = [], put = (d: number, s: string) => out.push('  '.repeat(d) + s)
  const ex = (e: Expr, d: number) => { if (e.t === 'num') put(d, String(e.v)); else if (e.t === 'var') put(d, e.name); else if (e.t === 'neg') { put(d, 'negate'); ex(e.e, d + 1) } else { put(d, e.op); ex(e.l, d + 1); ex(e.r, d + 1) } }
  const st = (s: Stmt, d: number) => { if (s.t === 'while') { put(d, 'while'); ex(s.c, d + 1); put(d + 1, 'body'); s.body.forEach(x => st(x, d + 2)) } else { put(d, s.t === 'print' ? 'print' : `${s.t} ${s.name}`); ex(s.e, d + 1) } }
  b.forEach(s => st(s, 0)); return out
}
const arg = (i: Instr) => i.name ?? (i.n === undefined ? '' : String(i.n))
const fmt = (n: number) => n.toLocaleString('en-US')

function Code({ code, hits, pc }: { code: Instr[]; hits?: number[]; pc?: number }) {
  const top = Math.max(1, ...(hits ?? []))
  const list = useRef<HTMLOListElement>(null)
  // Keep the current instruction visible without moving the page.
  useEffect(() => { const o = list.current; if (!o || pc === undefined) return; const row = o.children[pc] as HTMLElement | undefined; if (row) { const y = row.getBoundingClientRect().top - o.getBoundingClientRect().top; if (y < 0 || y > o.clientHeight - 40) o.scrollTop += y - o.clientHeight / 2 } }, [pc])
  return <ol ref={list} tabIndex={0} aria-label="Bytecode" className="codebox" style={{ listStyle: 'none', margin: 0, maxHeight: 420, overflowY: 'auto' }}>{code.map((i, k) => <li key={k} aria-current={pc === k || undefined} style={{ display: 'grid', gridTemplateColumns: '30px 92px minmax(40px,1fr) 60px', gap: 6, font: '14px/1.75 var(--mono)', padding: '0 6px', borderRadius: 3, background: pc === k ? 'var(--act)' : hits?.[k] ? `color-mix(in srgb, #f3cf7a ${Math.round(hits[k] / top * 45)}%, transparent)` : undefined, color: pc === k ? 'var(--on-act)' : undefined }}><span style={{ opacity: .75 }}>{k}</span><span>{i.op}</span><span style={{ overflowWrap: 'anywhere' }}>{i.op.startsWith('JUMP') ? `to ${i.n}` : arg(i)}</span><span style={{ textAlign: 'right' }}>{hits && `${fmt(hits[k])}×`}</span></li>)}</ol>
}

function View({ win }: LabProps) {
  const [src, setSrc] = useState(START), [res, setRes] = useState<{ a: Result; b: Result } | null>(null), [stage, setStage] = useState('Bytecode'), [which, setWhich] = useState<'opt' | 'raw'>('raw')
  const [vm, setVm] = useState<VM>(boot), [playing, setPlaying] = useState(false)
  let built: ReturnType<typeof build> | null = null, err: LangError | null = null
  try { built = build(src) } catch (e) { if (e instanceof LangError) err = e; else throw e }
  const code = built?.[which] ?? []
  const reset = () => { setVm(boot()); setPlaying(false) }
  const edit = (s: string) => { setSrc(s.slice(0, 2000)); setRes(null); reset() }
  const step = () => setVm(v => { if (v.halted || !code.length) return v; const n: VM = { ...v, stack: [...v.stack], vars: Object.assign(Object.create(null), v.vars), out: [...v.out] }; tick(code, n); return n })
  useEffect(() => { if (!playing || vm.halted) return; const t = setTimeout(step, 180); return () => clearTimeout(t) })
  const go = () => { if (!built) return; const a = run(built.raw), b = run(built.opt); setRes({ a, b }); judge(a, b).forEach(win) }
  const most = res ? Math.max(res.a.steps, res.b.steps) : 1, over = res && (res.a.endless || res.b.endless), change = res ? Math.trunc((1 - res.b.steps / res.a.steps) * 100) : 0
  const pickVersion = <div className="tabs" role="group" aria-label="Version"><button aria-pressed={which === 'raw'} onClick={() => { setWhich('raw'); reset() }}>As written</button><button aria-pressed={which === 'opt'} onClick={() => { setWhich('opt'); reset() }}>Optimised</button></div>
  return <div className="stack" style={{ gap: 24 }}>
    <div className="two"><section className="panel stack">
      <label>Your program<textarea className="editor" spellCheck={false} autoCapitalize="off" autoCorrect="off" maxLength={2000} value={src} onChange={e => edit(e.target.value)} aria-invalid={!!err} aria-describedby="compiler-error" /></label>
      <div id="compiler-error" role="status">{err ? <p className="result no"><b>{lineCol(src, err.at)}.</b> {err.message}.</p> : <p className="mute">It compiles: {built!.raw.length} instructions as written, {built!.opt.length} after optimising.</p>}</div>
      <div className="row"><button className="main" disabled={!built} onClick={go}>Run both versions</button><button onClick={() => edit(START)}>Load the first program</button><button onClick={() => edit(ENDLESS)}>Load an endless loop</button></div>
      <details><summary>The whole language</summary><pre>{RULES}</pre></details></section>
      <section className="panel stack"><h3>Instructions executed</h3>
        {res ? <>{([['As written', res.a, '#f3cf7a'], ['Optimised', res.b, '#8fb8a4']] as const).map(([name, r, c]) => <div key={name} className="stack tight"><div className="row between"><span>{name}</span><b className="num mid">{fmt(r.steps)}</b></div><div style={{ height: 26, background: 'var(--well)', borderRadius: 4 }}><div style={{ height: '100%', width: `${r.steps / most * 100}%`, minWidth: 3, background: c, borderRadius: 4, transition: 'width .4s' }} /></div></div>)}
          <div role="status">{over ? <p className="result no">Stopped after {fmt(BUDGET)} instructions. The loop condition may never become 0. No goal counts until the program ends.</p> : res.a.error ? <p className="result no">{res.a.error}. The program stopped there. The optimiser must keep this error, so it never moves or deletes a risky division.</p> : <p>{change > 0 ? `The optimiser saved ${change}% of the work.` : change < 0 || res.b.steps > res.a.steps ? 'The optimised version did more work than the original.' : res.b.steps < res.a.steps ? 'The optimiser saved less than 1% of the work.' : 'The optimiser found nothing to save.'}{!res.a.out.length && ' Print something, so that there is a result to protect.'}{res.a.steps < 100 && res.b.steps <= res.a.steps && ' This run is under 100 instructions.'}</p>}</div>
          <div className="stack tight"><h4>Printed</h4><pre style={{ maxHeight: 130, overflowY: 'auto' }} tabIndex={0} aria-label="Program output">{res.a.out.slice(0, 100).join('\n') || 'Nothing'}{res.a.out.length > 100 ? `\n... ${fmt(res.a.out.length - 100)} more lines` : ''}</pre>{!over && <p className="mute">{res.a.out.join() === res.b.out.join() ? 'Both versions print the same values.' : 'The versions print different values. That is a compiler bug.'}</p>}</div></>
          : <p className="mute">Run both versions to compare how much work the machine does.</p>}
      </section></div>
    {built && <section className="panel stack"><div className="tabs" style={{ flexWrap: 'wrap' }} role="group" aria-label="Compiler stage">{['Tokens', 'Tree', 'Optimiser', 'Bytecode', 'Machine'].map((s, k) => <button key={s} aria-pressed={stage === s} onClick={() => { setStage(s); setPlaying(false) }}>{k + 1}. {s}</button>)}</div>
      {stage === 'Tokens' && <><p>The lexer cuts the text into {built.tokens.length - 1} tokens. It knows words, not grammar.</p><div className="row" style={{ gap: 6, maxHeight: 340, overflowY: 'auto' }}>{built.tokens.slice(0, -1).map((t, k) => <span key={k} title={t.kind} style={{ font: '14px/1.4 var(--mono)', padding: '4px 8px', borderRadius: 4, color: '#14211d', background: { num: '#f3cf7a', name: '#c9d8ee', word: '#dccdea', op: '#e8e6c9', end: '#fff' }[t.kind] }}>{t.text}</span>)}</div><p className="mute">Yellow: number. Blue: name. Purple: keyword. Cream: symbol.</p></>}
      {stage === 'Tree' && <><p>The parser turns tokens into a tree. Each operator holds its two inputs one level deeper, so brackets are no longer needed.</p><div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 290px), 1fr))' }}><div className="stack tight"><h4>As written</h4><pre style={{ maxHeight: 420 }} tabIndex={0}>{treeLines(built.tree).join('\n') || 'Empty'}</pre></div><div className="stack tight"><h4>Optimised</h4><pre style={{ maxHeight: 420 }} tabIndex={0}>{treeLines(built.optTree).join('\n') || 'Empty'}</pre></div></div></>}
      {stage === 'Optimiser' && <><p>The optimiser rewrites the tree. Every change must keep the printed result the same.</p>{built.log.length ? <ol className="md">{built.log.map((l, k) => <li key={k} style={{ overflowWrap: 'anywhere' }}>{l}</li>)}</ol> : <p className="well">It found nothing to change in this program.</p>}</>}
      {stage === 'Bytecode' && <><p>The compiler walks the tree and writes instructions for a stack machine.{res ? ' The count on the right shows how often each one ran.' : ' Run both versions to see how often each one runs.'}</p><div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 290px), 1fr))' }}><div className="stack tight"><h4>As written</h4><Code code={built.raw} hits={res?.a.hits} /></div><div className="stack tight"><h4>Optimised</h4><Code code={built.opt} hits={res?.b.hits} /></div></div></>}
      {stage === 'Machine' && <>{pickVersion}<div className="row"><button className="main" disabled={vm.halted || playing} onClick={step}>Step</button><button disabled={vm.halted} onClick={() => setPlaying(!playing)}>{playing && !vm.halted ? 'Pause' : 'Run slowly'}</button><button onClick={reset}>Start again</button><span className="mute">{fmt(vm.steps)} executed</span></div>
        <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 290px), 1fr))' }}><Code code={code} pc={vm.halted ? undefined : vm.pc} /><div className="stack"><div className="stack tight"><h4>Stack, top first</h4>{vm.stack.length ? [...vm.stack].reverse().map((v, k) => <div key={vm.stack.length - k} style={{ background: k ? '#c9d8ee' : '#f3cf7a', color: '#14211d', font: '15px/1.4 var(--mono)', padding: '6px 10px', borderRadius: 4 }}>{v}</div>) : <p className="well">Empty</p>}</div>
          <div className="stack tight"><h4>Variables</h4>{Object.keys(vm.vars).length ? <pre>{Object.entries(vm.vars).map(([k, v]) => `${k} = ${v}`).join('\n')}</pre> : <p className="well">None yet</p>}</div><div className="stack tight"><h4>Printed</h4><pre style={{ maxHeight: 130 }}>{vm.out.slice(-50).join('\n') || 'Nothing yet'}</pre></div>{vm.halted && <p role="status">{vm.error ? `${vm.error}. The machine stopped.` : 'The program has ended.'}</p>}</div></div></>}
    </section>}
  </div>
}

const lab: Lab = {
  id: 'compiler', title: 'Compile your own program', track: 'compilers', View,
  blurb: 'Write a small program. See its tokens, tree and bytecode, then find out when an optimiser helps, does nothing, or makes things worse.',
  goals: [
    { id: 'halve', text: 'Run a program where the optimiser halves the executed instructions (at least 100 as written, and it must print something)' },
    { id: 'stuck', text: 'Run a program of at least 100 executed instructions that the optimiser cannot improve by even one' },
    { id: 'backfire', text: 'Make the optimiser lose: the optimised version executes more instructions than the original' },
  ],
  teach: 'A compiler is a chain of small translations. The **lexer** makes tokens, the **parser** makes a tree, and the **code generator** writes instructions. The **optimiser** sits in the middle and may only make changes that keep the result.\n\nThis one does constant folding, replaces names that never change, removes unread values, and moves loop-invariant work out of loops. Moving is a bet: it pays when the loop runs many times, and costs when the loop never starts. Production compilers often test the condition once before the moved code.\n\nA division may fail, so it stays where it is unless the divisor is a known non-zero number.\n\nSimplifications: every value is a JavaScript number, there are no functions, and each instruction counts as one unit. On a real processor, a memory miss can cost far more than an addition.',
  ask: 'The loop body contains `a / b`, and neither value changes in the loop. Why may a compiler refuse to move the division in front of the loop?',
  answer: 'If `b` is 0 and the loop runs zero times, the original program never divides. The moved version would fail where the original did not, so the change is not **safe**.\n\nThe compiler can move it if it proves `b` is not 0, or proves the division always runs. It can also use **loop inversion**: test the condition once, and put the division between that test and the loop. The division must also come before any visible effect it could skip, such as a print. In C, integer division by zero is undefined behaviour, but speculating it could still trap, so compilers need the same proof.',
}
export default lab

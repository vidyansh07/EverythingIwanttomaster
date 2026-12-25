import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { marked } from 'marked'
import hljs from 'highlight.js/lib/common'
import dockerfile from 'highlight.js/lib/languages/dockerfile'
import nginx from 'highlight.js/lib/languages/nginx'
import http from 'highlight.js/lib/languages/http'

hljs.registerLanguage('dockerfile', dockerfile); hljs.registerLanguage('nginx', nginx); hljs.registerLanguage('http', http)
const esc = (s: string) => s.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`)
export const paint = (code: string, lang?: string) => lang && hljs.getLanguage(lang) ? hljs.highlight(code, { language: lang }).value : esc(code)
marked.use({
  renderer: {
    html: ({ text }) => esc(text), // lessons quote markup such as <script>, which must show as text
    code: ({ text, lang }) => `<pre><code>${paint(text, lang?.split(' ')[0])}</code></pre>`,
    link({ href, tokens }) { const t = this.parser.parseInline(tokens); return /^https?:/.test(href) ? `<a href="${esc(href)}" target="_blank" rel="noreferrer">${t}</a>` : t },
    image: ({ text }) => esc(text),
  },
})
const wrap = (h: string) => h.replaceAll('<table>', '<div class="scroll"><table>').replaceAll('</table>', '</table></div>')
/** For our own bundled content only. Anything the learner types is rendered as plain text. */
export function Md({ children, inline, className = '' }: { children: string; inline?: boolean; className?: string }) {
  const html = useMemo(() => inline ? marked.parseInline(children) as string : wrap(marked.parse(children) as string), [children, inline])
  return inline ? <span className={className} dangerouslySetInnerHTML={{ __html: html }} /> : <div className={`md ${className}`} dangerouslySetInnerHTML={{ __html: html }} />
}
export const Code = ({ code, lang }: { code: string; lang?: string }) => <pre><code dangerouslySetInnerHTML={{ __html: paint(code.trimEnd(), lang) }} /></pre>
export const Meter = ({ v, label, low }: { v: number; label: string; low?: boolean }) => <div className={`meter ${low ? 'low' : ''}`} role="meter" aria-label={label} aria-valuenow={Math.round(v * 100)} aria-valuemin={0} aria-valuemax={100}><i style={{ width: `${Math.max(0, Math.min(1, v)) * 100}%` }} /></div>
export const pct = (v: number) => `${Math.round(v * 100)}%`
export const Reveal = ({ label, children }: { label: string; children: ReactNode }) => { const [o, s] = useState(false); return o ? <>{children}</> : <div><button onClick={() => s(true)}>{label}</button></div> }
export const mmss = (s: number) => `${s < 0 ? '−' : ''}${Math.floor(Math.abs(s) / 60)}:${String(Math.floor(Math.abs(s)) % 60).padStart(2, '0')}`

/** Counts from wall-clock time, so it stays right when the tab sleeps. */
export function useClock(on: boolean) {
  const [s, set] = useState(0), from = useRef(0), kept = useRef(0)
  useEffect(() => { if (!on) return; from.current = Date.now(); const t = setInterval(() => set(kept.current + (Date.now() - from.current) / 1000), 250); return () => { clearInterval(t); kept.current += (Date.now() - from.current) / 1000 } }, [on])
  return { s, reset: () => { kept.current = 0; from.current = Date.now(); set(0) } }
}
export function Checklist({ items, value, onChange }: { items: string[]; value: boolean[]; onChange: (v: boolean[]) => void }) {
  return <div className="stack tight">{items.map((t, i) => <label className="row" key={i} style={{ flexWrap: 'nowrap', alignItems: 'start', fontWeight: 400 }}><input type="checkbox" checked={!!value[i]} onChange={() => onChange(items.map((_, j) => j === i ? !value[j] : !!value[j]))} /><Md inline>{t}</Md></label>)}</div>
}
export const Tabs = <T extends string>({ all, on, set, label }: { all: [T, string][]; on: T; set: (t: T) => void; label: string }) => <div className="tabs" role="group" aria-label={label}>{all.map(([k, n]) => <button key={k} aria-pressed={on === k} onClick={() => set(k)}>{n}</button>)}</div>
export function CopyBox({ text, label = 'Copy' }: { text: string; label?: string }) {
  const [s, set] = useState('')
  return <div className="stack tight"><textarea readOnly value={text} aria-label={label} onFocus={e => e.target.select()} /><div className="row"><button onClick={() => navigator.clipboard.writeText(text).then(() => set('Copied'), () => set('Select the text and copy it by hand'))}>{label}</button><span className="mute" role="status">{s}</span></div></div>
}

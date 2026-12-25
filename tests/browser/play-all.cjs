// Plays every game in the built app with its correct answer and checks that the app agrees.
// npm run build && npm run test:browser [text to filter game ids] ; needs Playwright.
const { chromium } = require('playwright')
const path = require('path'), root = path.resolve(__dirname, '../..'), data = require(path.join(root, 'src/generated/content.json'))
const url = 'file://' + path.join(root, process.env.DIST || 'dist', 'index.html'), want = process.argv[2]
const games = [...Object.values(data.lessons).flatMap(l => l.games.map(g => [`${l.id}-${g.id}`, g])), ...data.scenes.map(g => [`${g.kind}-${g.id}`, g]), ...data.problems.map(g => [`problem-${g.id}`, g])].filter(([k]) => !want || k.includes(want))
const winPath = g => { const q = [[g.start, []]], seen = new Set(); while (q.length) { const [n, p] = q.shift(); if (seen.has(n)) continue; seen.add(n); const x = g.nodes[n]; if (x.end === 'win') return p; for (const c of x.choices ?? []) q.push([c.to, [...p, [n, c.t]]]) } }

// Runs in the page. Text is compared after the app's own Markdown rendering, by looking the game up through its React props.
const step = async ({ g, win }) => {
  const $$ = (s, r = document) => [...r.querySelectorAll(s)], art = document.querySelector('article'), tickNow = () => new Promise(r => setTimeout(r, 0))
  const fiber = el => { const k = Object.keys(el).find(k => k.startsWith('__reactFiber')); return el[k] }, propText = el => { let out = []; const walk = f => { if (!f) return; if (typeof f.memoizedProps?.children === 'string') out.push(f.memoizedProps.children); walk(f.child); walk(f.sibling) }; walk(fiber(el).child); if (typeof fiber(el).memoizedProps.children === 'string') out.push(fiber(el).memoizedProps.children); return out }
  const by = (sel, t) => { const e = $$(sel, art).find(b => !b.disabled && propText(b).includes(t)); if (!e) throw new Error('no button for: ' + t); return e }
  const type = (el, v) => { const p = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement : HTMLInputElement; Object.getOwnPropertyDescriptor(p.prototype, 'value').set.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })) }
  const click = async e => { e.click(); await tickNow() }, sure = async () => { const b = $$('button', art).find(b => b.textContent === 'Fairly sure'); if (!b || b.disabled) throw new Error('cannot submit'); await click(b) }
  switch (g.type) {
    case 'choice': for (const o of g.options) if (o.ok) await click(by('.opt', o.t)); return sure()
    case 'fill': { for (const [i, b] of g.blanks.entries()) { if (g.bank) await click(by('.chip', b[0])); else { type($$('input.slot', art).find(x => x.ariaLabel === `Blank ${i + 1}`), b[0]); await tickNow() } } return sure() }
    case 'match': for (const p of g.pairs) { await click(by('.pairs > div:first-child .opt', p.l)); await click(by('.pairs > div:last-child .opt', p.r)) } return sure()
    case 'order': for (let i = 0; i < g.items.length; i++) for (;;) { const li = $$('.ordered li', art), at = li.findIndex(l => propText(l).includes(g.items[i])); if (at < 0) throw new Error('item missing'); if (at === i) break; await click(li[at].querySelector('[aria-label="Move up"]')) } return sure()
    case 'sort': for (const it of g.items) { await click(by('.chip', it.t)); await click($$('.bucket > button:first-child', art)[it.b]) } return sure()
    case 'bug': { const i = g.code.trimEnd().split('\n').findIndex(l => l.trim() === g.bug.trim()); await click($$('.codeline', art)[i]); return sure() }
    case 'output': type(art.querySelector('textarea'), g.answer); await tickNow(); return sure()
    case 'estimate': type(art.querySelector('input'), String(g.answer)); await tickNow(); return sure()
    case 'trace': for (const s of g.steps) { if (s.options) await click(by('.opt', s.a[0])); else { type(art.querySelector('form input'), s.a[0]); await tickNow(); await click(art.querySelector('form button')) } await click($$('button.main', art).find(b => /Next step|Finish/.test(b.textContent))) } return
    case 'sim': for (const [, t] of win) await click(by('.opt', t)); return
    case 'design': for (const m of g.model) await click(by('.opt', g.parts.find(p => p.id === m).name)); return sure()
    case 'code': type(art.querySelector('textarea'), g.solution); await tickNow(); return click($$('button', art).find(b => b.textContent === 'Run tests'))
    case 'explain': await click(art.querySelector('button.main')); await click(art.querySelector('button.main')); for (const c of $$('input[type=checkbox]', art)) await click(c); return click(art.querySelector('button.main'))
  }
}
;(async () => {
  const b = await chromium.launch(), bad = []; let n = 0
  await Promise.all([0, 1, 2, 3].map(async k => {
    const p = await b.newPage({ viewport: { width: 390, height: 844 } }); let id = ''; p.on('pageerror', e => bad.push(`${id}: page error ${e.message}`)); await p.goto(url)
    for (let i = k; i < games.length; i += 4) {
      const [key, g] = games[i]; id = key; n++
      try {
        await p.evaluate(h => { location.hash = 'game-' + h }, key); await p.locator('article h3', { hasText: '' }).first().waitFor({ timeout: 4000 }); await p.waitForFunction(t => document.querySelector('article header h3')?.textContent === t, g.title, { timeout: 4000 })
        await p.evaluate(step, { g, win: g.type === 'sim' ? winPath(g) : null })
        const h = await p.locator('article > .result > h4').last().textContent({ timeout: 6000 }); if (!h.startsWith('Solved')) bad.push(`${key} (${g.type}): app said "${h}"`)
        const wide = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth); if (wide > 0) bad.push(`${key} (${g.type}): page is ${wide}px too wide on a phone`)
      } catch (e) { bad.push(`${key} (${g.type}): ${e.message.split('\n')[0]}`) }
    }
  }))
  await b.close(); bad.forEach(x => console.log('FAIL ' + x)); console.log(`${n} games played, ${bad.length} problems`); process.exit(bad.length ? 1 : 0)
})()

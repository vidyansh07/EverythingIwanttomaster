// A dependency ships a literal U+FFFD inside a script string, which some hosts reject as broken text.
import fs from 'node:fs'
const f = new URL('../dist/index.html', import.meta.url)
fs.writeFileSync(f, fs.readFileSync(f, 'utf8').replaceAll('\uFFFD', '\\uFFFD'))

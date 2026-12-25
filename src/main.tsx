import '@fontsource/barlow/latin-400.css'
import '@fontsource/barlow/latin-500.css'
import '@fontsource/barlow/latin-600.css'
import '@fontsource/barlow-semi-condensed/latin-500.css'
import '@fontsource/barlow-semi-condensed/latin-600.css'
import '@fontsource/jetbrains-mono/latin-400.css'
import './style.css'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { get } from './store'

;(window as unknown as { claude?: { hot?: { snapshot?: (f: () => unknown) => void } } }).claude?.hot?.snapshot?.(() => ({ v: get().v }))
createRoot(document.getElementById('root')!).render(<App />)
if ('serviceWorker' in navigator && location.protocol === 'https:' && self === top) navigator.serviceWorker.register('./sw.js').catch(() => {})

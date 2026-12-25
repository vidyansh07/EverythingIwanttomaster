import type { Code } from '../types'
import { canon } from './score'

export type TestResult = { pass: boolean; got?: string; error?: string }
/** Runs the learner's code in a throwaway worker, so an endless loop cannot freeze the page. */
export function runCode(g: Code, src: string): Promise<{ results: TestResult[]; error?: string }> {
  const body = `onmessage=e=>{let f;try{f=new Function(e.data.src+"\\n;return "+e.data.fn)()}catch(x){postMessage({error:String(x)});return}
  if(typeof f!=="function"){postMessage({error:e.data.fn+" is not a function"});return}
  e.data.ins.forEach(a=>{try{const v=f(...structuredClone(a));postMessage({got:JSON.stringify(v===undefined?null:v)})}catch(x){postMessage({err:String(x)})}});postMessage({done:true})}`
  return new Promise(done => {
    const results: TestResult[] = [], url = URL.createObjectURL(new Blob([body], { type: 'text/javascript' })); let w: Worker
    const end = (error?: string) => { clearTimeout(t); w?.terminate(); URL.revokeObjectURL(url); done({ results, error }) }
    const t = setTimeout(() => end('Stopped after 4 seconds. Look for an endless loop, or a solution that is too slow for the largest test.'), 4000)
    try { w = new Worker(url) } catch { return end('This browser blocked the code runner. Open the app in another browser to run tests.') }
    w.onerror = e => { e.preventDefault(); end(e.message || 'The code runner failed to start.') }
    w.onmessage = ({ data }) => {
      if (data.error) return end(data.error); if (data.done) return end()
      const want = g.tests[results.length].out
      results.push(data.err ? { pass: false, error: data.err } : { pass: canon(JSON.parse(data.got), g.unordered) === canon(want, g.unordered), got: data.got })
    }
    w.postMessage({ src, fn: g.fn, ins: g.tests.map(x => x.in) })
  })
}

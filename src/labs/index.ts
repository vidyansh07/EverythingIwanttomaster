import type { ComponentType } from 'react'

/** A lab is a small simulator with goals. Call win(goalId) once the learner has really reached a goal. */
export type LabProps = { win: (goalId: string) => void; won: string[] }
export type Lab = { id: string; title: string; track: string; blurb: string; goals: { id: string; text: string }[]; teach: string; ask: string; answer: string; View: ComponentType<LabProps> }

const found = import.meta.glob<{ default: Lab }>('./lab-*.tsx', { eager: true })
export const labs: Lab[] = Object.keys(found).sort().map(k => found[k].default)

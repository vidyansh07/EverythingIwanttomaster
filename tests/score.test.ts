import { describe, expect, it } from 'vitest'
import type { Design } from '../src/types'
import { canon, judgeDesign, near, orderScore, parseNumber, same, sameOutput } from '../src/games/score'

describe('typed answers', () => {
  it('forgives case, spacing and curly quotes, not meaning', () => { expect(same(' Set  NX ', ['set nx'])).toBe(true); expect(same('x=1', ['x = 1'])).toBe(true); expect(same('“a”', ['"a"'])).toBe(true); expect(same('+', ['-'])).toBe(false); expect(same('', [''])).toBe(false) })
  it('keeps operators apart', () => { expect(same('<=', ['<'])).toBe(false); expect(same(';', ['.'])).toBe(false) })
  it('compares output line by line', () => { expect(sameOutput('1 \n2\n', '1\n2')).toBe(true); expect(sameOutput('12', '1\n2')).toBe(false) })
})
describe('numbers', () => {
  it('reads common forms', () => { expect(parseNumber('1,200,000')).toBe(1.2e6); expect(parseNumber('40k')).toBe(40000); expect(parseNumber('2.5B')).toBe(2.5e9); expect(parseNumber('1e9')).toBe(1e9); expect(parseNumber('ten')).toBeNaN(); expect(parseNumber('')).toBeNaN() })
  it('accepts a factor in both directions', () => { expect(near(50, 100, 2)).toBe(true); expect(near(200, 100, 2)).toBe(true); expect(near(49, 100, 2)).toBe(false); expect(near(-100, 100, 2)).toBe(false); expect(near(0, 0, 2)).toBe(true) })
})
describe('scores', () => {
  it('gives part credit for order', () => { expect(orderScore([0, 1, 2, 3])).toBe(1); expect(orderScore([1, 2, 3, 0])).toBeLessThan(0.8); expect(orderScore([3, 2, 1, 0])).toBe(0) })
  const g = { budget: 5, parts: [{ id: 'a', cost: 3 }, { id: 'b', cost: 2 }, { id: 'c', cost: 1 }], checks: [{ label: '', why: '', all: ['a'] }, { label: '', why: '', none: ['c'] }] } as unknown as Design
  it('fails an empty or over-budget design', () => { expect(judgeDesign(g, ['a', 'b']).score).toBe(1); expect(judgeDesign(g, []).score).toBe(0); expect(judgeDesign(g, ['a', 'b', 'c']).score).toBe(0) })
  it('compares values whatever the key order', () => { expect(canon({ b: 1, a: 2 })).toBe(canon({ a: 2, b: 1 })); expect(canon([[2, 1], [3]], true)).toBe(canon([[3], [1, 2]], true)) })
})

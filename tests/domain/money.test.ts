import { describe, expect, it } from 'vitest'
import { formatRupees, parseRupees } from '../../src/domain/money'

describe('parseRupees', () => {
  it('reads rupees as whole paise', () => {
    expect(parseRupees('1,20,000.50')).toBe(12000050)
    expect(parseRupees('₹ 500')).toBe(50000)
    expect(parseRupees('0.1')).toBe(10)
    expect(parseRupees('120,000')).toBe(12000000)
    expect(parseRupees('1,000')).toBe(100000)
  })

  it('rejects anything else', () => {
    for (const bad of ['', 'abc', '1.234', '1.2.3', '12-', '-5', '1 2', '1,50', '1,,000', '99999999999999999'])
      expect(parseRupees(bad), bad).toBeNull()
  })
})

describe('formatRupees', () => {
  it('uses Indian grouping and shows paise only when present', () => {
    expect(formatRupees(12000050)).toBe('₹1,20,000.50')
    expect(formatRupees(-50000)).toBe('-₹500')
    expect(formatRupees(0)).toBe('₹0')
  })
})

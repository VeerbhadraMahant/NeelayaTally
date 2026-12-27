import { describe, expect, it } from 'vitest'
import { addMonths, isDate, today } from '../../src/domain/dates'

describe('today', () => {
  // TZ=Asia/Kolkata comes from test.env in vite.config.ts
  it('gives the local date at 00:30 in India', () => {
    expect(today(new Date('2026-12-26T19:00:00Z'))).toBe('2026-12-27')
  })
})

describe('isDate', () => {
  it('accepts only real YYYY-MM-DD dates', () => {
    expect(isDate('2026-02-28')).toBe(true)
    for (const bad of ['2026-02-30', '2026-13-01', '2026-1-1', '27/12/2026', ''])
      expect(isDate(bad), bad).toBe(false)
  })
})

describe('addMonths', () => {
  it('moves across years', () => {
    expect(addMonths('2026-01', -1)).toBe('2025-12')
    expect(addMonths('2026-12', 1)).toBe('2027-01')
    expect(addMonths('2026-05', 0)).toBe('2026-05')
  })
})

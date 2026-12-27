import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { computeLedger } from '../../src/domain/ledger'
import { accountStatement, compareReal, monthlyTally, monthsUsed, projectPage, trend } from '../../src/domain/reports'
import { ACCOUNTS, type Book, type Entry } from '../../src/domain/types'
import { fixture } from '../fixture'
import { bookArb } from '../randomBook'

const rs = (n: number) => n * 100
const change = (fields: (e: Entry) => Partial<Entry>): Book =>
  ({ ...fixture, entries: fixture.entries.map((e) => ({ ...e, ...fields(e) })) })

const lastBalancesMatch = (book: Book) => {
  const { accounts } = computeLedger(book)
  for (const a of ACCOUNTS) expect(accountStatement(book, a).at(-1)?.balance ?? 0).toBe(accounts[a])
}

describe('accountStatement', () => {
  it('ends at the ledger balance', () => lastBalancesMatch(fixture))

  it('ends at the ledger balance on random books', () => {
    fc.assert(fc.property(bookArb, lastBalancesMatch), { numRuns: 200 })
  })

  it('shows withdraw and pay as in and out on Cash, out in its account', () => {
    expect(accountStatement(fixture, 'Cash')).toMatchObject([{ in: rs(300), out: rs(300), balance: 0 }])
    expect(accountStatement(fixture, 'Current').find((l) => l.entry.type === 'Withdraw and pay'))
      .toMatchObject({ in: 0, out: rs(300) })
  })

  it('leaves out entries that move no account', () => {
    const shown = ACCOUNTS.flatMap((a) => accountStatement(fixture, a)).map((l) => l.entry)
    expect(shown.filter((e) => ['Lend', 'Repay', 'Opening loan'].includes(e.type) || !e.account)).toEqual([])
  })

  it('runs oldest first, keeping sheet order within a day', () => {
    const book = change((e) => ({ date: e.id === '1' ? '2026-12-31' : '2026-12-01' }))
    const ids = accountStatement(book, 'Savings').map((l) => l.entry.id)
    expect(ids).toEqual(['12', '13'])
    expect(accountStatement(book, 'Current').at(-1)?.entry.id).toBe('1')
  })

  it('skips deleted entries', () => {
    expect(accountStatement(change(() => ({ deleted: true })), 'Current')).toEqual([])
  })
})

describe('projectPage', () => {
  it('splits receipts, work and materials', () => {
    const a = projectPage(fixture, 'A')
    expect(a.receipts.map((e) => e.id)).toEqual(['2', '4'])
    expect(a.work.at(-1)?.balance).toBe(rs(900))
    expect(a.materials).toMatchObject([
      { in: 0, out: rs(300), balance: rs(300) },
      { in: rs(50), out: 0, balance: rs(250) },
    ])
    expect(projectPage(fixture, 'B').receipts.map((e) => e.type)).toEqual(['Money in', 'Client refund'])
  })

  it('skips deleted entries', () => {
    expect(projectPage(change(() => ({ deleted: true })), 'A')).toEqual({ receipts: [], work: [], materials: [] })
  })
})

const zero = { projects: 0, company: 0, personal: 0, moneyOut: 0, moneyIn: 0 }

describe('monthlyTally and trend', () => {
  it('totals a month', () => {
    expect(monthlyTally(fixture, '2026-12')).toEqual({
      rows: [
        { category: 'Carpenter', group: 'Labour', amount: rs(900) },
        { category: 'Plywood', group: 'Materials', amount: rs(250) },
        { category: 'Fuel', group: 'Company', amount: rs(40) },
      ],
      projects: rs(1150), company: rs(40), personal: 0, moneyOut: rs(1190), moneyIn: rs(1800),
    })
    expect(monthlyTally(fixture, '2026-11')).toEqual({ rows: [], ...zero })
  })

  it('keeps one row for a category used with and without a project', () => {
    const t = monthlyTally(change((e) => (e.id === '5' ? { category: 'Fuel' } : {})), '2026-12')
    expect(t.rows).toEqual([
      { category: 'Plywood', group: 'Materials', amount: rs(250) },
      { category: 'Fuel', group: 'Company', amount: rs(940) },
    ])
    expect(t).toMatchObject({ projects: rs(1150), company: rs(40) })
  })

  it('counts personal spending and its refund, each day in its own month', () => {
    const spend = { ...fixture.entries[7], category: 'Medical', whoseMoney: null }
    const entries = [
      { ...spend, date: '2026-11-30', amount: rs(1) },
      { ...spend, date: '2026-12-01', amount: rs(20) },
      { ...spend, date: '2026-12-31', amount: rs(300) },
      { ...spend, date: '2026-12-31', amount: rs(5), type: 'Vendor refund' as const },
      { ...spend, date: '2027-01-01', amount: rs(4000) },
    ]
    expect(monthlyTally({ ...fixture, entries }, '2026-12')).toEqual(
      { rows: [{ category: 'Medical', group: 'Personal', amount: rs(315) }], ...zero, personal: rs(315), moneyOut: rs(315) })
  })

  it('treats an empty project as blank and skips deleted entries', () => {
    expect(monthlyTally(change((e) => ({ project: e.project ?? '' })), '2026-12'))
      .toEqual(monthlyTally(fixture, '2026-12'))
    expect(monthlyTally(change(() => ({ deleted: true })), '2026-12')).toEqual({ rows: [], ...zero })
  })

  it('gives twelve months, oldest first', () => {
    const t = trend(fixture, '2026-12')
    expect(t).toHaveLength(12)
    expect(t[0]).toEqual({ month: '2026-01', ...zero })
    expect(t[11]).toEqual({ month: '2026-12', projects: rs(1150), company: rs(40), personal: 0, moneyOut: rs(1190), moneyIn: rs(1800) })
  })
})

it('compares a real balance with the entries up to the day it was typed', () => {
  const real = { account: 'Current' as const, amount: rs(800), date: '2026-12-27' }
  expect(compareReal(fixture, real)).toEqual({ balance: rs(810), gap: rs(10) })
  // The refund of 100 on the 15th had not happened yet.
  expect(compareReal(fixture, { ...real, date: '2026-12-14' })).toEqual({ balance: rs(910), gap: rs(110) })
  expect(compareReal(fixture, { ...real, date: '2026-11-30' })).toEqual({ balance: 0, gap: rs(-800) })
})

it('offers the months in use, newest first', () => {
  expect(monthsUsed(fixture, '2027-02')).toEqual(['2027-02', '2026-12'])
})

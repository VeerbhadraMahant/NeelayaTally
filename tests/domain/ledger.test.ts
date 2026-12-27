import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { computeLedger } from '../../src/domain/ledger'
import { ACCOUNTS, ENTRY_TYPES, FIRM, type Book, type Entry } from '../../src/domain/types'
import { categoriesFor, FIELD_RULES, validateEntry } from '../../src/domain/validate'
import { fixture } from '../fixture'

const rs = (n: number) => n * 100
const first = (n: number): Book => ({ ...fixture, entries: fixture.entries.slice(0, n) })
const closed = (number: string): Book => ({ ...fixture, projects: fixture.projects.map(
  (p) => (p.number === number ? { ...p, status: 'Closed' as const } : p)) })

describe('computeLedger', () => {
  it('uses a fixture that passes the entry rules', () => {
    for (const e of fixture.entries) expect(validateEntry(e, fixture), `entry ${e.id}`).toEqual([])
  })

  it('totals the whole fixture', () => {
    const l = computeLedger(fixture)
    expect(l.accounts).toEqual({ Current: rs(810), Savings: rs(300), Cash: 0 })
    expect(l.funds).toEqual({ Firm: rs(660), A: 0, B: rs(450), C: 0 })
    expect(l.debts).toEqual([
      { owes: 'A', to: 'Firm', amount: rs(150) },
      { owes: 'C', to: 'B', amount: rs(70) },
    ])
    expect(l.projects.A).toEqual({ quoted: rs(1100), received: rs(1100), balanceDue: 0, spent: rs(1150),
      labour: rs(900), materials: rs(250), other: 0, profitSoFar: rs(-50), expectedProfit: rs(-50),
      fundsLeft: 0, marginToTake: 0, loss: 0 })
    expect(l.projects.B.received).toBe(rs(700))
    expect(l.difference).toBe(0)
    expect(l.overspent).toEqual([])
  })

  it('records borrowing between projects and by the firm', () => {
    expect(computeLedger(first(7)).debts).toEqual([{ owes: 'A', to: 'B', amount: rs(250) }])
    expect(computeLedger(first(8)).debts).toContainEqual({ owes: FIRM, to: 'B', amount: rs(40) })
  })

  it('shows loss and margin once a project is closed', () => {
    const a = computeLedger(closed('A'))
    expect(a.projects.A.loss).toBe(rs(50))
    expect(a.debts).toEqual([{ owes: 'C', to: 'B', amount: rs(70) }])
    expect(computeLedger(closed('B')).projects.B.marginToTake).toBe(rs(450))
  })

  it('skips deleted entries', () => {
    const entries = fixture.entries.map((e) => (e.id === '5' ? { ...e, deleted: true } : e))
    expect(computeLedger({ ...fixture, entries }).accounts.Current).toBe(rs(810 + 900))
  })

  it('treats an empty project as the firm', () => {
    const entries = fixture.entries.map((e) => ({ ...e, project: e.project ?? '', whoseMoney: e.whoseMoney ?? '' }))
    expect(computeLedger({ ...fixture, entries })).toEqual(computeLedger(fixture))
  })

  it('counts before amounts in received, spent and other', () => {
    const projects = fixture.projects.map(
      (p) => (p.number === 'C' ? { ...p, receivedBefore: rs(20), spentBefore: rs(5) } : p))
    expect(computeLedger({ ...fixture, projects }).projects.C).toMatchObject(
      { received: rs(20), spent: rs(5), other: rs(5), profitSoFar: rs(15) })
  })

  it('reports an overspent party', () => {
    const entries = fixture.entries.filter((e) => e.id !== '10' && e.id !== '11')
    entries.push({ ...fixture.entries[4], id: 'x', amount: rs(500) })
    expect(computeLedger({ ...fixture, entries }).overspent).toContain('A')
  })
})

const numbers = fixture.projects.map((p) => p.number)

const entryArb = fc.record({
  type: fc.constantFrom(...ENTRY_TYPES),
  amount: fc.integer({ min: 1, max: 10_000_000 }),
  account: fc.constantFrom(...ACCOUNTS),
  toAccount: fc.constantFrom(...ACCOUNTS),
  project: fc.constantFrom(null, ...numbers),
  whoseMoney: fc.constantFrom(null, FIRM, ...numbers),
  category: fc.nat(),
  noAccounts: fc.boolean(),
  deleted: fc.boolean(),
}).map(({ category, noAccounts, ...r }): Entry => {
  const rules = FIELD_RULES[r.type]
  const project = rules.project === 'none' ? null : r.project
  const names = categoriesFor(r.type, project, fixture.categories)
  const blank = r.type === 'Fee or margin taken' && noAccounts
  return { ...fixture.entries[0], ...r, project,
    account: rules.account === 'none' || blank ? null : r.account,
    toAccount: rules.toAccount === 'none' || blank ? null : r.toAccount,
    whoseMoney: rules.whoseMoney === 'none' ? null : r.whoseMoney,
    category: rules.category === 'none' ? null : names[category % names.length].name }
}).filter((e) => validateEntry(e, fixture).length === 0)

const bookArb = fc.record({
  entries: fc.array(entryArb, { maxLength: 60, size: 'max' }),
  statuses: fc.tuple(...numbers.map(() => fc.constantFrom('Active' as const, 'Closed' as const))),
}).map(({ entries, statuses }): Book => ({ ...fixture, entries,
  projects: fixture.projects.map((p, i) => ({ ...p, status: statuses[i] })) }))

describe('computeLedger on random books', () => {
  it('always reconciles and nets each pair of parties one way', () => {
    const seen = new Set<string>()
    fc.assert(fc.property(bookArb, (book) => {
      for (const e of book.entries) if (!e.deleted) seen.add(e.type)
      const { difference, debts } = computeLedger(book)
      expect(difference).toBe(0)
      const pairs = debts.map((d) => [d.owes, d.to].sort().join())
      expect(new Set(pairs).size).toBe(pairs.length)
      expect(debts.every((d) => d.amount > 0)).toBe(true)
    }), { numRuns: 200 })
    // guards against passing on trivial books
    expect([...seen].sort()).toEqual([...ENTRY_TYPES].sort())
  })
})

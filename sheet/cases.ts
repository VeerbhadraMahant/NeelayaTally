import * as fc from 'fast-check'
import { computeLedger } from '../src/domain/ledger'
import { accountStatement, compareReal, monthlyTally, projectPage, trend } from '../src/domain/reports'
import { ACCOUNTS, DEFAULT_CATEGORIES, ENTRY_TYPES, FIRM } from '../src/domain/types'
import { dateToSerial, decode, encodeCategory, encodeEntry, encodeProject, HEADINGS } from '../src/store/codec'
import type { Cell } from '../src/store/sheetsApi'
import { fixture } from '../tests/fixture'

type Row = Record<string, Cell>
const rupees = (paise: number) => paise / 100
const all = <T extends object>(o: T) =>
  Object.fromEntries(Object.entries(o).map(([k, v]) => [k, rupees(v)])) as Record<keyof T, number>

function solve(name: string, tabs: { Entries: Row[]; Projects: Row[]; 'Real balances': Row[] }, month: string) {
  const grid = (tab: keyof typeof HEADINGS, rows: Row[]) =>
    [HEADINGS[tab], ...rows.map((r) => HEADINGS[tab].map((h) => r[h] ?? ''))]
  const { book, real, problems } = decode({
    Entries: grid('Entries', tabs.Entries), Projects: grid('Projects', tabs.Projects),
    'Real balances': grid('Real balances', tabs['Real balances']),
    Categories: [HEADINGS.Categories, ...DEFAULT_CATEGORIES.map((c) => encodeCategory(c, HEADINGS.Categories))],
  })
  const ledger = computeLedger(book)
  const label = (party: string) =>
    party === FIRM ? FIRM : `${party} ${book.projects.find((p) => p.number === party)!.client}`.trim()
  const sum = (ns: number[]) => ns.reduce((t, n) => t + n, 0)
  const accountPage = (account: (typeof ACCOUNTS)[number]) => {
    const lines = accountStatement(book, account)
    const shown = lines.filter((l) => l.entry.date.startsWith(month))
    const start = lines.findLast((l) => l.entry.date < month)?.balance ?? 0
    const { rows } = monthlyTally({ ...book, entries: book.entries.filter((e) => e.account === account) }, month)
    return {
      ...all({ now: ledger.accounts[account], start, moneyIn: sum(shown.map((l) => l.in)), moneyOut: sum(shown.map((l) => l.out)),
        end: shown.at(-1)?.balance ?? start, balances: sum(shown.map((l) => l.balance)) }), // the sum of balances is only right in the right order
      lines: shown.length, spentOn: rows.length, categories: Object.fromEntries(rows.map((r) => [r.category, rupees(r.amount)])),
    }
  }
  const pageOf = (number: string) => {
    const { receipts, work, materials } = projectPage(book, number)
    const t = ledger.projects[number]
    const p = book.projects.find((p) => p.number === number)!
    const got = (category: string) => sum(receipts.filter((e) => e.category === category).map((e) => e.amount))
    const own = book.entries.filter((e) => !e.deleted && e.project === number)
    const listed = new Set([...receipts, ...work.map((l) => l.entry), ...materials.map((l) => l.entry)])
    return {
      status: p.status, ...all({ designQuote: p.designQuote, executionQuote: p.executionQuote, projectQuote: p.projectQuote, design: got('Design fee'), execution: got('Execution fee'), project: got('Project payment'), received: t.received,
        stillToCome: t.balanceDue, spent: t.spent, profit: t.profitSoFar, funds: t.fundsLeft,
        taken: sum(own.filter((e) => e.type === 'Fee or margin taken').map((e) => e.amount)),
        owes: sum(ledger.debts.filter((d) => d.owes === number).map((d) => d.amount)),
        owed: sum(ledger.debts.filter((d) => d.to === number).map((d) => d.amount)),
        workBalances: sum(work.map((l) => l.balance)), materialBalances: sum(materials.map((l) => l.balance)) }),
      receipts: receipts.length, work: work.length, materials: materials.length,
      moves: own.filter((e) => !listed.has(e)).length
        + book.entries.filter((e) => !e.deleted && e.whoseMoney === number && e.project !== number).length,
    }
  }
  const left = new Set(problems.filter((p) => p.tab === 'Entries').map((p) => p.row))
  return { name, tabs, month, expected: {
    rowsOk: tabs.Entries.map((_, i) => !left.has(i + 2)),
    accounts: all(ledger.accounts),
    funds: Object.fromEntries(Object.entries(ledger.funds).map(([p, v]) => [label(p), rupees(v)])),
    debts: ledger.debts.map((d) => [label(d.owes), label(d.to), rupees(d.amount)]),
    projects: Object.fromEntries(Object.entries(ledger.projects).map(([p, t]) => [p, all(t)])),
    trend: trend(book, month).map(({ month, ...t }) => ({ month, ...all(t) })),
    categories: Object.fromEntries(monthlyTally(book, month).rows.map((r) => [r.category, rupees(r.amount)])),
    accountPages: Object.fromEntries(ACCOUNTS.map((a) => [a, accountPage(a)])),
    projectPages: Object.fromEntries(book.projects.map((p) => [p.number, pageOf(p.number)])),
    gaps: Object.fromEntries(real.map((r) => [r.account, rupees(compareReal(book, r).gap)])),
  } }
}

const named = (tab: keyof typeof HEADINGS, cells: Cell[]): Row =>
  Object.fromEntries(HEADINGS[tab].map((h, i) => [h, cells[i]]).filter(([h]) => !['ID', 'Deleted', 'Changed by', 'Changed at'].includes(h as string)))

// 1. the app's own example: every type, worked out by hand in tests/domain
const example = solve('Example', {
  Entries: fixture.entries.map((e) => named('Entries', encodeEntry(e, HEADINGS.Entries))),
  Projects: fixture.projects.map((p) => named('Projects', encodeProject(p, HEADINGS.Projects))),
  'Real balances': [{ Account: 'Current', 'Real balance': 800, 'Date typed': dateToSerial('2026-12-16') }],
}, '2026-12')

// 2. random rows: about half break a rule, in every way a cell can be wrong
const often = <T,>(usual: fc.Arbitrary<T>, odd: fc.Arbitrary<T>, weight = 12) =>
  fc.oneof({ weight, arbitrary: usual }, { weight: 1, arbitrary: odd })
const party = fc.constantFrom<Cell>('A', 'B', 'C', 7, '12B')
const names = DEFAULT_CATEGORIES.map((c) => c.name)
const day = fc.integer({ min: dateToSerial('2025-11-20'), max: dateToSerial('2026-12-27') })
const needs: Record<string, string> = { // letters for the cells each type normally fills
  'Money in': 'apc', Expense: 'apcw', 'Withdraw and pay': 'apcw', Transfer: 'at', 'Fee or margin taken': 'apt',
  'Vendor refund': 'apcw', 'Client refund': 'ap', Lend: 'pw', Repay: 'pw', Opening: 'ap', 'Opening loan': 'pw',
}
const randomRow = fc.constantFrom<string>(...ENTRY_TYPES).chain((type) => {
  const cell = (letter: string, usual: fc.Arbitrary<Cell>) =>
    needs[type].includes(letter) ? often(usual, fc.constant<Cell>('')) : often(fc.constant<Cell>(''), usual, 40)
  return fc.record<Row>({
    Date: often<Cell>(day, fc.constantFrom<Cell>('', 'soon', 1500, 46000.5), 60),
    Type: often<Cell>(fc.constant(type), fc.constantFrom<Cell>('', 'Gift'), 60),
    Amount: often<Cell>(fc.integer({ min: 1, max: 9_000_000 }).map(rupees), fc.constantFrom<Cell>('', 0, -5, 10.005, 'ten'), 40),
    Account: cell('a', fc.constantFrom<Cell>(...ACCOUNTS)),
    Project: cell('p', often<Cell>(party, fc.constantFrom<Cell>('', 'Z'), 8)),
    Category: cell('c', often<Cell>(
      type === 'Money in' ? fc.constantFrom<Cell>(...names.slice(0, 4)) : fc.constantFrom<Cell>(...names.slice(4)),
      fc.constantFrom<Cell>(...names, 'Gold'), 20)),
    'Whose money': cell('w', often<Cell>(party, fc.constant<Cell>(FIRM), 3)),
    'To account': cell('t', fc.constantFrom<Cell>(...ACCOUNTS)),
    Note: fc.constantFrom<Cell>('', 'made up'),
  })
})
const quote = fc.integer({ min: 0, max: 50_000_000 }).map(rupees)
const [randomProjects] = await fc.sample(fc.tuple(...['A', 'B', 'C', 7, '12B'].map((number, i) => fc.record<Row>({
  Number: fc.constant<Cell>(number), 'Client name': fc.constant(`Sample client ${number}`),
  Status: fc.constant<Cell>(['Active', 'Closed', 'Closed ', '', 'Active'][i]),
  'Design quote': quote, 'Execution quote': quote, 'Project quote': quote,
  'Received before': quote, 'Spent before': quote,
}))), { seed: 1, numRuns: 1 })
const random = async (seed: number, size: number) => solve(`Random ${seed}`, {
  Entries: await fc.sample(randomRow, { seed, numRuns: size }),
  Projects: [...randomProjects, // rows the app and the sheet must both leave out
    { Number: 'A', 'Client name': 'Used twice' }, { Number: FIRM }, { 'Client name': 'No number' },
    { Number: 'Z', Status: 'Paused' }],
  'Real balances': ACCOUNTS.map((Account, i) => ({ Account, 'Real balance': 1000 * i - 500, 'Date typed': dateToSerial('2026-08-15') + i })),
}, '2026-11')

export const cases = [example, await random(2026, 600), await random(77, 5000)]

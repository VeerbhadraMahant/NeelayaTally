import { describe, expect, it } from 'vitest'
import { categoriesFor, FIELD_RULES, similarEntries, validateEntry } from '../../src/domain/validate'
import { DEFAULT_CATEGORIES, type Book, type Entry, type Project } from '../../src/domain/types'

const project = (number: string, status: Project['status']): Project => ({
  number, client: 'Sample client', status, designQuote: 0, executionQuote: 0,
  projectQuote: 0, receivedBefore: 0, spentBefore: 0,
})
const book: Pick<Book, 'projects' | 'categories'> = {
  projects: [project('P1', 'Active'), project('P2', 'Closed')],
  categories: [...DEFAULT_CATEGORIES, { name: 'Old paint', group: 'Materials', archived: true }],
}
const entry = (over: Partial<Entry>): Entry => ({
  id: 'e1', date: '2026-01-15', type: 'Expense', amount: 100, account: 'Current', project: null,
  category: 'Office', paidTo: '', note: '', toAccount: null, whoseMoney: null,
  deleted: false, changedBy: '', changedAt: '', ...over,
})
const loan = { account: null, category: null, whoseMoney: 'P1' }
const fields = (over: Partial<Entry>) => validateEntry(entry(over), book).map((p) => p.field)

describe('FIELD_RULES', () => {
  it('is exactly the agreed table', () => {
    // account, project, category, toAccount, whoseMoney; R required, O optional, - none
    const table = Object.fromEntries(Object.entries(FIELD_RULES).map(([type, r]) => [type,
      [r.account, r.project, r.category, r.toAccount, r.whoseMoney]
        .map((need) => ({ required: 'R', optional: 'O', none: '-' })[need]).join('')]))
    expect(table).toEqual({
      'Money in': 'ROR--', Expense: 'ROR-O', 'Withdraw and pay': 'ROR-O', 'Vendor refund': 'ROR-O',
      Transfer: 'R--R-', 'Fee or margin taken': 'OR-O-', 'Client refund': 'RR---',
      Lend: '-O--R', Repay: '-O--R', 'Opening loan': '-O--R', Opening: 'RO---',
    })
  })
})

describe('validateEntry', () => {
  it.each<Partial<Entry>>([
    { type: 'Money in', category: 'Other income' },
    { type: 'Money in', project: 'P1', category: 'Design fee' },
    { type: 'Expense' },
    { type: 'Expense', project: 'P1', category: 'Carpenter', whoseMoney: 'P2' },
    { type: 'Withdraw and pay' },
    { type: 'Vendor refund' },
    { type: 'Transfer', category: null, toAccount: 'Cash' },
    { type: 'Fee or margin taken', account: null, category: null, project: 'P1' },
    { type: 'Fee or margin taken', category: null, project: 'P1', toAccount: 'Savings' },
    { type: 'Client refund', category: null, project: 'P1' },
    { type: 'Lend', ...loan },
    { type: 'Repay', ...loan },
    { type: 'Opening loan', ...loan, whoseMoney: 'Firm', project: 'P1' },
    { type: 'Opening', category: null },
    { project: 'P2', category: 'Old paint' },
    { type: 'Transfer', project: '', category: '', toAccount: 'Cash' },
  ])('accepts %o', (over) => expect(fields(over)).toEqual([]))

  it.each<[string, Partial<Entry>, keyof Entry]>([
    ['zero amount', { amount: 0 }, 'amount'],
    ['negative amount', { amount: -1 }, 'amount'],
    ['fraction of a paisa', { amount: 1.5 }, 'amount'],
    ['impossible date', { date: '2026-02-30' }, 'date'],
    ['missing account', { account: null }, 'account'],
    ['missing category', { category: null }, 'category'],
    ['field not used by the type', { toAccount: 'Cash' }, 'toAccount'],
    ['missing project', { type: 'Client refund', category: null }, 'project'],
    ['missing toAccount', { type: 'Transfer', category: null }, 'toAccount'],
    ['transfer to itself', { type: 'Transfer', category: null, toAccount: 'Current' }, 'toAccount'],
    ['fee without toAccount', { type: 'Fee or margin taken', category: null, project: 'P1' }, 'toAccount'],
    ['fee without account', { type: 'Fee or margin taken', category: null, project: 'P1', account: null, toAccount: 'Cash' }, 'account'],
    ['fee to itself', { type: 'Fee or margin taken', category: null, project: 'P1', toAccount: 'Current' }, 'toAccount'],
    ['withdraw from cash', { type: 'Withdraw and pay', account: 'Cash' }, 'account'],
    ['missing whose money', { type: 'Lend', ...loan, whoseMoney: null }, 'whoseMoney'],
    ['lend firm to firm', { type: 'Lend', ...loan, whoseMoney: 'Firm' }, 'whoseMoney'],
    ['lend firm to firm with an empty project', { type: 'Lend', ...loan, project: '', whoseMoney: 'Firm' }, 'whoseMoney'],
    ['amount too large to add exactly', { amount: 1e20 }, 'amount'],
    ['unknown account', { account: 'Bank' as never }, 'account'],
    ['unknown toAccount', { type: 'Transfer', category: null, toAccount: 'cash' as never }, 'toAccount'],
    ['repay project to itself', { type: 'Repay', ...loan, project: 'P1' }, 'whoseMoney'],
    ['opening loan to itself', { type: 'Opening loan', ...loan, project: 'P1' }, 'whoseMoney'],
    ['unknown project', { project: 'P9', category: 'Carpenter' }, 'project'],
    ['unknown category', { category: 'Nothing' }, 'category'],
    ['unknown whose money', { whoseMoney: 'P9' }, 'whoseMoney'],
    ['client receipt without project', { type: 'Money in', category: 'Design fee' }, 'project'],
    ['firm income with project', { type: 'Money in', project: 'P1', category: 'Other income' }, 'category'],
    ['expense as income', { type: 'Money in', category: 'Office' }, 'category'],
    ['labour without project', { category: 'Carpenter' }, 'project'],
    ['personal with project', { project: 'P1', category: 'Medical' }, 'category'],
    ['income as expense', { category: 'Other income' }, 'category'],
  ])('rejects %s', (_, over, field) => expect(fields(over)).toEqual([field]))

  it('explains in plain words', () => {
    expect(validateEntry(entry({ category: 'Plywood' }), book)[0].message)
      .toBe('Choose a project for labour and material costs.')
  })
})

describe('categoriesFor', () => {
  const names = (...args: Parameters<typeof categoriesFor>) => categoriesFor(...args).map((c) => c.name)

  it('filters by type and project, without archived ones', () => {
    const onProject = names('Expense', 'P1', book.categories)
    expect(onProject).toContain('Paint')
    expect(onProject).not.toContain('Old paint')
    expect(onProject).not.toContain('Medical')
    expect(names('Expense', null, book.categories)).not.toContain('Paint')
    expect(names('Money in', null, book.categories)).toEqual(['Other income'])
    expect(names('Transfer', null, book.categories)).toEqual([])
  })
})

describe('similarEntries', () => {
  it('matches date, amount, project and account, skipping itself and deleted', () => {
    const e = entry({})
    const twin = entry({ id: 'e2' })
    const others = [e, twin, entry({ id: 'e3', deleted: true }), entry({ id: 'e4', amount: 101 }),
      entry({ id: 'e5', date: '2026-01-16' }), entry({ id: 'e6', project: 'P1' }),
      entry({ id: 'e7', account: 'Cash' })]
    const blank = entry({ id: 'e8', project: '' })
    expect(similarEntries(e, [...others, blank])).toEqual([twin, blank])
  })
})

import { DEFAULT_CATEGORIES, type Book, type Entry, type EntryType, type Project } from '../src/domain/types'

// Made-up data. Amounts are written in rupees and stored as paise.
const project = (number: string, designQuote = 0, projectQuote = 0): Project => ({
  number, client: `Sample client ${number}`, status: 'Active',
  designQuote: designQuote * 100, executionQuote: 0, projectQuote: projectQuote * 100,
  receivedBefore: 0, spentBefore: 0,
})

let id = 0
const entry = (type: EntryType, rupees: number, fields: Partial<Entry>): Entry => ({
  id: String(++id), date: `2026-12-${String(id).padStart(2, '0')}`, type, amount: rupees * 100,
  account: null, project: null, category: null, paidTo: '', note: '', toAccount: null,
  whoseMoney: null, deleted: false, changedBy: 'test', changedAt: '2026-12-27T00:00:00Z',
  ...fields,
})

export const fixture: Book = {
  categories: DEFAULT_CATEGORIES,
  projects: [project('A', 100, 1000), project('B'), project('C')],
  entries: [
    entry('Opening', 500, { account: 'Current' }),
    entry('Money in', 1000, { account: 'Current', project: 'A', category: 'Project payment' }),
    entry('Money in', 800, { account: 'Current', project: 'B', category: 'Project payment' }),
    entry('Money in', 100, { account: 'Current', project: 'A', category: 'Design fee' }),
    entry('Expense', 900, { account: 'Current', project: 'A', category: 'Carpenter' }),
    entry('Withdraw and pay', 300, { account: 'Current', project: 'A', category: 'Plywood', whoseMoney: 'B' }),
    entry('Vendor refund', 50, { account: 'Current', project: 'A', category: 'Plywood', whoseMoney: 'B' }),
    entry('Expense', 40, { account: 'Current', category: 'Fuel', whoseMoney: 'B' }),
    entry('Repay', 40, { whoseMoney: 'B' }),
    entry('Lend', 150, { project: 'A', whoseMoney: 'Firm' }),
    entry('Repay', 250, { project: 'A', whoseMoney: 'B' }),
    entry('Transfer', 100, { account: 'Current', toAccount: 'Savings' }),
    entry('Fee or margin taken', 200, { account: 'Current', project: 'B', toAccount: 'Savings' }),
    entry('Fee or margin taken', 50, { project: 'B' }),
    entry('Client refund', 100, { account: 'Current', project: 'B' }),
    entry('Opening loan', 70, { project: 'C', whoseMoney: 'B' }),
  ],
}

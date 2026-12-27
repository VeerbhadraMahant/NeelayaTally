import * as fc from 'fast-check'
import { ACCOUNTS, ENTRY_TYPES, FIRM, type Book, type Entry } from '../src/domain/types'
import { categoriesFor, FIELD_RULES, validateEntry } from '../src/domain/validate'
import { fixture } from './fixture'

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

export const bookArb = fc.record({
  entries: fc.array(entryArb, { maxLength: 60, size: 'max' }),
  statuses: fc.tuple(...numbers.map(() => fc.constantFrom('Active' as const, 'Closed' as const))),
}).map(({ entries, statuses }): Book => ({ ...fixture, entries,
  projects: fixture.projects.map((p, i) => ({ ...p, status: statuses[i] })) }))

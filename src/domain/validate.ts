import { isDate } from './dates'
import { ACCOUNTS, FIRM, type Book, type Category, type Entry, type EntryType, type Group } from './types'

export type Field = 'account' | 'project' | 'category' | 'toAccount' | 'whoseMoney'
export type Need = 'required' | 'optional' | 'none'
export type Problem = { field: keyof Entry; message: string }

const rule = (account: Need, project: Need, category: Need, toAccount: Need, whoseMoney: Need) =>
  ({ account, project, category, toAccount, whoseMoney })
const spending = rule('required', 'optional', 'required', 'none', 'optional')
const loan = rule('none', 'optional', 'none', 'none', 'required')

export const FIELD_RULES: Record<EntryType, Record<Field, Need>> = {
  'Money in': rule('required', 'optional', 'required', 'none', 'none'),
  Expense: spending,
  'Withdraw and pay': spending,
  Transfer: rule('required', 'none', 'none', 'required', 'none'),
  'Fee or margin taken': rule('optional', 'required', 'none', 'optional', 'none'),
  'Vendor refund': spending,
  'Client refund': rule('required', 'required', 'none', 'none', 'none'),
  Lend: loan,
  Repay: loan,
  Opening: rule('required', 'optional', 'none', 'none', 'none'),
  'Opening loan': loan,
}

const MISSING: Record<Field, string> = {
  account: 'Choose an account.',
  project: 'Choose a project.',
  category: 'Choose a category.',
  toAccount: 'Choose the account the money goes to.',
  whoseMoney: 'Choose whose money this is.',
}
const UNUSED: Record<Field, string> = {
  account: 'This type of entry does not use an account.',
  project: 'This type of entry does not use a project.',
  category: 'This type of entry does not use a category.',
  toAccount: 'This type of entry does not use a second account.',
  whoseMoney: 'This type of entry does not use whose money.',
}

function groupsFor(type: EntryType, project: string | null): Group[] {
  if (FIELD_RULES[type].category === 'none') return []
  if (type === 'Money in') return project ? ['Client receipt'] : ['Firm income']
  return project ? ['Labour', 'Materials', 'Company'] : ['Company', 'Personal']
}

export function validateEntry(e: Entry, book: Pick<Book, 'projects' | 'categories'>): Problem[] {
  const problems: Problem[] = []
  const rules = FIELD_RULES[e.type]
  // one problem per field: the first one found wins
  const add = (field: keyof Entry, message: string) => {
    if (!problems.some((p) => p.field === field)) problems.push({ field, message })
  }
  const known = (party: string) => book.projects.some((p) => p.number === party)

  if (!Number.isSafeInteger(e.amount) || e.amount <= 0) add('amount', 'Enter an amount above zero.')
  if (!isDate(e.date)) add('date', 'Enter a real date.')

  for (const field of Object.keys(MISSING) as Field[]) {
    if (rules[field] === 'required' && !e[field]) add(field, MISSING[field])
    if (rules[field] === 'none' && e[field]) add(field, UNUSED[field])
  }

  for (const field of ['account', 'toAccount'] as const) {
    const account = e[field]
    if (rules[field] !== 'none' && account && !ACCOUNTS.includes(account))
      add(field, 'Choose Current, Savings or Cash.')
  }
  if (e.type === 'Fee or margin taken' && !e.account !== !e.toAccount) {
    const field = e.account ? 'toAccount' : 'account'
    add(field, 'Choose both accounts or leave both blank.')
  }
  if (rules.toAccount !== 'none' && e.account && e.account === e.toAccount)
    add('toAccount', 'Choose two different accounts.')
  if (e.type === 'Withdraw and pay' && e.account === 'Cash')
    add('account', 'Withdraw from a bank account, not from Cash.')

  if (rules.project !== 'none' && e.project && !known(e.project))
    add('project', 'Choose a project that is in the list.')
  if (rules.whoseMoney !== 'none' && e.whoseMoney) {
    if (e.whoseMoney !== FIRM && !known(e.whoseMoney))
      add('whoseMoney', 'Choose the firm or a project that is in the list.')
    else if (rules.whoseMoney === 'required' && e.whoseMoney === (e.project || FIRM))
      add('whoseMoney', 'A loan needs two different sides.')
  }

  if (rules.category !== 'none' && e.category) {
    const group = book.categories.find((c) => c.name === e.category)?.group
    if (!group) add('category', 'Choose a category that is in the list.')
    else if (!groupsFor(e.type, e.project).includes(group)) {
      if (!e.project && groupsFor(e.type, 'any').includes(group))
        add('project', group === 'Client receipt'
          ? 'Choose a project for a client receipt.'
          : 'Choose a project for labour and material costs.')
      else add('category', 'This category does not fit this entry.')
    }
  }
  return problems
}

export function categoriesFor(type: EntryType, project: string | null, categories: Category[]): Category[] {
  const groups = groupsFor(type, project)
  return categories.filter((c) => !c.archived && groups.includes(c.group))
}

export function similarEntries(e: Entry, entries: Entry[]): Entry[] {
  return entries.filter((o) => o.id !== e.id && !o.deleted && o.date === e.date &&
    o.amount === e.amount && (o.project || null) === (e.project || null) && o.account === e.account)
}

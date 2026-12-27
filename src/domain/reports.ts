import { addMonths } from './dates'
import type { Account, Book, Entry, Group } from './types'

export type Line = { entry: Entry; in: number; out: number; balance: number }
export type Tally = { rows: { category: string; group: Group; amount: number }[]
  projects: number; company: number; personal: number; moneyOut: number; moneyIn: number }

// Oldest first; sort is stable, so sheet order holds within a day.
const live = (book: Book) =>
  book.entries.filter((e) => !e.deleted).sort((a, b) => a.date.localeCompare(b.date))

const running = (moves: Omit<Line, 'balance'>[], sign: 1 | -1): Line[] => {
  let balance = 0
  return moves.map((m) => ({ ...m, balance: (balance += sign * (m.in - m.out)) }))
}

// Positive: spending. Negative: a vendor refund. Zero: not spending.
const spent = (e: Entry) =>
  e.type === 'Expense' || e.type === 'Withdraw and pay' ? e.amount : e.type === 'Vendor refund' ? -e.amount : 0

const move = (e: Entry, account: Account): [number, number] => {
  const own = e.account === account ? e.amount : 0
  switch (e.type) {
    case 'Opening': case 'Money in': case 'Vendor refund': return [own, 0]
    case 'Expense': case 'Client refund': return [0, own]
    case 'Withdraw and pay': {
      const cash = account === 'Cash' && e.account !== 'Cash' ? e.amount : 0
      return [cash, own + cash]
    }
    case 'Transfer': case 'Fee or margin taken':
      return e.account ? [e.toAccount === account ? e.amount : 0, own] : [0, 0]
    default: return [0, 0]
  }
}

export function accountStatement(book: Book, account: Account): Line[] {
  const moves = live(book).map((entry) => {
    const [i, o] = move(entry, account)
    return { entry, in: i, out: o }
  })
  return running(moves.filter((m) => m.in || m.out), 1)
}

/** What the account held at the end of the day a real balance was typed, and how much more that is than the real one. */
export function compareReal(book: Book, real: { account: Account; amount: number; date: string }): { balance: number; gap: number } {
  const balance = accountStatement(book, real.account).findLast((l) => l.entry.date <= real.date)?.balance ?? 0
  return { balance, gap: balance - real.amount }
}

/** Months to choose from, newest first: this month and every month with an entry. */
export const monthsUsed = (book: Book, thisMonth: string): string[] =>
  [...new Set([thisMonth, ...book.entries.map((e) => e.date.slice(0, 7))])].sort().reverse()

export function projectPage(book: Book, project: string): { receipts: Entry[]; work: Line[]; materials: Line[] } {
  const own = live(book).filter((e) => e.project === project)
  const materialNames = new Set(book.categories.filter((c) => c.group === 'Materials').map((c) => c.name))
  const ledger = (materials: boolean) => running(
    own.filter((e) => spent(e) && materialNames.has(e.category ?? '') === materials)
      .map((entry) => ({ entry, in: Math.max(-spent(entry), 0), out: Math.max(spent(entry), 0) })),
    -1,
  )
  return {
    receipts: own.filter((e) => e.type === 'Money in' || e.type === 'Client refund'),
    work: ledger(false),
    materials: ledger(true),
  }
}

export function monthlyTally(book: Book, month: string): Tally {
  const groups = new Map(book.categories.map((c) => [c.name, c.group]))
  const amounts = new Map<string, number>()
  const t = { projects: 0, company: 0, personal: 0, moneyOut: 0, moneyIn: 0 }
  for (const e of live(book)) {
    if (!e.date.startsWith(month)) continue
    if (e.type === 'Money in') t.moneyIn += e.amount
    if (e.type === 'Client refund') t.moneyIn -= e.amount
    const amount = spent(e)
    if (!amount) continue
    t.moneyOut += amount
    const category = e.category ?? ''
    amounts.set(category, (amounts.get(category) ?? 0) + amount)
    if (e.project) t.projects += amount
    else if (groups.get(category) === 'Company') t.company += amount
    else if (groups.get(category) === 'Personal') t.personal += amount
  }
  const rows = book.categories.flatMap((c) => {
    const amount = amounts.get(c.name)
    return amount ? [{ category: c.name, group: c.group, amount }] : []
  })
  return { rows, ...t }
}

export function trend(book: Book, lastMonth: string): ({ month: string } & Omit<Tally, 'rows'>)[] {
  return Array.from({ length: 12 }, (_, i) => {
    const month = addMonths(lastMonth, i - 11)
    const { rows: _rows, ...totals } = monthlyTally(book, month)
    return { month, ...totals }
  })
}

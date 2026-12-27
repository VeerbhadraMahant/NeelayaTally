import { isDate } from '../domain/dates'
import { parseRupees } from '../domain/money'
import {
  ACCOUNTS, ENTRY_TYPES, FIRM, GROUPS, type Account, type Book, type Category, type Entry, type Project,
} from '../domain/types'
import { validateEntry } from '../domain/validate'
import type { Cell } from './sheetsApi'

export const TABS = {
  entries: 'Entries', projects: 'Projects', categories: 'Categories', real: 'Real balances',
} as const
export type TabName = (typeof TABS)[keyof typeof TABS]

export const HEADINGS: Record<TabName, string[]> = {
  Entries: ['ID', 'Date', 'Type', 'Amount', 'Account', 'Project', 'Category', 'Paid to', 'Note',
    'To account', 'Whose money', 'Deleted', 'Changed by', 'Changed at'],
  Projects: ['Number', 'Client name', 'Status', 'Design quote', 'Execution quote', 'Project quote',
    'Received before', 'Spent before'],
  Categories: ['Name', 'Group', 'Archived'],
  'Real balances': ['Account', 'Real balance', 'Date typed'],
}

export class MissingHeading extends Error {
  tab: string
  heading: string
  constructor(tab: string, heading: string) {
    super(`The "${tab}" tab has no "${heading}" column.`)
    this.tab = tab
    this.heading = heading
  }
}

export type RowProblem = { tab: string; row: number; messages: string[] }
export type RealBalance = { account: Account; amount: number; date: string }
export type Loaded = {
  book: Book
  real: RealBalance[]
  problems: RowProblem[]
  rowOf: Record<string, number> // sheet row of every entry ID, including rows left out
  missingIds: number[]
}

const DAY = 86_400_000
const EPOCH = Date.UTC(1899, 11, 30) // day 0 in Google Sheets

export const dateToSerial = (date: string): number => (Date.parse(`${date}T00:00:00Z`) - EPOCH) / DAY
export const serialToDate = (n: number): string => new Date(EPOCH + n * DAY).toISOString().slice(0, 10)

const isBlank = (c: Cell | undefined) => c === null || c === undefined || c === false || String(c).trim() === ''

/** Reads one row by heading and collects what is wrong with it. */
class Row {
  messages: string[] = []
  constructor(readonly row: number, private at: (heading: string) => Cell | undefined) {}

  text(heading: string): string {
    const c = this.at(heading)
    return c === null || c === undefined ? '' : String(c).trim()
  }

  oneOf<T extends string>(heading: string, allowed: readonly T[]): T | null {
    const text = this.text(heading)
    if ((allowed as readonly string[]).includes(text)) return text as T
    if (text) this.messages.push(`${heading} "${text}" is not one of: ${allowed.join(', ')}.`)
    return null
  }

  /** Paise. A blank cell is null. */
  money(heading: string, canBeNegative = false): number | null {
    const c = this.at(heading)
    if (typeof c === 'number') {
      const paise = Math.round(c * 100)
      if (Math.abs(c * 100 - paise) < 0.001 && (paise >= 0 || canBeNegative)) return paise
    } else {
      const text = this.text(heading)
      if (!text) return null
      const paise = parseRupees(text)
      if (paise !== null) return paise
    }
    this.messages.push(`${heading} "${this.text(heading)}" is not a clear amount in rupees.`)
    return null
  }

  date(heading: string): string {
    const c = this.at(heading)
    const text = this.text(heading)
    const date = typeof c === 'number' && Number.isInteger(c) && c > 0 && c < 100_000 ? serialToDate(c) : text
    // Text such as 12/06/2026 could be June or December, so it is never guessed.
    // Day numbers under 2000 are far more likely to be an amount in the wrong column.
    if (isDate(date) && date >= '2000-01-01') return date
    this.messages.push(!text ? `${heading} is missing.`
      : isDate(date) ? `${heading} "${date}" is before the year 2000.` : `${heading} "${text}" is not a clear date.`)
    return ''
  }

  flag(heading: string): boolean {
    const text = this.text(heading).toLowerCase()
    if (text !== '' && text !== 'true' && text !== 'false')
      this.messages.push(`${heading} must be TRUE or blank.`)
    return text === 'true'
  }
}

export function decode(raw: Record<string, Cell[][]>): Loaded {
  const problems: RowProblem[] = []

  /** Runs `read` on each filled row and keeps the results that have no problems. */
  function readTab<T>(tab: TabName, read: (row: Row) => T): T[] {
    const [heading = [], ...rows] = raw[tab] ?? []
    const names = heading.map((h) => String(h ?? '').trim())
    for (const h of HEADINGS[tab]) {
      if (!names.includes(h)) throw new MissingHeading(tab, h)
      // With two, the app could read one and overwrite the other.
      if (names.indexOf(h) !== names.lastIndexOf(h)) throw new Error(`The "${tab}" tab has two "${h}" columns.`)
    }
    return rows.flatMap((cells, i) => {
      if (HEADINGS[tab].every((h) => isBlank(cells[names.indexOf(h)]))) return []
      const row = new Row(i + 2, (h) => cells[names.indexOf(h)])
      const value = read(row)
      if (row.messages.length === 0) return [value]
      problems.push({ tab, row: row.row, messages: row.messages })
      return []
    })
  }

  const unique = (seen: Set<string>, key: string, row: Row, what: string) => {
    if (!key) row.messages.push(`${what} is missing.`)
    else if (seen.has(key)) row.messages.push(`${what} "${key}" is already used by an earlier row.`)
    else seen.add(key)
  }

  const numbers = new Set<string>()
  const projects = readTab(TABS.projects, (r): Project => {
    const number = r.text('Number')
    unique(numbers, number, r, 'Number')
    if (number === FIRM) r.messages.push(`A project cannot be called "${FIRM}".`)
    return {
      number, client: r.text('Client name'),
      status: r.oneOf('Status', ['Active', 'Closed']) ?? 'Active',
      designQuote: r.money('Design quote') ?? 0,
      executionQuote: r.money('Execution quote') ?? 0,
      projectQuote: r.money('Project quote') ?? 0,
      receivedBefore: r.money('Received before') ?? 0,
      spentBefore: r.money('Spent before') ?? 0,
    }
  })

  const names = new Set<string>()
  const categories = readTab(TABS.categories, (r): Category => {
    const name = r.text('Name')
    unique(names, name, r, 'Name')
    const group = r.oneOf('Group', GROUPS)
    if (!r.text('Group')) r.messages.push('Group is missing.')
    return { name, group: group ?? 'Company', archived: r.flag('Archived') }
  })

  const typed = new Set<string>()
  const real = readTab(TABS.real, (r): RealBalance => {
    unique(typed, r.text('Account'), r, 'Account')
    const account = r.oneOf('Account', ACCOUNTS)
    const amount = r.money('Real balance', true)
    if (!r.text('Real balance')) r.messages.push('Real balance is missing.')
    return { account: account ?? 'Current', amount: amount ?? 0, date: r.date('Date typed') }
  })

  const rowOf: Record<string, number> = {}
  const missingIds: number[] = []
  const ids = new Set<string>()
  const entries = readTab(TABS.entries, (r): Entry => {
    let id = r.text('ID')
    if (!id) {
      id = crypto.randomUUID()
      missingIds.push(r.row)
    }
    unique(ids, id, r, 'ID')
    rowOf[id] ??= r.row

    const type = r.oneOf('Type', ENTRY_TYPES)
    if (!r.text('Type')) r.messages.push('Type is missing.')
    const amount = r.money('Amount')
    if (!r.text('Amount')) r.messages.push('Amount is missing.')
    const entry: Entry = {
      id, type: type ?? 'Expense', amount: amount ?? 0,
      date: r.date('Date'),
      account: r.oneOf('Account', ACCOUNTS),
      project: r.text('Project') || null,
      category: r.text('Category') || null,
      paidTo: r.text('Paid to'), note: r.text('Note'),
      toAccount: r.oneOf('To account', ACCOUNTS),
      whoseMoney: r.text('Whose money') || null,
      deleted: r.flag('Deleted'),
      changedBy: r.text('Changed by'), changedAt: r.text('Changed at'),
    }
    // Only check the rules once every cell could be read, so one mistake gives one message.
    if (r.messages.length === 0)
      r.messages.push(...validateEntry(entry, { projects, categories }).map((p) => p.message))
    return entry
  })

  return { book: { entries, projects, categories }, real, problems, rowOf, missingIds }
}

/** Follows the sheet's own column order. A column the app does not know gets null: leave it alone. */
const encode = (values: Record<string, Cell>, heading: Cell[]): Cell[] =>
  heading.map((h) => {
    const name = String(h ?? '').trim()
    return Object.hasOwn(values, name) ? values[name] : null
  })

export const encodeEntry = (e: Entry, heading: Cell[]): Cell[] => encode({
  ID: e.id, Date: dateToSerial(e.date), Type: e.type, Amount: e.amount / 100,
  Account: e.account ?? '', Project: e.project ?? '', Category: e.category ?? '',
  'Paid to': e.paidTo, Note: e.note, 'To account': e.toAccount ?? '',
  'Whose money': e.whoseMoney ?? '', Deleted: e.deleted ? true : '',
  'Changed by': e.changedBy, 'Changed at': e.changedAt,
}, heading)

export const encodeProject = (p: Project, heading: Cell[]): Cell[] => encode({
  Number: p.number, 'Client name': p.client, Status: p.status,
  'Design quote': p.designQuote / 100, 'Execution quote': p.executionQuote / 100,
  'Project quote': p.projectQuote / 100, 'Received before': p.receivedBefore / 100,
  'Spent before': p.spentBefore / 100,
}, heading)

export const encodeCategory = (c: Category, heading: Cell[]): Cell[] => encode({
  Name: c.name, Group: c.group, Archived: c.archived ? true : '',
}, heading)

export const encodeRealBalance = (b: RealBalance, heading: Cell[]): Cell[] => encode({
  Account: b.account, 'Real balance': b.amount / 100, 'Date typed': dateToSerial(b.date),
}, heading)

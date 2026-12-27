import { addMonths, today } from '../domain/dates'
import { computeLedger } from '../domain/ledger'
import { monthlyTally, trend } from '../domain/reports'
import { ACCOUNTS, DEFAULT_CATEGORIES, FIRM, type Category, type Entry, type Project } from '../domain/types'
import {
  decode, encodeCategory, encodeEntry, encodeProject, encodeRealBalance, HEADINGS, TABS,
  type Loaded, type RealBalance, type TabName,
} from './codec'
import type { Access, Cell, SheetsApi } from './sheetsApi'

/** The row is no longer what the person was looking at. current is null if it cannot be read. */
export class Conflict extends Error {
  current: Entry | null
  constructor(current: Entry | null) {
    super('Someone changed this entry in the meantime.')
    this.current = current
  }
}

export interface Tally {
  readonly access: Access
  readonly loaded: Loaded
  refresh(): Promise<void>
  addEntry(e: Entry): Promise<void>
  /** Delete and restore are changes too. */
  changeEntry(before: Entry, after: Entry): Promise<void>
  saveProject(before: Project | null, after: Project): Promise<void>
  saveCategory(before: Category | null, after: Category): Promise<void>
  saveRealBalance(b: RealBalance): Promise<void>
  updateReports(now: Date): Promise<void>
  backup(date: string): Promise<void>
}

type Raw = Record<string, Cell[][]>
type RowWrite = { row: number; cells: Cell[] }

export function createTally(api: SheetsApi, title: string): Promise<string> {
  const heading = HEADINGS.Categories
  return api.create(title, {
    [TABS.entries]: [HEADINGS.Entries],
    [TABS.projects]: [HEADINGS.Projects],
    [TABS.categories]: [heading, ...DEFAULT_CATEGORIES.map((c) => encodeCategory(c, heading))],
    [TABS.real]: [HEADINGS['Real balances']],
  })
}

export async function openTally(api: SheetsApi, sheetId: string): Promise<Tally> {
  const store = new SheetTally(api, sheetId)
  await store.refresh()
  return store
}

const text = (c: Cell | undefined) => String(c ?? '').trim()

/** Text as it will be read back, so that a saved entry can be compared with the sheet. */
const tidy = (e: Entry): Entry => ({
  ...e, paidTo: e.paidTo.trim(), note: e.note.trim(), project: e.project?.trim() || null,
  category: e.category?.trim() || null, whoseMoney: e.whoseMoney?.trim() || null,
})
const sameCells = (a: Cell[], b: Cell[]) => JSON.stringify(a) === JSON.stringify(b)
const sameEntry = (a: Entry, b: Entry) =>
  sameCells(encodeEntry(a, HEADINGS.Entries), encodeEntry(b, HEADINGS.Entries))
const VIEW_ONLY = 'You can view this sheet but not change it.'
const CHANGED = 'This was changed in the sheet in the meantime, so nothing was saved. Close the form and open it again to see what is there now.'
const unstamped = (e: Entry): Entry => ({ ...e, changedBy: '', changedAt: '' })

/** A null cell keeps what is there. A row past the end is added. */
function withRows(raw: Raw, tab: TabName, writes: RowWrite[]): Raw {
  const rows = [...raw[tab]]
  for (const { row, cells } of writes) {
    const old = rows[row - 1] ?? []
    rows[row - 1] = Array.from({ length: Math.max(old.length, cells.length) },
      (_, i) => cells[i] ?? old[i] ?? null)
  }
  return { ...raw, [tab]: rows }
}

class SheetTally implements Tally {
  access!: Access
  loaded!: Loaded
  private raw: Raw = {}
  private last: Promise<unknown> = Promise.resolve()
  // shortcut: forgotten on a reload, after which a half-done rename says the new name is used and is
  // finished by hand in the sheet; keep it in the sheet if that ever happens in practice.
  /** Category saves begun here, as [old name, new name]. Only these may continue onto a row that is already there. */
  private begun = new Set<string>()

  constructor(private api: SheetsApi, private sheetId: string) {}

  private finish(name: string) {
    for (const step of this.begun) if (JSON.parse(step)[1] === name) this.begun.delete(step)
  }

  /** One job at a time, so a double tap cannot add the same entry twice. */
  private queue(job: () => Promise<void>): Promise<void> {
    const run = this.last.then(job)
    this.last = run.catch(() => {})
    return run
  }

  /** Every save starts from what is in the sheet now. */
  private save(job: () => Promise<void>): Promise<void> {
    return this.queue(async () => {
      if (!this.access.canEdit) throw new Error(VIEW_ONLY)
      await this.load()
      await job()
    })
  }

  private async load(): Promise<void> {
    const raw = await this.api.read(this.sheetId, Object.values(TABS))
    const loaded = decode(raw)
    this.raw = raw
    if (this.access.canEdit && loaded.missingIds.length > 0) {
      const idOf = new Map(Object.entries(loaded.rowOf).map(([id, row]) => [row, id]))
      await this.write(TABS.entries, loaded.missingIds.map((row) =>
        ({ row, cells: this.heading(TABS.entries).map((h) => (text(h) === 'ID' ? idOf.get(row)! : null)) })))
    } else this.loaded = loaded
  }

  private heading = (tab: TabName): Cell[] => this.raw[tab][0]

  /** Row number by the tab's key column (ID, Number, Name or Account); 0 if there is none. */
  private rowWith(tab: TabName, key: string): number {
    const column = this.heading(tab).findIndex((h) => text(h) === HEADINGS[tab][0])
    return this.raw[tab].findIndex((cells, i) => i > 0 && text(cells[column]) === key) + 1
  }

  /** Refuses a change that would leave this row, or any other, out of the totals. */
  private check(tab: TabName, writes: RowWrite[]): { raw: Raw; loaded: Loaded } {
    const raw = withRows(this.raw, tab, writes)
    const loaded = decode(raw)
    const own = loaded.problems.find((p) => p.tab === tab && writes.some((w) => w.row === p.row))
    const wasBroken = (tab: string, row: number) =>
      this.loaded.problems.some((p) => p.tab === tab && p.row === row)
    if (own && !wasBroken(own.tab, own.row)) throw new Error(own.messages.join(' '))
    const broken = loaded.problems.filter((p) => !wasBroken(p.tab, p.row)).length
    if (broken > 0) throw new Error(`This change would leave ${broken} rows out of the totals.`)
    return { raw, loaded }
  }

  private async write(tab: TabName, writes: RowWrite[]): Promise<void> {
    const next = { raw: withRows(this.raw, tab, writes) }
    await this.api.writeRows(this.sheetId, tab, writes)
    this.raw = next.raw
    this.loaded = decode(next.raw)
  }

  private async change(tab: TabName, writes: RowWrite[]): Promise<void> {
    this.check(tab, writes)
    await this.write(tab, writes)
  }

  private async append(tab: TabName, cells: Cell[]): Promise<void> {
    const next = this.check(tab, [{ row: this.raw[tab].length + 1, cells }])
    await this.api.append(this.sheetId, tab, cells)
    Object.assign(this, next)
  }

  refresh(): Promise<void> {
    return this.queue(async () => {
      this.access = await this.api.access(this.sheetId)
      await this.load()
    })
  }

  private stamp = (e: Entry): Entry =>
    tidy({ ...e, changedBy: this.access.userName, changedAt: new Date().toISOString() })

  private entry = (id: string) => this.loaded.book.entries.find((e) => e.id === id) ?? null

  addEntry(e: Entry): Promise<void> {
    return this.save(async () => {
      const entry = this.stamp(e)
      if (this.rowWith(TABS.entries, entry.id)) {
        // An earlier try got through although its reply was lost.
        const current = this.entry(entry.id)
        if (current && sameEntry(unstamped(current), unstamped(entry))) return
        throw new Conflict(current)
      }
      await this.append(TABS.entries, encodeEntry(entry, this.heading(TABS.entries)))
    })
  }

  // shortcut: every save reads the sheet and then writes by row number, so a change or a sort made
  // in the sheet in that moment is not caught; move to a server if several people edit at once.
  changeEntry(before: Entry, after: Entry): Promise<void> {
    return this.save(async () => {
      const entry = this.stamp({ ...after, id: before.id })
      const current = this.entry(before.id)
      if (current && sameEntry(unstamped(current), unstamped(entry))) return
      if (!current || !sameEntry(current, before)) throw new Conflict(current)
      await this.change(TABS.entries, [{ row: this.rowWith(TABS.entries, before.id),
        cells: encodeEntry(entry, this.heading(TABS.entries)) }])
    })
  }

  saveProject(before: Project | null, after: Project): Promise<void> {
    return this.save(async () => {
      const project = { ...after, number: after.number.trim(), client: after.client.trim() }
      const heading = this.heading(TABS.projects)
      const row = this.rowWith(TABS.projects, project.number)
      const cells = encodeProject(project, heading)
      const current = this.loaded.book.projects.find((p) => p.number === project.number)
      const isNow = (p: Project) => current !== undefined && sameCells(encodeProject(current, heading), encodeProject(p, heading))
      if (isNow(project)) return
      if (!before) {
        if (row) throw new Error(`Project number ${project.number} is already used.`)
        return this.append(TABS.projects, cells)
      }
      if (before.number !== project.number) throw new Error('A project keeps its number.')
      if (!isNow(before)) throw new Error(CHANGED)
      await this.change(TABS.projects, [{ row, cells }])
    })
  }

  saveCategory(before: Category | null, after: Category): Promise<void> {
    return this.save(async () => {
      const category = { ...after, name: after.name.trim() }
      const heading = this.heading(TABS.categories)
      const cells = encodeCategory(category, heading)
      const row = this.rowWith(TABS.categories, category.name)

      const isNow = (c: Category) => {
        const current = this.loaded.book.categories.find((x) => x.name === c.name)
        return current !== undefined && sameCells(encodeCategory(current, heading), encodeCategory(c, heading))
      }
      const isSame = isNow(category)
      if (before?.name === category.name) {
        if (isSame) return
        if (!isNow(before)) throw new Error(CHANGED)
        if (before.group !== category.group && this.loaded.book.entries.some((e) => e.category === before.name))
          throw new Error('Entries use this category, so its group cannot be changed.')
        return this.change(TABS.categories, [{ row, cells }])
      }
      const taken = new Error(`Category ${category.name} is already used.`)
      const step = JSON.stringify([before?.name, category.name])
      if (row && !(isSame && this.begun.has(step))) throw taken
      if (!before) {
        this.finish(category.name) // from here on the name is its own category, not half of a rename
        this.begun.add(step)
        if (!row) await this.append(TABS.categories, cells)
        this.finish(category.name)
        return
      }

      if (before.group === 'Client receipt')
        throw new Error('The calculations depend on this name, so it cannot be changed.')
      // Its row is already gone when only the last reply of an earlier try was lost.
      if (this.rowWith(TABS.categories, before.name) ? !isNow(before) : !row) throw new Error(CHANGED)
      if (before.group !== category.group)
        throw new Error('Change the name and the group one at a time.')

      // Each step leaves a sheet that works, and a retry skips the steps already done.
      const rowsUsing = (name: string) => {
        const column = this.heading(TABS.entries).findIndex((h) => text(h) === 'Category')
        return this.raw[TABS.entries].flatMap((r, i) => (i > 0 && text(r[column]) === name ? [i + 1] : []))
      }
      const used = rowsUsing(before.name)
      // A half-done rename has entries under one name only. Under both, they are two real categories.
      if (row && used.length > 0 && rowsUsing(category.name).length > 0) throw taken
      this.begun.add(step)
      if (!row) await this.append(TABS.categories, cells)
      if (used.length > 0) {
        const newName = this.heading(TABS.entries).map((h) => (text(h) === 'Category' ? category.name : null))
        await this.change(TABS.entries, used.map((r) => ({ row: r, cells: newName })))
      }
      const old = this.rowWith(TABS.categories, before.name)
      const blank = heading.map((h) => (HEADINGS.Categories.includes(text(h)) ? '' : null))
      if (old) await this.change(TABS.categories, [{ row: old, cells: blank }])
      this.finish(category.name)
    })
  }

  // shortcut: the last real balance typed wins; compare first, as projects do, if several people type them.
  saveRealBalance(b: RealBalance): Promise<void> {
    return this.save(async () => {
      const row = this.rowWith(TABS.real, b.account)
      const cells = encodeRealBalance(b, this.heading(TABS.real))
      if (row) await this.change(TABS.real, [{ row, cells }])
      else await this.append(TABS.real, cells)
    })
  }

  updateReports(now: Date): Promise<void> {
    return this.save(() => this.api.replaceTabs(this.sheetId, reportTabs(this.loaded, now)))
  }

  backup(date: string): Promise<void> {
    return this.queue(async () => {
      if (!this.access.canEdit) throw new Error(VIEW_ONLY)
      await this.api.backup(this.sheetId, `Tally backup ${date}`, date)
      this.access = { ...this.access, lastBackup: date }
    })
  }
}

function reportTabs({ book, real, problems }: Loaded, now: Date): Record<string, Cell[][]> {
  const ledger = computeLedger(book)
  const rs = (paise: number) => paise / 100
  const top: Cell[][] = [
    ['Updated', `${today(now)} ${now.toTimeString().slice(0, 5)}`],
    ...(problems.length > 0 ? [[`${problems.length} rows are left out because something in them is wrong.`]] : []),
    [],
  ]
  const thisMonth = today(now).slice(0, 7)
  const months = Array.from({ length: 12 }, (_, i) => addMonths(thisMonth, i - 11))
  const tallies = months.map((m) => new Map(monthlyTally(book, m).rows.map((r) => [r.category, r.amount])))

  return {
    'Report Accounts': [...top,
      ['Account', 'Balance', 'Real balance', 'Real balance typed on'],
      ...ACCOUNTS.map((a): Cell[] => {
        const typed = real.find((r) => r.account === a)
        return [a, rs(ledger.accounts[a]), typed ? rs(typed.amount) : '', typed?.date ?? '']
      }),
      [],
      ['Funds held for', 'Amount'],
      ...[FIRM, ...book.projects.map((p) => p.number)].map((party) => [party, rs(ledger.funds[party])]),
      [],
      ['Difference (should be 0)', rs(ledger.difference)],
    ],
    'Report Projects': [...top,
      ['Project', 'Client', 'Status', 'Quoted', 'Received', 'Balance due', 'Spent', 'Labour', 'Materials',
        'Other', 'Profit so far', 'Expected profit', 'Funds left', 'Margin to take', 'Loss'],
      ...book.projects.map((p) => {
        const t = ledger.projects[p.number]
        return [p.number, p.client, p.status, ...[t.quoted, t.received, t.balanceDue, t.spent, t.labour,
          t.materials, t.other, t.profitSoFar, t.expectedProfit, t.fundsLeft, t.marginToTake, t.loss].map(rs)]
      }),
    ],
    'Report Borrowing': [...top,
      ['Owes', 'To', 'Amount'],
      ...ledger.debts.map((d) => [d.owes, d.to, rs(d.amount)]),
    ],
    'Report Monthly': [...top,
      ['Month', 'Money in', 'Projects', 'Company', 'Personal'],
      ...trend(book, thisMonth).map((m) => [m.month, ...[m.moneyIn, m.projects, m.company, m.personal].map(rs)]),
      [],
      ['Category', 'Group', ...months],
      ...book.categories.filter((c) => tallies.some((t) => t.has(c.name)))
        .map((c) => [c.name, c.group, ...tallies.map((t) => rs(t.get(c.name) ?? 0))]),
    ],
  }
}

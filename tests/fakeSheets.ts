import type { Access, Cell, SheetsApi } from '../src/store/sheetsApi'

const filled = (row: Cell[]) => row.some((c) => c !== null && c !== '')

/** Sheets kept in memory. Tests may read and change `tabs` directly, as a person would by hand. */
export class FakeSheets implements SheetsApi {
  sheets: Record<string, Record<string, Cell[][]>> = {}
  who: Access = { title: 'Tally', canEdit: true, userName: 'Test user', lastBackup: null }
  writes: string[] = []
  /** While set, every call fails with it. */
  down: Error | null = null
  backups: string[] = []
  private failure: { error: Error; when: 'before' | 'after'; skip: number } | null = null

  get tabs() {
    return Object.values(this.sheets)[0]
  }

  /** Fails one write. 'after' means it went through but the reply was lost. */
  failNext(error: Error, when: 'before' | 'after', skip = 0) {
    this.failure = { error, when, skip }
  }

  private async write(what: string, job: () => void) {
    if (this.down) throw this.down
    const f = this.failure
    const fails = f && f.skip-- === 0
    if (fails) this.failure = null
    if (fails && f.when === 'before') throw f.error
    job()
    this.writes.push(what)
    if (fails) throw f.error
  }

  async create(title: string, tabs: Record<string, Cell[][]>) {
    const id = `sheet-${Object.keys(this.sheets).length + 1}`
    await this.write(`create ${title}`, () => { this.sheets[id] = structuredClone(tabs) })
    return id
  }

  async access() {
    if (this.down) throw this.down
    return { ...this.who }
  }

  async read(id: string, tabs: string[]) {
    if (this.down) throw this.down
    return structuredClone(Object.fromEntries(tabs.map((t) => [t, this.sheets[id][t] ?? []])))
  }

  append(id: string, tab: string, row: Cell[]) {
    return this.write(`append ${tab}`, () => {
      const rows = this.sheets[id][tab]
      rows.splice(rows.findLastIndex(filled) + 1, 0, row.map((c) => c ?? ''))
    })
  }

  writeRows(id: string, tab: string, writes: { row: number; cells: Cell[] }[]) {
    return this.write(`writeRows ${tab}`, () => {
      for (const { row, cells } of writes) {
        const target = this.sheets[id][tab][row - 1]
        cells.forEach((c, i) => { if (c !== null) target[i] = c })
      }
    })
  }

  replaceTabs(id: string, tabs: Record<string, Cell[][]>) {
    return this.write('replaceTabs', () => { Object.assign(this.sheets[id], structuredClone(tabs)) })
  }

  backup(_id: string, title: string, date: string) {
    return this.write('backup', () => {
      this.backups.push(title)
      this.who = { ...this.who, lastBackup: date }
    })
  }
}

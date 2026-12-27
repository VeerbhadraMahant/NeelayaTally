import { beforeEach, describe, expect, it } from 'vitest'
import { computeLedger } from '../../src/domain/ledger'
import { DEFAULT_CATEGORIES, type Entry } from '../../src/domain/types'
import { dateToSerial, encodeEntry, HEADINGS } from '../../src/store/codec'
import { Offline } from '../../src/store/sheetsApi'
import { Conflict, createTally, openTally, type Tally } from '../../src/store/tallyStore'
import { FakeSheets } from '../fakeSheets'
import { fixture } from '../fixture'

let api: FakeSheets
let id: string
let tally: Tally

const column = (tab: keyof typeof HEADINGS, heading: string) => api.tabs[tab][0].indexOf(heading)
const entry = (entryId: string) => tally.loaded.book.entries.find((e) => e.id === entryId)!
const category = (name: string) => tally.loaded.book.categories.find((c) => c.name === name)!
const fuel: Entry = { ...fixture.entries[7], id: 'new', amount: 12345, whoseMoney: null }

beforeEach(async () => {
  api = new FakeSheets()
  id = await createTally(api, 'Tally')
  tally = await openTally(api, id)
  for (const p of fixture.projects) await tally.saveProject(null, p)
  api.tabs.Entries.push(...fixture.entries.map((e) => encodeEntry(e, HEADINGS.Entries)))
  await tally.refresh()
  api.writes = []
})

describe('createTally', () => {
  it('writes the headings and default categories, and nothing else', async () => {
    const fresh = new FakeSheets()
    const { loaded } = await openTally(fresh, await createTally(fresh, 'Tally'))
    expect(fresh.writes).toEqual(['create Tally'])
    expect(loaded.book).toEqual({ entries: [], projects: [], categories: DEFAULT_CATEGORIES })
  })
})

describe('entries', () => {
  it('adds an entry that is there when the sheet is opened again', async () => {
    await tally.addEntry(fuel)
    const again = await openTally(api, id)
    const saved = again.loaded.book.entries.at(-1)!
    expect(saved).toEqual({ ...fuel, changedBy: 'Test user', changedAt: saved.changedAt })
    expect(Date.parse(saved.changedAt)).toBeGreaterThan(Date.now() - 60_000)
    expect(tally.loaded).toEqual(again.loaded)
  })

  it('leaves one row when the reply is lost and the save is tried again', async () => {
    const before = api.tabs.Entries.length
    api.failNext(new Offline(), 'after')
    await expect(tally.addEntry({ ...fuel, note: ' typed with spaces ' })).rejects.toThrow(Offline)
    await tally.addEntry({ ...fuel, note: ' typed with spaces ' })
    expect(api.tabs.Entries).toHaveLength(before + 1)
  })

  it('says so when the form was changed after a save whose reply was lost', async () => {
    api.failNext(new Offline(), 'after')
    await expect(tally.addEntry(fuel)).rejects.toThrow(Offline)
    await expect(tally.addEntry({ ...fuel, amount: 99 })).rejects.toMatchObject({ current: { amount: 12345 } })
  })

  it('adds one row on a double tap', async () => {
    const before = api.tabs.Entries.length
    await Promise.all([tally.addEntry(fuel), tally.addEntry(fuel)])
    expect(api.tabs.Entries).toHaveLength(before + 1)
  })

  it('refuses an invalid entry', async () => {
    await expect(tally.addEntry({ ...fuel, amount: 0 })).rejects.toThrow('Enter an amount above zero.')
    await expect(tally.changeEntry(entry('8'), { ...entry('8'), account: null })).rejects.toThrow('Choose an account.')
    expect(api.writes).toEqual([])
  })

  it('stores text that looks like a formula as text', async () => {
    await tally.addEntry({ ...fuel, note: '=1+1' })
    expect(api.tabs.Entries.at(-1)![column('Entries', 'Note')]).toBe('=1+1')
  })

  it('stops when the row was changed by hand', async () => {
    const seen = entry('8')
    api.tabs.Entries[8][column('Entries', 'Amount')] = 41
    const sheet = structuredClone(api.tabs)
    const change = tally.changeEntry(seen, { ...seen, note: 'x' })
    await expect(change).rejects.toThrow(Conflict)
    await expect(change).rejects.toMatchObject({ current: { amount: 4100 } })
    expect(api.tabs).toEqual(sheet)
  })

  it('stops when the row is gone or can no longer be read', async () => {
    const seen = entry('8')
    api.tabs.Entries[8][column('Entries', 'Amount')] = 'forty'
    await expect(tally.changeEntry(seen, { ...seen, note: 'x' })).rejects.toMatchObject({ current: null })
    api.tabs.Entries.splice(8, 1)
    await expect(tally.changeEntry(seen, { ...seen, note: 'x' })).rejects.toMatchObject({ current: null })
  })

  it('writes to the right row after the sheet is sorted differently', async () => {
    const [heading, ...rows] = api.tabs.Entries
    api.tabs.Entries = [heading, ...rows.reverse()]
    await tally.changeEntry(entry('8'), { ...entry('8'), amount: 5000 })
    const amounts = Object.fromEntries((await openTally(api, id)).loaded.book.entries.map((e) => [e.id, e.amount]))
    expect(amounts).toEqual(Object.fromEntries(fixture.entries.map((e) => [e.id, e.id === '8' ? 5000 : e.amount])))
  })

  it('can repeat a change whose reply was lost', async () => {
    const seen = entry('8')
    api.failNext(new Offline(), 'after')
    await expect(tally.changeEntry(seen, { ...seen, deleted: true })).rejects.toThrow(Offline)
    await tally.changeEntry(seen, { ...seen, deleted: true })
    expect(entry('8').deleted).toBe(true)
    expect(api.writes).toEqual(['writeRows Entries'])
  })

  it('keeps columns it does not know', async () => {
    api.tabs.Entries.forEach((r, i) => r.push(i === 0 ? 'My notes' : `mine ${i}`))
    await tally.changeEntry(entry('8'), { ...entry('8'), amount: 5000 })
    expect(api.tabs.Entries[8].at(-1)).toBe('mine 8')
  })

  it('gives an ID to a row typed by hand, once', async () => {
    const typed = encodeEntry({ ...fuel, id: '' }, HEADINGS.Entries)
    api.tabs.Entries.push(typed)
    await tally.refresh()
    const given = api.tabs.Entries.at(-1)![0]
    expect(given).toMatch(/^[0-9a-f-]{36}$/)
    expect(entry(given as string).amount).toBe(12345)
    await tally.refresh()
    expect(api.writes).toEqual(['writeRows Entries'])
  })
})

describe('a viewer', () => {
  it('opens without any write and cannot save', async () => {
    api.tabs.Entries.push(encodeEntry({ ...fuel, id: '' }, HEADINGS.Entries))
    api.who.canEdit = false
    tally = await openTally(api, id)
    expect(tally.loaded.book.entries).toHaveLength(fixture.entries.length + 1)
    await expect(tally.addEntry(fuel)).rejects.toThrow('You can view this sheet but not change it.')
    await expect(tally.updateReports(new Date())).rejects.toThrow('You can view this sheet but not change it.')
    await expect(tally.backup('2026-12-27')).rejects.toThrow('You can view this sheet but not change it.')
    expect(api.writes).toEqual([])
  })
})

describe('projects', () => {
  it('changes a project and refuses a number that is taken', async () => {
    const [a] = fixture.projects
    await tally.saveProject(a, { ...a, client: 'Renamed client' })
    expect(tally.loaded.book.projects[0].client).toBe('Renamed client')
    await expect(tally.saveProject(null, a)).rejects.toThrow('Project number A is already used.')
    await expect(tally.saveProject(null, { ...a, number: 'Firm' })).rejects.toThrow('A project cannot be called "Firm".')
    await expect(tally.saveProject(null, { ...a, number: ' ' })).rejects.toThrow('Number is missing.')
  })

  it('does not overwrite a figure corrected in the sheet while a form was open', async () => {
    const [a] = fixture.projects
    api.tabs.Projects[1][column('Projects', 'Spent before')] = 900
    await expect(tally.saveProject(a, { ...a, client: 'New name' })).rejects.toThrow('changed in the sheet')
    expect(api.tabs.Projects[1][column('Projects', 'Spent before')]).toBe(900)
    const plywood = category('Plywood')
    api.tabs.Categories.find((r) => r[0] === 'Plywood')![2] = true
    await expect(tally.saveCategory(plywood, { ...plywood, group: 'Labour' })).rejects.toThrow('changed in the sheet')
    await expect(tally.saveCategory(plywood, { ...plywood, name: 'Timber' })).rejects.toThrow('changed in the sheet')
    expect(api.writes).toEqual([])
  })

  it('adds one project when the reply is lost and the save is tried again', async () => {
    const d = { ...fixture.projects[0], number: 'D' }
    api.failNext(new Offline(), 'after')
    await expect(tally.saveProject(null, d)).rejects.toThrow(Offline)
    await tally.saveProject(null, d)
    expect(tally.loaded.book.projects.map((p) => p.number)).toEqual(['A', 'B', 'C', 'D'])
  })
})

describe('categories', () => {
  const rename = () => tally.saveCategory(
    { name: 'Carpenter', group: 'Labour', archived: false }, { name: 'Woodwork', group: 'Labour', archived: false })

  const expectRenamed = async () => {
    const { book, problems } = (await openTally(api, id)).loaded
    expect(problems).toEqual([])
    expect(computeLedger(book)).toEqual(computeLedger(fixture))
    expect(book.entries.find((e) => e.id === '5')!.category).toBe('Woodwork')
    expect(book.categories.filter((c) => ['Carpenter', 'Woodwork'].includes(c.name)).map((c) => c.name)).toEqual(['Woodwork'])
  }

  it('renames without changing any total', async () => {
    await rename()
    await expectRenamed()
  })

  it.each([0, 1, 2].flatMap((step) => [['before', step], ['after', step]] as const))(
    'survives a failure %s step %i and finishes on a retry', async (when, step) => {
      api.failNext(new Offline(), when, step)
      await expect(rename()).rejects.toThrow(Offline)
      const { book, problems } = (await openTally(api, id)).loaded
      expect(problems).toEqual([])
      expect(computeLedger(book)).toEqual(computeLedger(fixture))
      await rename()
      await expectRenamed()
    })

  it('refuses to merge two categories in use', async () => {
    await expect(tally.saveCategory(category('Carpenter'), { ...category('Carpenter'), name: 'Plywood' })).rejects.toThrow('already used')
    await tally.addEntry({ ...fixture.entries[4], id: 'p', category: 'Painter' })
    await expect(tally.saveCategory(category('Carpenter'), { ...category('Carpenter'), name: 'Painter' })).rejects.toThrow('already used')
  })

  it('refuses an unused category name too, unless it is finishing its own rename', async () => {
    const rename = () => tally.saveCategory(category('Carpenter'), { ...category('Carpenter'), name: 'Painter' })
    await expect(rename()).rejects.toThrow('already used')
    await expect(tally.saveCategory(null, category('Painter'))).rejects.toThrow('already used')
    expect(category('Carpenter')).toBeTruthy()
    expect(tally.loaded.book.entries.some((e) => e.category === 'Painter')).toBe(false)
  })

  it('forgets a failed rename once its new name is a category of its own', async () => {
    const rename = () => tally.saveCategory(category('Carpenter'), { ...category('Carpenter'), name: 'Joiner' })
    api.failNext(new Offline(), 'before')
    await expect(rename()).rejects.toThrow(Offline)
    await tally.saveCategory(null, { name: 'Joiner', group: 'Labour', archived: false })
    await expect(rename()).rejects.toThrow('already used')
  })

  it('forgets a failed rename even when the reply to adding that name is lost', async () => {
    const rename = () => tally.saveCategory(category('Carpenter'), { ...category('Carpenter'), name: 'Joiner' })
    api.failNext(new Offline(), 'before')
    await expect(rename()).rejects.toThrow(Offline)
    api.failNext(new Offline(), 'after')
    await expect(tally.saveCategory(null, { name: 'Joiner', group: 'Labour', archived: false })).rejects.toThrow(Offline)
    await tally.refresh()
    await expect(rename()).rejects.toThrow('already used')
  })

  it('accepts a new category again after a lost reply', async () => {
    const welding = { name: 'Welding', group: 'Labour' as const, archived: false }
    api.failNext(new Offline(), 'after')
    await expect(tally.saveCategory(null, welding)).rejects.toThrow(Offline)
    await tally.saveCategory(null, welding)
    expect(tally.loaded.book.categories.filter((c) => c.name === 'Welding')).toHaveLength(1)
  })

  it('keeps the names and groups the calculations depend on', async () => {
    api.writes = []
    await expect(tally.saveCategory(category('Design fee'), { ...category('Design fee'), name: 'Fee' })).rejects.toThrow('depend on this name')
    await expect(tally.saveCategory(category('Carpenter'), { ...category('Carpenter'), group: 'Personal' }))
      .rejects.toThrow('its group cannot be changed')
    expect(api.writes).toEqual([])
  })

  it('does not bring back a category that was renamed in the sheet', async () => {
    const before = category('Glass')
    api.tabs.Categories.find((r) => r[0] === 'Glass')![0] = 'Mirrors'
    await expect(tally.saveCategory(before, { ...before, name: 'Glass work' })).rejects.toThrow('changed in the sheet')
    expect(api.tabs.Categories.some((r) => r[0] === 'Glass work')).toBe(false)
  })

  it('adds and archives', async () => {
    await tally.saveCategory(null, { name: 'Welding', group: 'Labour', archived: false })
    await tally.saveCategory(category('Welding'), { ...category('Welding'), archived: true })
    expect(category('Welding')).toEqual({ name: 'Welding', group: 'Labour', archived: true })
  })
})

describe('real balances, reports and backup', () => {
  it('keeps one real balance per account', async () => {
    await tally.saveRealBalance({ account: 'Cash', amount: 500, date: '2026-12-26' })
    await tally.saveRealBalance({ account: 'Cash', amount: -700, date: '2026-12-27' })
    expect(tally.loaded.real).toEqual([{ account: 'Cash', amount: -700, date: '2026-12-27' }])
    expect(api.tabs['Real balances'][1]).toEqual(['Cash', -7, dateToSerial('2026-12-27')])
  })

  it('writes the report tabs from the ledger', async () => {
    await tally.updateReports(new Date(2026, 11, 27, 9, 5))
    const row = (tab: string, first: string) => api.tabs[tab].find((r) => r[0] === first)
    for (const tab of ['Report Accounts', 'Report Projects', 'Report Borrowing', 'Report Monthly'])
      expect(api.tabs[tab][0]).toEqual(['Updated', '2026-12-27 09:05'])
    expect(row('Report Accounts', 'Current')).toEqual(['Current', 810, '', ''])
    expect(row('Report Accounts', 'Firm')).toEqual(['Firm', 660])
    expect(row('Report Accounts', 'Difference (should be 0)')![1]).toBe(0)
    expect(row('Report Projects', 'A')).toEqual(
      ['A', 'Sample client A', 'Active', 1100, 1100, 0, 1150, 900, 250, 0, -50, -50, 0, 0, 0])
    expect(api.tabs['Report Borrowing'].slice(-2)).toEqual([['A', 'Firm', 150], ['C', 'B', 70]])
    expect(row('Report Monthly', '2026-12')).toEqual(['2026-12', 1800, 1150, 40, 0])
    expect(row('Report Monthly', 'Carpenter')).toEqual(['Carpenter', 'Labour', ...Array(11).fill(0), 900])
  })

  it('says in the reports when rows are left out', async () => {
    api.tabs.Entries[1][column('Entries', 'Amount')] = 'about 500'
    await tally.updateReports(new Date())
    expect(api.tabs['Report Accounts'][1]).toEqual(['1 rows are left out because something in them is wrong.'])
  })

  it('makes a dated backup', async () => {
    await tally.backup('2026-12-27')
    expect(api.backups).toEqual(['Tally backup 2026-12-27'])
    expect(tally.access.lastBackup).toBe('2026-12-27')
  })
})

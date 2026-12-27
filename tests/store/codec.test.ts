import { describe, expect, it } from 'vitest'
import { computeLedger } from '../../src/domain/ledger'
import {
  dateToSerial, decode, encodeCategory, encodeEntry, encodeProject, encodeRealBalance, HEADINGS,
  MissingHeading, serialToDate,
} from '../../src/store/codec'
import type { Cell } from '../../src/store/sheetsApi'
import { fixture } from '../fixture'

type Raw = Record<string, Cell[][]>
const reverse = (cells: Cell[]) => [...cells].reverse()

function raw(order: (cells: Cell[]) => Cell[] = (c) => [...c]): Raw {
  const [e, p, c, r] = [HEADINGS.Entries, HEADINGS.Projects, HEADINGS.Categories, HEADINGS['Real balances']]
    .map((h) => order(h))
  return {
    Entries: [e, ...fixture.entries.map((x) => encodeEntry(x, e))],
    Projects: [p, ...fixture.projects.map((x) => encodeProject(x, p))],
    Categories: [c, ...fixture.categories.map((x) => encodeCategory(x, c))],
    'Real balances': [r, encodeRealBalance({ account: 'Cash', amount: -1050, date: '2026-12-27' }, r)],
  }
}

/** Changes one cell. Row numbers are as in the sheet; row 2 is the Opening entry. */
function withCell(tab: string, row: number, heading: string, value: Cell): Raw {
  const all = raw()
  all[tab][row - 1][all[tab][0].indexOf(heading)] = value
  return all
}

describe('decode', () => {
  it('reads back what was written', () => {
    const loaded = decode(raw())
    expect(loaded.problems).toEqual([])
    expect(loaded.book).toEqual(fixture)
    expect(loaded.real).toEqual([{ account: 'Cash', amount: -1050, date: '2026-12-27' }])
    expect(loaded.rowOf['1']).toBe(2)
  })

  it('finds columns by heading, wherever they are', () => {
    expect(decode(raw(reverse)).book).toEqual(fixture)
  })

  it('stops when a heading is missing', () => {
    expect(() => decode(withCell('Entries', 1, 'Amount', 'Amt'))).toThrow(MissingHeading)
    expect(() => decode({ ...raw(), Projects: [] })).toThrow('The "Projects" tab has no "Number" column.')
  })

  it('stops when a heading is there twice', () => {
    const all = raw()
    all.Entries[0].push(' Note ')
    expect(() => decode(all)).toThrow('The "Entries" tab has two "Note" columns.')
  })

  it('accepts spaces around headings and ignores columns it does not know', () => {
    const all = raw()
    all.Entries[0][3] = ' Amount '
    all.Entries.forEach((r, i) => r.push(i === 0 ? 'My notes' : 'mine'))
    expect(decode(all).book).toEqual(fixture)
    expect(encodeEntry(fixture.entries[0], all.Entries[0])[3]).toBe(500)
  })

  it.each<[Cell, number]>([['1,20,000', 12000000], ['₹500', 50000], [0.1 + 0.2, 30], [1234567.89, 123456789]])(
    'reads the amount %s', (cell, paise) => {
      const { book, problems } = decode(withCell('Entries', 2, 'Amount', cell))
      expect(problems).toEqual([])
      expect(book.entries[0].amount).toBe(paise)
    })

  it.each<[string, Cell]>([
    ['Amount', 'about 500'], ['Amount', ''], ['Amount', 10.005], ['Amount', -5], ['Amount', 0],
    ['Date', '12/06/2026'], ['Date', ''], ['Date', 46000.5], ['Date', 5],
    ['Type', 'Spent'], ['Type', ''], ['Account', 'Bank'], ['Account', ''], ['Project', 'Z'], ['Deleted', 'maybe'],
  ])('leaves out a row whose %s is %s', (heading, cell) => {
    const { book, problems } = decode(withCell('Entries', 2, heading, cell))
    expect(problems).toHaveLength(1)
    expect(problems[0]).toMatchObject({ tab: 'Entries', row: 2 })
    expect(problems[0].messages).toHaveLength(1)
    expect(computeLedger(book).accounts.Current).toBe((810 - 500) * 100)
  })

  it('reads dates written as day numbers or as YYYY-MM-DD', () => {
    expect(decode(withCell('Entries', 2, 'Date', '2026-12-05')).book.entries[0].date).toBe('2026-12-05')
    expect(decode(withCell('Entries', 2, 'Date', dateToSerial('2026-12-06'))).book.entries[0].date).toBe('2026-12-06')
  })

  it('trims spaces and accepts numbers as names', () => {
    const all = withCell('Projects', 4, 'Number', 7) // was C
    all.Entries[16][HEADINGS.Entries.indexOf('Project')] = ' 7 '
    const { book, problems } = decode(all)
    expect(problems).toEqual([])
    expect(book.entries[15].project).toBe('7')
  })

  it('leaves out later rows that repeat an ID', () => {
    const { book, problems, rowOf } = decode(withCell('Entries', 3, 'ID', '1'))
    expect(problems).toMatchObject([{ row: 3, messages: ['ID "1" is already used by an earlier row.'] }])
    expect(book.entries.filter((e) => e.id === '1')).toHaveLength(1)
    expect(rowOf['1']).toBe(2)
  })

  it('counts a row without an ID and reports it', () => {
    const { book, missingIds, rowOf } = decode(withCell('Entries', 2, 'ID', ''))
    expect(missingIds).toEqual([2])
    expect(book.entries).toHaveLength(fixture.entries.length)
    expect(rowOf[book.entries[0].id]).toBe(2)
  })

  it('skips blank rows, short rows and rows with only unticked boxes', () => {
    const all = raw()
    const unticked = HEADINGS.Entries.map((h) => (h === 'Deleted' ? false : ''))
    all.Entries.splice(1, 0, [], ['', ' ', null], unticked)
    const { book, problems, rowOf } = decode(all)
    expect(problems).toEqual([])
    expect(book).toEqual(fixture)
    expect(rowOf['1']).toBe(5)
  })

  it('reports bad projects and categories, and the entries that need them', () => {
    const noC = decode(withCell('Projects', 4, 'Status', 'Paused'))
    expect(noC.problems.map((p) => [p.tab, p.row])).toEqual([['Projects', 4], ['Entries', 17]])
    expect(decode(withCell('Projects', 4, 'Number', 'Firm')).problems[0].tab).toBe('Projects')
    expect(decode(withCell('Projects', 4, 'Number', 'A')).problems[0].tab).toBe('Projects')
    expect(decode(withCell('Projects', 4, 'Design quote', -5)).problems[0].tab).toBe('Projects')
    expect(decode(withCell('Categories', 3, 'Name', 'Design fee')).problems[0].tab).toBe('Categories')
    expect(decode(withCell('Categories', 2, 'Group', 'Odd')).problems[0].tab).toBe('Categories')
    expect(decode(withCell('Real balances', 2, 'Account', 'Bank')).problems[0].tab).toBe('Real balances')
    const twice = raw()
    twice['Real balances'].push([...twice['Real balances'][1]])
    expect(decode(twice).problems).toMatchObject([{ tab: 'Real balances', row: 3 }])
  })
})

describe('encode', () => {
  it('leaves unknown columns alone and clears blank fields', () => {
    const row = encodeEntry(fixture.entries[0], ['My notes', 'Project', 'Amount', null, 'constructor'])
    expect(row).toEqual([null, '', 500, null, null])
  })
})

describe('day numbers', () => {
  it('match Google Sheets', () => {
    expect(dateToSerial('1900-01-01')).toBe(2)
    expect(dateToSerial('2026-12-27')).toBe(46383)
    expect(serialToDate(dateToSerial('2026-12-27'))).toBe('2026-12-27')
  })
})

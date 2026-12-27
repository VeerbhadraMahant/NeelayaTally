// @vitest-environment happy-dom
import { screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { today } from '../../src/domain/dates'
import { computeLedger } from '../../src/domain/ledger'
import { decode, HEADINGS } from '../../src/store/codec'
import { Offline } from '../../src/store/sheetsApi'
import { fixture } from '../fixture'
import { fakeGoogle, openApp } from './openApp'

type App = Awaited<ReturnType<typeof openApp>>
const field = (label: string) => screen.getByLabelText<HTMLInputElement>(label)
const save = () => screen.getByRole('button', { name: /^Sav/ })
const entries = (app: App) => decode(app.api.tabs).book.entries
const added = (app: App) => entries(app).slice(fixture.entries.length)

async function fill(app: App, values: Record<string, string>) {
  for (const [label, value] of Object.entries(values)) {
    if (field(label).tagName === 'SELECT') await app.user.selectOptions(field(label), value)
    else {
      await app.user.clear(field(label))
      await app.user.type(field(label), value)
    }
  }
}
const petrol = { Amount: '1,250.50', Account: 'Current', Category: 'Fuel' }

afterEach(() => vi.useRealTimers())

describe('Add entry', () => {
  it('asks only for what the type needs', async () => {
    const app = await openApp('/add')
    expect(screen.queryByLabelText('To account')).toBeNull()
    await fill(app, { Type: 'Transfer' })
    expect(field('To account')).toBeTruthy()
    for (const gone of ['Category', 'Project', 'Used someone else’s money']) expect(screen.queryByLabelText(gone)).toBeNull()
    await fill(app, { Type: 'Repay' })
    expect(field('Who is paying back')).toBeTruthy()
    expect(field('Who gets it back')).toBeTruthy()
  })

  it('saves, confirms, and starts a fresh form with the same account', async () => {
    const app = await openApp('/add')
    await fill(app, { ...petrol, 'Paid to (optional)': 'Sample pump' })
    await app.user.click(save())
    expect((await screen.findByText(/^Saved:/)).textContent).toBe('Saved: Expense, ₹1,250.50')
    expect(added(app)).toMatchObject([{ amount: 125050, account: 'Current', category: 'Fuel', project: null,
      whoseMoney: null, paidTo: 'Sample pump', date: today(), changedBy: 'Test user' }])
    expect([field('Amount').value, field('Account').value]).toEqual(['', 'Current'])
  })

  it('records borrowing through the switch', async () => {
    const app = await openApp('/add')
    await fill(app, { Amount: '20', Account: 'Current', Project: 'A', Category: 'Carpenter' })
    await app.user.click(screen.getByLabelText('Used someone else’s money'))
    await app.user.click(save())
    expect(await screen.findByText('Choose whose money this is.')).toBeTruthy()
    await fill(app, { 'Whose money': 'B' })
    await app.user.click(save())
    await screen.findByText(/^Saved:/)
    expect(added(app)).toMatchObject([{ project: 'A', whoseMoney: 'B' }])
  })

  it('drops what a new type does not use', async () => {
    const app = await openApp('/add')
    await fill(app, { ...petrol, Type: 'Transfer', 'To account': 'Cash' })
    await app.user.click(save())
    await screen.findByText(/^Saved:/)
    expect(added(app)).toMatchObject([{ type: 'Transfer', category: null, toAccount: 'Cash' }])
  })

  it('says what to fix and does not save', async () => {
    const app = await openApp('/add')
    await app.user.click(save())
    expect(await screen.findByText('Enter an amount above zero.')).toBeTruthy()
    expect(screen.getByText('Choose an account.')).toBeTruthy()
    expect(screen.getByText('Choose a category.')).toBeTruthy()
    expect(document.activeElement).toBe(field('Amount'))
    await fill(app, { Amount: '1,50' })
    expect(screen.getByText('Type a plain amount, such as 1,250.50.')).toBeTruthy()
    expect(app.api.writes).toEqual([])
  })

  it('leaves one row after two quick taps', async () => {
    const app = await openApp('/add')
    await fill(app, petrol)
    const button = save()
    button.click()
    button.click()
    await screen.findByText(/^Saved:/)
    expect(added(app)).toHaveLength(1)
  })

  it('keeps the form when saving fails, and leaves one row after a retry', async () => {
    const app = await openApp('/add')
    await fill(app, petrol)
    app.api.failNext(new Offline(), 'after')
    await app.user.click(save())
    expect((await screen.findByRole('alert')).textContent).toContain('save again once you are online')
    expect(field('Amount').value).toBe('1,250.50')
    await app.user.click(save())
    await screen.findByText(/^Saved:/)
    expect(added(app)).toHaveLength(1)
  })

  it('keeps the form and its ID through a reload', async () => {
    const app = await openApp('/add')
    await fill(app, petrol)
    app.api.failNext(new Offline(), 'after')
    await app.user.click(save())
    await screen.findByRole('alert')
    document.body.innerHTML = '' // the page is gone; only the browser's storage is left
    const again = await openApp('/add', app.google)
    expect(field('Amount').value).toBe('1,250.50')
    await again.user.click(save())
    await screen.findByText(/^Saved:/)
    expect(added(app)).toHaveLength(1)
  })

  it('explains when an earlier try had saved something else', async () => {
    const app = await openApp('/add')
    await fill(app, petrol)
    app.api.failNext(new Offline(), 'after')
    await app.user.click(save())
    await screen.findByRole('alert')
    await fill(app, { Amount: '99' })
    await app.user.click(save())
    await app.user.click(await screen.findByRole('link', { name: 'Open the saved entry' }))
    expect(field('Amount').value).toBe('1250.50')
    expect(added(app)).toHaveLength(1)
  })

  it('warns about a likely duplicate but can save it', async () => {
    const app = await openApp('/add')
    await fill(app, petrol)
    await app.user.click(save())
    await screen.findByText(/^Saved:/)
    await fill(app, petrol)
    await app.user.click(save())
    expect((await screen.findByRole('alert')).textContent).toContain('looks like an entry you already have')
    expect(added(app)).toHaveLength(1)
    await app.user.click(screen.getByRole('button', { name: 'Save anyway' }))
    await waitFor(() => expect(added(app)).toHaveLength(2))
  })

  it('starts from a link', async () => {
    await openApp('/add?type=Repay&amount=15000&project=A&whoseMoney=Firm')
    expect(['Type', 'Amount', 'Who is paying back', 'Who gets it back'].map((l) => field(l).value)).toEqual(['Repay', '150', 'A', 'Firm'])
  })
})

describe('Entries', () => {
  const rows = () => screen.queryAllByRole('row').slice(1).map((r) => r.textContent!)

  it('lists newest first and finds a vendor', async () => {
    const google = await fakeGoogle({ entries: fixture.entries.map((e) => (e.id === '5' ? { ...e, paidTo: 'Sample Woodworks' } : e)) })
    const app = await openApp('/entries', google)
    expect(rows()).toHaveLength(16)
    expect(rows()[0]).toContain('16 Dec 2026')
    await app.user.type(field('Search'), 'woodw')
    expect(rows()).toHaveLength(1)
    expect(rows()[0]).toContain('Carpenter, Sample Woodworks')
  })

  it('filters', async () => {
    const app = await openApp('/entries?month=2026-12&account=Savings')
    expect(rows()).toHaveLength(2)
    await app.user.selectOptions(field('Type'), 'Transfer')
    expect(rows()).toHaveLength(1)
    await app.user.selectOptions(field('Project'), 'B')
    expect(screen.getByText('No entries match.')).toBeTruthy()
  })

  it('shows a hundred at a time', async () => {
    const google = await fakeGoogle({ entries: Array.from({ length: 150 }, (_, i) => ({ ...fixture.entries[0], id: `e${i}` })) })
    const app = await openApp('/entries', google)
    expect(rows()).toHaveLength(100)
    await app.user.click(screen.getByRole('button', { name: 'Show more (50 left)' }))
    expect(rows()).toHaveLength(150)
  })

  it('changes, deletes and restores', async () => {
    const app = await openApp('/entries')
    const open = async (name: string) => app.user.click(screen.getByRole('link', { name }))
    await open('Fuel')
    await fill(app, { Amount: '45' })
    await app.user.click(save())
    await screen.findByRole('heading', { name: 'Entries' })
    expect(entries(app)[7].amount).toBe(4500)

    await open('Carpenter')
    await app.user.click(screen.getByRole('button', { name: 'Delete entry' }))
    await screen.findByRole('heading', { name: 'Entries' })
    expect(computeLedger(decode(app.api.tabs).book).projects.A.labour).toBe(0)

    await app.user.selectOptions(field('Show'), 'deleted')
    await open('Carpenter')
    await app.user.click(screen.getByRole('button', { name: 'Restore entry' }))
    await screen.findByRole('heading', { name: 'Entries' })
    expect(computeLedger(decode(app.api.tabs).book).projects.A.labour).toBe(90000)
  })

  it('shows the newer version instead of overwriting it', async () => {
    const app = await openApp('/entries')
    await app.user.click(screen.getByRole('link', { name: 'Fuel' }))
    app.api.tabs.Entries[8][HEADINGS.Entries.indexOf('Amount')] = 41
    await fill(app, { Amount: '45' })
    await app.user.click(save())
    expect((await screen.findByRole('alert')).textContent).toContain('Your change was not saved')
    expect(field('Amount').value).toBe('41')
    await fill(app, { Amount: '45' })
    await app.user.click(save())
    await screen.findByRole('heading', { name: 'Entries' })
    expect(entries(app)[7].amount).toBe(4500)
  })

  it('says so when the row is gone', async () => {
    const app = await openApp('/entries')
    await app.user.click(within(screen.getByRole('table')).getByRole('link', { name: 'Fuel' }))
    app.api.tabs.Entries.splice(8, 1)
    await app.user.click(save())
    expect(await screen.findByText(/Someone removed this entry/)).toBeTruthy()
  })
})

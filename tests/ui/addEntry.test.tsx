// @vitest-environment happy-dom
import { screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { today } from '../../src/domain/dates'
import { Offline } from '../../src/store/sheetsApi'
import { added, field, fill, petrol, save } from './form'
import { openApp } from './openApp'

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

  it('keeps what was typed when an earlier try had saved something else', async () => {
    const app = await openApp('/add')
    await fill(app, petrol)
    app.api.failNext(new Offline(), 'after')
    await app.user.click(save())
    await screen.findByRole('alert')
    await fill(app, { Amount: '99' })
    await app.user.click(save())
    const link = await screen.findByRole('link', { name: 'Open the saved entry' })
    expect(field('Amount').value).toBe('99')
    expect(added(app).map((e) => e.amount)).toEqual([125050])
    await app.user.click(screen.getByRole('button', { name: 'Save as a new entry' }))
    await screen.findByText(/^Saved:/)
    expect(added(app).map((e) => e.amount)).toEqual([125050, 9900])
    expect(link.isConnected).toBe(false)
  })

  it('brings the result of a save into view', async () => {
    const seen: string[] = []
    vi.spyOn(Element.prototype, 'scrollIntoView').mockImplementation(function (this: Element) { seen.push(this.textContent!) })
    const app = await openApp('/add')
    await fill(app, petrol)
    app.api.failNext(new Offline(), 'before')
    await app.user.click(save())
    await screen.findByRole('alert')
    await app.user.click(save())
    await screen.findByText(/^Saved:/)
    expect(seen).toEqual([expect.stringContaining('No connection'), expect.stringContaining('Saved:')])
    vi.restoreAllMocks()
  })

  it('goes to the duplicate warning when Enter is pressed in a field', async () => {
    const app = await openApp('/add')
    await fill(app, petrol)
    await app.user.click(save())
    await screen.findByText(/^Saved/)
    await fill(app, petrol)
    await app.user.type(field('Amount'), '{Enter}')
    const warning = await screen.findByRole('alert')
    expect(document.activeElement).toBe(warning)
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

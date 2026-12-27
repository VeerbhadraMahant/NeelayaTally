// @vitest-environment happy-dom
import { screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { computeLedger } from '../../src/domain/ledger'
import { decode } from '../../src/store/codec'
import { fixture } from '../fixture'
import { fakeGoogle, openApp } from './openApp'

const closedA = () => fakeGoogle({ projects: fixture.projects.map((p) => (p.number === 'A' ? { ...p, status: 'Closed' as const } : p)) })
/** The cells of the row that starts with this text. */
const row = (name: string | RegExp) => {
  const found = screen.getAllByRole('row').find((r) => {
    const first = r.querySelector('th,td')!.textContent!
    return typeof name === 'string' ? first === name : name.test(first)
  })
  if (!found) throw new Error(`No row ${name}`)
  return [...found.querySelectorAll('th,td')].map((c) => c.textContent)
}

describe('Accounts', () => {
  it('shows balances, whose money it is and the check', async () => {
    await openApp('/accounts')
    expect(within(screen.getByRole('region', { name: 'Current' })).getByText('₹810')).toBeTruthy()
    expect(row('Difference from the accounts (must be 0)')[1]).toBe('₹0')
    expect(row('The firm')[1]).toBe('₹660')
    expect(row(/^16 Dec|^15 Dec/)).toEqual(['15 Dec 2026', 'Client refund', '', '₹100', '₹810'])
  })

  it('shows the gap to a real balance', async () => {
    const { user, api } = await openApp('/accounts')
    const box = within(screen.getByRole('region', { name: 'Current' }))
    await user.click(box.getByText('Enter the real balance'))
    await user.type(box.getByLabelText('Real Current balance now'), '1,50')
    await user.click(box.getByRole('button', { name: 'Save real balance' }))
    expect(box.getByText('Type a plain amount, such as 1,250.50.')).toBeTruthy()
    await waitFor(() => expect(document.activeElement).toBe(box.getByLabelText('Real Current balance now')))
    await user.clear(box.getByLabelText('Real Current balance now'))
    await user.type(box.getByLabelText('Real Current balance now'), '800')
    await user.click(box.getByRole('button', { name: 'Save real balance' }))
    await box.findByText(/^Gap of ₹10\./)
    expect(decode(api.tabs).real).toMatchObject([{ account: 'Current', amount: 80000 }])
  })

  it('switches the statement', async () => {
    const { user } = await openApp('/accounts')
    await user.selectOptions(screen.getByLabelText('Account'), 'Savings')
    expect(row('13 Dec 2026')).toEqual(['13 Dec 2026', 'Fee or margin taken', '₹200', '', '₹300'])
  })
})

describe('Projects', () => {
  it('lists totals and marks an unfinished profit', async () => {
    await openApp('/projects')
    expect(row('A Sample client A').slice(1)).toEqual(['Active', '₹1,100', '₹1,100', '₹0', '₹1,150', '-₹50 so far', '₹0', ''])
  })

  it('shows loss and margin of closed projects in the list', async () => {
    const google = await fakeGoogle({ projects: fixture.projects.map((p) => ({ ...p, status: 'Closed' as const })) })
    await openApp('/projects', google)
    expect(row('A Sample client A').at(-1)).toBe('Loss ₹50')
    expect(row('B Sample client B').at(-1)).toBe('Margin to take ₹450')
  })

  it('shows the loss of a closed project', async () => {
    await openApp('/projects/A', await closedA())
    expect(row('Loss')[1]).toBe('₹50')
    expect(row('Expected profit')[1]).toBe('-₹50')
  })

  it('shows quotes, instalments, both ledgers and debts', async () => {
    await openApp('/projects/A')
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('A Sample client A')
    expect([row('Total quoted')[1], row('Total received')[1], row('Total spent')[1]]).toEqual(['₹1,100', '₹1,100', '₹1,150'])
    expect(row('5 Dec 2026').slice(1)).toEqual(['Carpenter', '', '₹900', '₹900'])
    expect(row('7 Dec 2026').slice(1)).toEqual(['Plywood, Vendor refund', '₹50', '', '₹250'])
    expect(row('Owes The firm')[1]).toBe('₹150')
    expect(screen.queryByText('Loss')).toBeNull()
  })
})

describe('Borrowing', () => {
  it('records a repayment that clears the debt', async () => {
    const { user, api } = await openApp('/borrowing')
    const debt = screen.getByRole('row', { name: /^A Sample client A The firm ₹150/ })
    await user.click(within(debt).getByRole('link', { name: 'Record repayment' }))
    expect(screen.getByLabelText<HTMLInputElement>('Amount').value).toBe('150')
    await user.click(screen.getByRole('button', { name: 'Save entry' }))
    await screen.findByText(/^Saved: Repay/)
    expect(computeLedger(decode(api.tabs).book).debts).toEqual([{ owes: 'C', to: 'B', amount: 7000 }])
  })

  it('warns when a side has used more than it has', async () => {
    const google = await fakeGoogle({ entries: fixture.entries.filter((e) => e.id !== '10') })
    await openApp('/borrowing', google)
    expect(screen.getByText(/^A Sample client A has used ₹/)).toBeTruthy()
  })
})

describe('Monthly', () => {
  it('totals the month and gives twelve months in a table', async () => {
    const { user } = await openApp('/monthly?month=2026-12')
    expect([row('Projects')[1], row('Company')[1], row('Money out')[1], row('Money in')[1]])
      .toEqual(['₹1,150', '₹40', '₹1,190', '₹1,800'])
    expect(row('Carpenter')).toEqual(['Carpenter', 'Labour', '₹900'])
    const year = within(screen.getByRole('region', { name: 'Twelve months in numbers' })).getAllByRole('row')
    expect(year).toHaveLength(13)
    expect(year[1].textContent).toBe('Dec 2026₹1,800₹1,190₹1,150₹40₹0')
    const chart = screen.getByRole('img')
    expect(chart.querySelectorAll('path')).toHaveLength(2)
    await user.click(chart.querySelectorAll('g[class], g rect')[0])
    expect(chart.closest('figure')!.querySelector('strong')!.textContent).toBe('Jan 2026')
  })

  it('draws a year with nothing in it, and one with more refunds than payments', async () => {
    await openApp('/monthly', await fakeGoogle({ entries: [] }))
    expect(screen.getByText('Nothing spent this month.')).toBeTruthy()
    document.body.innerHTML = ''
    localStorage.clear()
    await openApp('/monthly?month=2026-12', await fakeGoogle({ entries: [fixture.entries[14]] }))
    expect(row('Money in')[1]).toBe('-₹100')
    expect(document.querySelector('svg')!.outerHTML).not.toContain('NaN')
  })
})

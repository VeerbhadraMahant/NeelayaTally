// @vitest-environment happy-dom
import { render, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { HEADINGS } from '../../src/store/codec'
import { NeedsReconnect, Offline, SheetGone } from '../../src/store/sheetsApi'
import { Screen } from '../../src/ui/App'
import { fakeGoogle, openApp, show } from './openApp'

const button = (name: string | RegExp) => screen.findByRole('button', { name })

describe('getting started', () => {
  it('connects, creates a sheet and lands on a working screen', async () => {
    const google = await fakeGoogle()
    google.api.sheets = {}
    google.disconnect()
    localStorage.clear()
    const user = show(google, '/add')
    await user.click(await button('Connect to Google'))
    await user.click(await button('Create a new sheet'))
    await screen.findByRole('heading', { name: 'Add entry' })
    expect(Object.keys(google.api.tabs)).toEqual(['Entries', 'Projects', 'Categories', 'Real balances'])
    expect(localStorage.getItem('tally.sheet')).toBe('sheet-1')
  })

  it('opens a shared sheet, and stays put when nothing is picked', async () => {
    const google = await fakeGoogle()
    localStorage.clear()
    const user = show(google, '/entries')
    await user.click(await button('Choose a shared sheet'))
    google.picked = 'sheet-1'
    await user.click(await button('Choose a shared sheet'))
    await screen.findByRole('heading', { name: 'Entries' })
  })

  it('shows no figures when it starts offline, and opens on a retry', async () => {
    const google = await fakeGoogle()
    google.api.down = new Offline()
    const user = show(google, '/entries')
    expect((await screen.findByRole('alert')).textContent).toContain('You are offline')
    expect(document.body.textContent).not.toContain('₹')
    google.api.down = null
    await user.click(await button('Try again'))
    await screen.findByRole('heading', { name: 'Entries' })
  })

  it('offers Connect again when access runs out before a sheet is chosen', async () => {
    const google = await fakeGoogle()
    localStorage.clear()
    const user = show(google, '/')
    google.api.down = new NeedsReconnect('Connect to Google again.')
    await user.click(await button('Create a new sheet'))
    google.api.down = null
    await user.click(await button('Connect to Google'))
    await button('Create a new sheet')
  })

  it('names a missing heading', async () => {
    const google = await fakeGoogle()
    google.api.tabs.Entries[0][3] = 'Amt'
    show(google, '/entries')
    expect((await screen.findByRole('alert')).textContent).toBe('The "Entries" tab has no "Amount" column.')
  })
})

describe('while it is open', () => {
  it('asks to reconnect and keeps what was typed', async () => {
    const { user, api, google } = await openApp('/add')
    await user.type(screen.getByLabelText('Amount'), '75')
    api.down = new NeedsReconnect()
    await user.click(await button('Refresh'))
    api.down = null
    await user.click(await button('Reconnect'))
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull())
    expect(google.connects).toBe(1)
    expect(screen.getByLabelText<HTMLInputElement>('Amount').value).toBe('75')
  })

  it('opens every screen from the menu', async () => {
    const { user } = await openApp('/entries')
    for (const name of ['Accounts', 'Projects', 'Borrowing', 'Monthly', 'Settings', 'Add']) {
      await user.click(within(screen.getByRole('navigation')).getByRole('link', { name }))
      await screen.findByRole('heading', { level: 1, name: name === 'Add' ? 'Add entry' : name })
    }
  })

  it('says so when a screen breaks', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const Broken = () => { throw new Error('broken') }
    render(<Screen><Broken /></Screen>)
    expect(screen.getByRole('alert').textContent).toContain('Your sheet is not affected')
    vi.restoreAllMocks()
  })

  it('does not take the cursor away when a background refresh fails', async () => {
    const { user, api } = await openApp('/add')
    await user.type(screen.getByLabelText('Amount'), '7')
    api.down = new Offline()
    const later = Date.now() + 120_000
    vi.spyOn(Date, 'now').mockReturnValue(later)
    document.dispatchEvent(new Event('visibilitychange'))
    await screen.findByRole('alert')
    expect(document.activeElement).toBe(screen.getByLabelText('Amount'))
    vi.restoreAllMocks()
  })

  it('explains a sheet that is gone and offers another', async () => {
    const { user, api, google } = await openApp('/entries')
    api.down = new SheetGone('This sheet is not there, or is not shared with you.')
    await user.click(await button('Refresh'))
    expect((await screen.findByRole('alert')).textContent).toContain('not shared with you')
    api.down = null
    google.picked = 'sheet-1'
    await user.click(await button('Choose another sheet'))
    await screen.findByRole('navigation')
  })

  it('counts the rows left out and says why', async () => {
    const google = await fakeGoogle()
    google.api.tabs.Entries[1][HEADINGS.Entries.indexOf('Amount')] = 'about 500'
    const { user } = await openApp('/entries', google)
    await user.click(screen.getByRole('link', { name: 'See why' }))
    const row = screen.getByRole('row', { name: /about 500/ })
    expect(within(row).getAllByRole('cell').map((c) => c.textContent))
      .toEqual(['Entries', '2', 'Amount "about 500" is not a clear amount in rupees.'])
  })

  it('lets a viewer look but not change', async () => {
    const google = await fakeGoogle()
    google.api.who.canEdit = false
    await openApp('/add', google)
    await screen.findByRole('heading', { name: 'Entries' })
    expect(screen.queryByRole('link', { name: 'Add' })).toBeNull()
    expect(within(screen.getByRole('table')).queryAllByRole('link')).toEqual([])
  })
})

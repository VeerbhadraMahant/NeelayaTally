// @vitest-environment happy-dom
import { screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { addMonths, today } from '../../src/domain/dates'
import { decode } from '../../src/store/codec'
import { Offline } from '../../src/store/sheetsApi'
import { fakeGoogle, openApp } from './openApp'

const field = (label: string) => screen.getByLabelText<HTMLInputElement>(label)
const press = (name: string) => screen.getByRole('button', { name })

describe('projects', () => {
  it('adds one, after checking its number and amounts', async () => {
    const { user, api } = await openApp('/settings')
    await user.click(press('Add project'))
    await user.click(press('Save project'))
    expect(screen.getByText('Enter a project number.')).toBeTruthy()
    await waitFor(() => expect(document.activeElement).toBe(field('Number')))
    await user.type(field('Number'), 'A')
    await user.click(press('Save project'))
    await screen.findByText('Project number A is already used.')
    await user.clear(field('Number'))
    await user.type(field('Number'), 'Firm')
    expect(screen.getByText('A project cannot be called "Firm".')).toBeTruthy()
    await user.clear(field('Number'))
    await user.type(field('Number'), 'D')
    await user.type(field('Client name'), 'Sample client D')
    await user.type(field('Design quote'), 'lots')
    await user.click(press('Save project'))
    expect(screen.getByText('Type a plain amount, such as 1,250.50.')).toBeTruthy()
    expect(api.writes).toEqual([])
    await user.clear(field('Design quote'))
    await user.type(field('Design quote'), '1,20,000')
    await user.click(press('Save project'))
    await screen.findByText('Project D saved.')
    expect(decode(api.tabs).book.projects[3]).toEqual({ number: 'D', client: 'Sample client D', status: 'Active',
      designQuote: 12000000, executionQuote: 0, projectQuote: 0, receivedBefore: 0, spentBefore: 0 })
  })

  it('closes one and keeps its number', async () => {
    const { user, api } = await openApp('/settings')
    await user.click(press('Edit project A'))
    expect(field('Number').readOnly).toBe(true)
    expect(field('Project quote').value).toBe('1000')
    await user.selectOptions(field('Status'), 'Closed')
    await user.click(press('Save project'))
    await screen.findByText('Project A saved.')
    expect(decode(api.tabs).book.projects[0]).toMatchObject({ number: 'A', status: 'Closed', projectQuote: 100000 })
  })

  it('keeps the form when the project was changed in the sheet', async () => {
    const { user, api } = await openApp('/settings')
    await user.click(press('Edit project A'))
    api.tabs.Projects[1][1] = 'Changed by hand'
    await user.type(field('Client name'), ' and family')
    await user.click(press('Save project'))
    expect((await screen.findByRole('alert')).textContent).toContain('changed in the sheet')
    expect(field('Client name').value).toBe('Sample client A and family')
    expect(api.writes).toEqual([])
    await user.click(press('Cancel'))
    await user.click(press('Edit project A'))
    expect(field('Client name').value).toBe('Changed by hand')
    await user.type(field('Client name'), ' twice')
    await user.click(press('Save project'))
    await screen.findByText('Project A saved.')
  })
})

describe('categories', () => {
  const names = (api: Awaited<ReturnType<typeof openApp>>['api']) => decode(api.tabs).book.categories

  it('fixes the three names the calculations use', async () => {
    await openApp('/settings')
    for (const name of ['Design fee', 'Execution fee', 'Project payment'])
      expect(within(screen.getByRole('row', { name: new RegExp(`^${name}`) })).queryAllByRole('button')).toEqual([])
  })

  it('adds, renames and archives', async () => {
    const { user, api } = await openApp('/settings')
    await user.click(press('Add category'))
    await user.type(field('Name'), 'Fuel')
    await user.click(press('Save category'))
    await screen.findByText('Category Fuel is already used.')
    await user.type(field('Name'), ' for site')
    await user.selectOptions(field('Group'), 'Company')
    await user.click(press('Save category'))
    await screen.findByText('Category Fuel for site saved.')
    expect(names(api).at(-1)).toEqual({ name: 'Fuel for site', group: 'Company', archived: false })

    await user.click(press('Edit category Carpenter'))
    expect(field('Group').disabled).toBe(true)
    await user.clear(field('Name'))
    await user.type(field('Name'), 'Carpentry')
    await user.click(press('Save category'))
    await screen.findByText('Category Carpentry saved.')
    expect(decode(api.tabs).book.entries[4].category).toBe('Carpentry')

    await user.click(press('Archive: Fuel'))
    await screen.findByText('Fuel archived.')
    expect(names(api).find((c) => c.name === 'Fuel')!.archived).toBe(true)
    await user.click(press('Use again: Fuel'))
    await screen.findByText('Fuel can be chosen again.')
  })

  it.each([1, 2])('finishes a rename that failed after %i of its 3 steps', async (steps) => {
    const { user, api } = await openApp('/settings')
    await user.click(press('Edit category Carpenter'))
    await user.clear(field('Name'))
    await user.type(field('Name'), 'Carpentry')
    api.failNext(new Offline(), 'before', steps)
    await user.click(press('Save category'))
    await screen.findByRole('alert')
    expect(api.writes).toHaveLength(steps)
    await user.click(press('Save category'))
    await screen.findByText('Category Carpentry saved.')
    expect(names(api).filter((c) => c.name.startsWith('Carpent')).map((c) => c.name)).toEqual(['Carpentry'])
    expect(decode(api.tabs).book.entries[4].category).toBe('Carpentry')
  })

  it('moves an unused one to another group', async () => {
    const { user, api } = await openApp('/settings')
    await user.click(press('Edit category Glass'))
    await user.selectOptions(field('Group'), 'Labour')
    await user.click(press('Save category'))
    await screen.findByText('Category Glass saved.')
    expect(names(api).find((c) => c.name === 'Glass')!.group).toBe('Labour')
  })
})

describe('the sheet', () => {
  it('updates the reports and links to the sheet', async () => {
    const { user, api } = await openApp('/settings')
    expect(screen.getByRole('link', { name: 'Open in Google Sheets' }).getAttribute('href')).toContain('/d/sheet-1/')
    await user.click(press('Update reports in sheet'))
    await screen.findByText('Reports updated in the sheet.')
    expect(Object.keys(api.tabs)).toEqual(expect.arrayContaining(['Report Accounts', 'Report Projects', 'Report Borrowing', 'Report Monthly']))
  })

  it('reminds about a backup until one is made', async () => {
    const { user, api } = await openApp('/settings')
    expect(screen.getByText(/There is no backup copy yet/)).toBeTruthy()
    await user.click(press('Make a backup copy'))
    await screen.findByText('Backup copy made in your Google Drive.')
    expect(api.backups).toHaveLength(1)
    expect(screen.queryByText(/There is no backup copy yet/)).toBeNull()
  })

  it.each([
    ['an old backup', { lastBackup: `${addMonths(today().slice(0, 7), -2)}-01` }, true],
    ['a backup today', { lastBackup: today() }, false],
    ['a viewer', { canEdit: false }, false],
  ])('on Accounts, %s', async (_name, who, reminds) => {
    const google = await fakeGoogle()
    Object.assign(google.api.who, who)
    await openApp('/accounts', google)
    expect(screen.queryByRole('link', { name: 'Make one in Settings' }) !== null).toBe(reminds)
  })

  it('does not ask for a backup of an empty sheet', async () => {
    await openApp('/settings', await fakeGoogle({ entries: [] }))
    expect(screen.queryByText(/There is no backup copy yet/)).toBeNull()
  })

  it('leaves the sheet, and disconnects without forgetting it', async () => {
    const first = await openApp('/settings')
    await first.user.click(press('Disconnect'))
    await first.user.click(await screen.findByRole('button', { name: 'Connect to Google' }))
    await screen.findByRole('navigation')
    await first.user.click(press('Use another sheet'))
    await screen.findByRole('button', { name: 'Choose a shared sheet' })
    expect(localStorage.getItem('tally.sheet')).toBeNull()
  })

  it('gives a viewer nothing to change', async () => {
    const google = await fakeGoogle()
    google.api.who.canEdit = false
    await openApp('/settings', google)
    expect(screen.queryAllByRole('button').map((b) => b.textContent)).toEqual(['Refresh', 'Use another sheet', 'Disconnect'])
  })
})

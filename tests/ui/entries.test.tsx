// @vitest-environment happy-dom
import { screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { computeLedger } from '../../src/domain/ledger'
import { decode, HEADINGS } from '../../src/store/codec'
import { fixture } from '../fixture'
import { entries, field, fill, save } from './form'
import { fakeGoogle, openApp } from './openApp'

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

  it('does not pull the person back from another screen', async () => {
    const app = await openApp('/entries')
    await app.user.click(screen.getByRole('link', { name: 'Fuel' }))
    await fill(app, { Amount: '45' })
    let reply = () => {}
    const write = app.api.writeRows.bind(app.api)
    app.api.writeRows = async (...args) => {
      await new Promise<void>((resolve) => { reply = resolve })
      return write(...args)
    }
    await app.user.click(save())
    await app.user.click(screen.getByRole('link', { name: 'Projects' }))
    await screen.findByRole('heading', { level: 1, name: 'Projects' })
    reply()
    await screen.findByText(/^Read from/)
    expect(entries(app)[7].amount).toBe(4500)
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Projects')
  })
})

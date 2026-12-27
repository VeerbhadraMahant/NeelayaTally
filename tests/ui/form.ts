import { screen } from '@testing-library/react'
import { decode } from '../../src/store/codec'
import { fixture } from '../fixture'
import type { openApp } from './openApp'

export type App = Awaited<ReturnType<typeof openApp>>
export const field = (label: string) => screen.getByLabelText<HTMLInputElement>(label)
export const save = () => screen.getByRole('button', { name: /^Sav/ })
export const entries = (app: App) => decode(app.api.tabs).book.entries
export const added = (app: App) => entries(app).slice(fixture.entries.length)

export async function fill(app: App, values: Record<string, string>) {
  for (const [label, value] of Object.entries(values)) {
    if (field(label).tagName === 'SELECT') await app.user.selectOptions(field(label), value)
    else {
      await app.user.clear(field(label))
      await app.user.type(field(label), value)
    }
  }
}
export const petrol = { Amount: '1,250.50', Account: 'Current', Category: 'Fuel' }

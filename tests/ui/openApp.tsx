import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { afterEach } from 'vitest'
import type { Entry, Project } from '../../src/domain/types'
import { encodeEntry, encodeProject, HEADINGS } from '../../src/store/codec'
import { createTally } from '../../src/store/tallyStore'
import { App } from '../../src/ui/App'
import { FakeSheets } from '../fakeSheets'
import { fixture } from '../fixture'

// As in Chrome, where it returns a promise.
window.scrollTo = (() => Promise.resolve()) as unknown as typeof window.scrollTo

afterEach(() => {
  cleanup()
  localStorage.clear()
  sessionStorage.clear()
})

/** A stand-in for Google that is connected, with a made-up sheet already chosen. */
export async function fakeGoogle({ entries = fixture.entries, projects = fixture.projects }: { entries?: Entry[]; projects?: Project[] } = {}) {
  const api = new FakeSheets()
  localStorage.setItem('tally.sheet', await createTally(api, 'Tally'))
  api.tabs.Projects.push(...projects.map((p) => encodeProject(p, HEADINGS.Projects)))
  api.tabs.Entries.push(...entries.map((e) => encodeEntry(e, HEADINGS.Entries)))
  api.writes = []
  let connected = true
  return {
    api, picked: null as string | null, connects: 0,
    isConnected: () => connected,
    async connect() { connected = true; this.connects++ },
    disconnect() { connected = false },
    async pickSheet() { return this.picked },
  }
}
export type FakeGoogle = Awaited<ReturnType<typeof fakeGoogle>>

export function show(google: FakeGoogle, path: string) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <App api={google.api} isConnected={google.isConnected} connect={() => google.connect()}
        disconnect={google.disconnect} pickSheet={() => google.pickSheet()} />
    </MemoryRouter>)
  return userEvent.setup()
}

/** Opens the app on a screen, and waits until the sheet is open. */
export async function openApp(path: string, google?: FakeGoogle) {
  const g = google ?? await fakeGoogle()
  const user = show(g, path)
  await screen.findByRole('navigation')
  return { user, google: g, api: g.api }
}

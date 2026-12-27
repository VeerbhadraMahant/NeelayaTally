// The real app on a made-up sheet kept in this browser tab. Not part of the built app.
import { createRoot } from 'react-dom/client'
import { HashRouter } from 'react-router'
import { encodeEntry, encodeProject, HEADINGS } from '../src/store/codec'
import { createTally } from '../src/store/tallyStore'
import { App } from '../src/ui/App'
import '../src/ui/styles.css'
import { FakeSheets } from '../tests/fakeSheets'
import { fixture } from '../tests/fixture'

const KEPT = 'fake.sheets'
const options = new URLSearchParams(location.search)
const api = new FakeSheets()
const kept = sessionStorage.getItem(KEPT)
if (kept) api.sheets = JSON.parse(kept)
else if (!options.has('empty')) {
  localStorage.setItem('tally.sheet', await createTally(api, 'Tally'))
  api.tabs.Projects.push(...fixture.projects.map((p) => encodeProject(p, HEADINGS.Projects)))
  const copies = Number(options.get('copies') ?? 1)
  for (let i = 0; i < copies; i++)
    api.tabs.Entries.push(...fixture.entries.map((e) => encodeEntry({ ...e, id: `${e.id}-${i}` }, HEADINGS.Entries)))
}
// A reload must find what was saved, as it would with Google.
addEventListener('pagehide', () => sessionStorage.setItem(KEPT, JSON.stringify(api.sheets)))

let connected = kept !== null || !options.has('empty')
Object.assign(window, { fake: api })

createRoot(document.getElementById('root')!).render(
  <HashRouter>
    <App api={api} isConnected={() => connected} connect={async () => { connected = true }}
      disconnect={() => { connected = false }} pickSheet={async () => Object.keys(api.sheets)[0] ?? null} />
  </HashRouter>)

import { Component, useCallback, useEffect, useState, type ReactNode } from 'react'
import { Link, Navigate, NavLink, Route, Routes, useLocation } from 'react-router'
import { NeedsReconnect, Offline, type SheetGone } from '../store/sheetsApi'
import { createTally, openTally, type Tally } from '../store/tallyStore'
import { Accounts } from './Accounts'
import { AddEntry } from './AddEntry'
import { Borrowing } from './Borrowing'
import { Connect } from './Connect'
import { EditEntry, Entries } from './Entries'
import { Monthly } from './Monthly'
import { Problems } from './Problems'
import { ProjectPage } from './ProjectPage'
import { Projects } from './Projects'
import { Settings } from './Settings'
import { TallyProvider, useTally, type Google } from './TallyContext'
import { Alert, timeText } from './parts'

const SHEET = 'tally.sheet'

export function App(google: Google) {
  const { api, isConnected } = google
  const [sheetId, setSheetId] = useState(() => localStorage.getItem(SHEET))
  const [connected, setConnected] = useState(isConnected)
  const [tally, setTally] = useState<Tally | null>(null)
  const [problem, setProblem] = useState<Error | null>(null)

  useEffect(() => {
    if (!connected || !sheetId || tally || problem) return
    let current = true
    openTally(api, sheetId).then(
      (opened) => { if (current) setTally(opened) },
      (error: Error) => {
        if (!current) return
        if (error instanceof NeedsReconnect) setConnected(false)
        else setProblem(error)
      })
    return () => { current = false }
  }, [api, connected, sheetId, tally, problem])

  const use = (id: string | null) => {
    if (id) localStorage.setItem(SHEET, id)
    else localStorage.removeItem(SHEET)
    setSheetId(id)
    setTally(null)
    setProblem(null)
  }
  const onGone = useCallback((error: SheetGone) => {
    setTally(null)
    setProblem(error)
  }, [])
  /** Without access nothing else works, so the Connect button must come back. */
  const lostAccess = (error: Error) => {
    if (error instanceof NeedsReconnect) setConnected(false)
    throw error
  }
  const signOut = () => {
    google.disconnect()
    setConnected(false)
    setTally(null)
    setProblem(null)
  }

  if (!tally || !sheetId) {
    return (
      <Connect connected={connected} hasSheet={sheetId !== null} problem={problem}
        connect={async () => {
          await google.connect()
          setProblem(null)
          setConnected(true)
        }}
        create={async () => use(await createTally(api, 'Tally').catch(lostAccess))}
        choose={async () => {
          const id = await google.pickSheet().catch(lostAccess)
          if (id) use(id)
        }}
        retry={() => setProblem(null)} />
    )
  }
  return (
    <TallyProvider key={sheetId} tally={tally} sheetId={sheetId} google={google} onGone={onGone}
      leave={() => use(null)} signOut={signOut}>
      <Shell />
    </TallyProvider>
  )
}

/** One broken screen must not blank the whole app. */
export class Screen extends Component<{ children: ReactNode }> {
  state = { broken: false }
  static getDerivedStateFromError = () => ({ broken: true })
  render() {
    return this.state.broken
      ? <Alert><p>This screen could not be shown because of a fault in the app. Your sheet is not affected. Open another
          screen, or reload the app.</p></Alert>
      : this.props.children
  }
}

const MORE = [['/borrowing', 'Borrowing'], ['/monthly', 'Monthly'], ['/settings', 'Settings']]

function Shell() {
  const { tally } = useTally()
  const { canEdit } = tally.access
  const { pathname } = useLocation()
  useEffect(() => { window.scrollTo(0, 0) }, [pathname]) // Chrome returns a promise, which React must not get
  const wide = window.matchMedia('(min-width: 900px)').matches
  return (
    <div className="shell">
      <nav aria-label="Main">
        <strong className="brand">Tally</strong>
        {canEdit && <NavLink to="/add">Add</NavLink>}
        <NavLink to="/entries">Entries</NavLink>
        <NavLink to="/accounts">Accounts</NavLink>
        <NavLink to="/projects">Projects</NavLink>
        {MORE.map(([to, name]) => <NavLink key={to} to={to} className="wide">{name}</NavLink>)}
        <NavLink to="/more" className="narrow">More</NavLink>
      </nav>
      <main>
        <Status />
        <Screen key={pathname}>
        <Routes>
          <Route path="/add" element={canEdit ? <AddEntry /> : <Navigate to="/entries" replace />} />
          <Route path="/entries" element={<Entries />} />
          <Route path="/entries/:id" element={<EditEntry />} />
          <Route path="/accounts" element={<Accounts />} />
          <Route path="/projects" element={<Projects />} />
          <Route path="/projects/:number" element={<ProjectPage />} />
          <Route path="/borrowing" element={<Borrowing />} />
          <Route path="/monthly" element={<Monthly />} />
          <Route path="/settings" element={<Settings />} />
          <Route path="/problems" element={<Problems />} />
          <Route path="/more" element={
            <>
              <h1>More</h1>
              <ul className="links">{MORE.map(([to, name]) => <li key={to}><Link to={to}>{name}</Link></li>)}</ul>
            </>} />
          <Route path="*" element={<Navigate to={!canEdit ? '/entries' : wide ? '/accounts' : '/add'} replace />} />
        </Routes>
        </Screen>
      </main>
    </div>
  )
}

/** Above every screen: how fresh the figures are, what went wrong, and what is left out of them. */
function Status() {
  const { tally, run, busy, readAt, notice, dismiss, reconnect } = useTally()
  const leftOut = tally.loaded.problems.length
  return (
    <>
      <div className="fresh">
        <span role="status">{busy ? 'Working' : `Read from the sheet at ${timeText(readAt)}`}</span>
        <button className="quiet" disabled={busy} onClick={() => run(() => tally.refresh())}>Refresh</button>
      </div>
      {notice && (
        <Alert focus>
          <p>{notice instanceof NeedsReconnect
            ? 'Google needs you to connect again. Anything you have not saved is still in the form.'
            : notice instanceof Offline
              ? 'No connection to Google. If you were saving, save again once you are online; it will not be added twice.'
              : notice.message}</p>
          {notice instanceof NeedsReconnect
            ? <button className="main" onClick={reconnect}>Reconnect</button>
            : <button onClick={dismiss}>Close</button>}
        </Alert>
      )}
      {leftOut > 0 && (
        <p className="notice">
          {leftOut === 1 ? '1 row in the sheet is' : `${leftOut} rows in the sheet are`} left out of every total.{' '}
          <Link to="/problems">See why</Link>
        </p>
      )}
    </>
  )
}

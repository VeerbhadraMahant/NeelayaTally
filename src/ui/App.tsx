import { useCallback, useEffect, useState } from 'react'
import { Link, Navigate, NavLink, Route, Routes } from 'react-router'
import { NeedsReconnect, Offline, type SheetGone } from '../store/sheetsApi'
import { createTally, openTally, type Tally } from '../store/tallyStore'
import { AddEntry } from './AddEntry'
import { Connect } from './Connect'
import { EditEntry, Entries } from './Entries'
import { Problems } from './Problems'
import { TallyProvider, useTally, type Google } from './TallyContext'
import { timeText } from './parts'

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
        create={async () => use(await createTally(api, 'Tally'))}
        choose={async () => {
          const id = await google.pickSheet()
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

const MORE = [['/borrowing', 'Borrowing'], ['/monthly', 'Monthly'], ['/settings', 'Settings']]

function Shell() {
  const { tally } = useTally()
  const { canEdit } = tally.access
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
        <Routes>
          <Route path="/add" element={canEdit ? <AddEntry /> : <Navigate to="/entries" replace />} />
          <Route path="/entries" element={<Entries />} />
          <Route path="/entries/:id" element={<EditEntry />} />
          <Route path="/problems" element={<Problems />} />
          <Route path="/more" element={
            <>
              <h1>More</h1>
              <ul className="links">{MORE.map(([to, name]) => <li key={to}><Link to={to}>{name}</Link></li>)}</ul>
            </>} />
          <Route path="*" element={<Navigate to={!wide && canEdit ? '/add' : '/entries'} replace />} />
        </Routes>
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
        <div role="alert" className="notice">
          <p>{notice instanceof NeedsReconnect
            ? 'Google needs you to connect again. What you typed is kept, but it is not saved yet.'
            : notice instanceof Offline
              ? 'No connection to Google. If you were saving, save again once you are online; it will not be added twice.'
              : notice.message}</p>
          {notice instanceof NeedsReconnect
            ? <button className="main" onClick={reconnect}>Reconnect</button>
            : <button onClick={dismiss}>Close</button>}
        </div>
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

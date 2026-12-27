import { useState } from 'react'
import { Offline, SheetGone } from '../store/sheetsApi'

/** Everything before a sheet is open: connecting, choosing a sheet, and what to do when it will not open. */
export function Connect(props: {
  connected: boolean; hasSheet: boolean; problem: Error | null
  connect(): Promise<void>; create(): Promise<void>; choose(): Promise<void>; retry(): void
}) {
  const { connected, hasSheet, problem } = props
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<Error | null>(null)
  const act = (job: () => Promise<void>) => async () => {
    setBusy(true)
    setError(null)
    await job().catch(setError)
    setBusy(false)
  }
  const failed = error ?? problem

  return (
    <main className="connect">
      <h1>Tally</h1>
      {failed && (
        <div role="alert" className="notice">
          <p>{failed instanceof Offline
            ? 'You are offline, so your accounts cannot be shown. Check the connection and try again.'
            : failed.message}</p>
        </div>
      )}
      {!connected ? (
        <>
          <p>Your accounts are kept in your own Google Sheet. Connect to open it.</p>
          {/* Not disabled while waiting: Google does not always say when its window is closed. */}
          <button className="main" onClick={act(props.connect)}>Connect to Google</button>
        </>
      ) : hasSheet ? (
        problem ? (
          <div className="actions">
            <button className="main" onClick={props.retry}>Try again</button>
            {!(problem instanceof Offline) && <button onClick={act(props.choose)}>Choose another sheet</button>}
            {problem instanceof SheetGone && <button disabled={busy} onClick={act(props.create)}>Create a new sheet</button>}
          </div>
        ) : <p role="status">Opening your sheet</p>
      ) : (
        <>
          <p>Create a new sheet in your Google Drive, or choose one that was shared with you.</p>
          <div className="actions">
            <button className="main" disabled={busy} onClick={act(props.create)}>Create a new sheet</button>
            <button onClick={act(props.choose)}>Choose a shared sheet</button>
          </div>
          {busy && <p role="status">Waiting for Google</p>}
        </>
      )}
    </main>
  )
}

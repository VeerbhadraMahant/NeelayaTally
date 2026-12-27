import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { computeLedger, type Ledger } from '../domain/ledger'
import { NeedsReconnect, SheetGone, type SheetsApi } from '../store/sheetsApi'
import { Conflict, type Tally } from '../store/tallyStore'

export type Google = {
  api: SheetsApi
  connect(): Promise<void>
  isConnected(): boolean
  disconnect(): void
  pickSheet(): Promise<string | null>
}

type Value = {
  tally: Tally
  ledger: Ledger
  sheetId: string
  busy: boolean
  readAt: Date
  /** What went wrong last, if it still matters. */
  notice: Error | null
  dismiss(): void
  /** Does a save or refresh, shows what goes wrong, and returns the error, or null if it worked. */
  run(action: () => Promise<void>): Promise<Error | null>
  reconnect(): Promise<void>
  /** Leaves this sheet. */
  leave(): void
  signOut(): void
}

const Context = createContext<Value | null>(null)

export const useTally = (): Value => useContext(Context)!

export function TallyProvider(props: {
  tally: Tally; sheetId: string; google: Google; children: ReactNode
  onGone(error: SheetGone): void; leave(): void; signOut(): void
}) {
  const { tally, sheetId, google, onGone, leave, signOut } = props
  const [jobs, setJobs] = useState(0)
  const [notice, setNotice] = useState<Error | null>(null)
  const [readAt, setReadAt] = useState(() => new Date())
  const loaded = tally.loaded
  const ledger = useMemo(() => computeLedger(loaded.book), [loaded])

  const run = useCallback(async (action: () => Promise<void>) => {
    setJobs((n) => n + 1) // also redraws with the new figures when it ends
    setNotice(null)
    try {
      const before = tally.loaded
      await action()
      if (tally.loaded !== before) setReadAt(new Date()) // a backup does not read the entries
      return null
    } catch (e) {
      const error = e instanceof Error ? e : new Error(String(e))
      if (error instanceof SheetGone) onGone(error)
      else if (!(error instanceof Conflict)) setNotice(error) // the form explains a conflict
      return error
    } finally {
      setJobs((n) => n - 1)
    }
  }, [onGone, tally])

  const reconnect = async () => {
    try {
      await google.connect()
    } catch (e) {
      return setNotice(e as Error)
    }
    await run(() => tally.refresh())
  }

  // Shows what was changed on another device when the app comes back to the front.
  useEffect(() => {
    const onShow = () => {
      // An error that is still showing may be about a save, so it must not be cleared here.
      if (document.visibilityState !== 'visible' || notice || Date.now() - readAt.getTime() < 60_000) return
      if (google.isConnected()) void run(() => tally.refresh())
      else setNotice(new NeedsReconnect('Connect to Google again.'))
    }
    document.addEventListener('visibilitychange', onShow)
    return () => document.removeEventListener('visibilitychange', onShow)
  }, [google, notice, readAt, run, tally])

  return (
    <Context value={{ tally, ledger, sheetId, busy: jobs > 0, readAt, notice, dismiss: () => setNotice(null),
      run, reconnect, leave, signOut }}>
      {props.children}
    </Context>
  )
}

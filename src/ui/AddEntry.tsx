import { useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router'
import { today } from '../domain/dates'
import { formatRupees } from '../domain/money'
import { ENTRY_TYPES, type Entry } from '../domain/types'
import { Conflict } from '../store/tallyStore'
import { EntryForm } from './EntryForm'
import { useTally } from './TallyContext'

/** Link to a form that is already filled in. */
export const addLink = (e: Pick<Entry, 'type' | 'amount' | 'project' | 'whoseMoney'>): string =>
  `/add?${new URLSearchParams({ type: e.type, amount: String(e.amount), project: e.project ?? '', whoseMoney: e.whoseMoney ?? '' })}`

function fromLink(search: string): Partial<Entry> {
  const values = new URLSearchParams(search)
  const type = ENTRY_TYPES.find((t) => t === values.get('type'))
  const amount = Number(values.get('amount'))
  return !type ? {} : { type, amount: Number.isSafeInteger(amount) ? amount : 0,
    project: values.get('project') || null, whoseMoney: values.get('whoseMoney') || null }
}

export function AddEntry() {
  const { tally, run } = useTally()
  const { search } = useLocation()
  const navigate = useNavigate()
  const [next, setNext] = useState<Partial<Entry>>({})
  const [saved, setSaved] = useState<Entry | null>(null)
  const [clash, setClash] = useState<Entry | null>(null)
  const keepAs = `tally.form${search}`

  const save = async (e: Entry) => {
    setSaved(null)
    setClash(null)
    const error = await run(() => tally.addEntry(e))
    if (error && !(error instanceof Conflict)) return
    sessionStorage.removeItem(keepAs)
    if (error) return setClash(e)
    // Keep a past date for typing up old bills, but let today move on by itself.
    setNext({ account: e.account, ...(e.date === today() ? {} : { date: e.date }) })
    setSaved(e)
    if (search) navigate('/add', { replace: true })
  }

  return (
    <>
      <h1>Add entry</h1>
      {saved && <p role="status" className="done">Saved: {saved.type}, {formatRupees(saved.amount)}</p>}
      {clash && (
        <div role="alert" className="notice">
          <p>This entry was already saved by an earlier try, before you changed it. Make the change on the saved entry instead.</p>
          <Link to={`/entries/${clash.id}`}>Open the saved entry</Link>
        </div>
      )}
      <EntryForm key={`${search} ${saved?.id} ${clash?.id}`} keepAs={keepAs}
        initial={search ? fromLink(search) : next} onSave={save} />
    </>
  )
}

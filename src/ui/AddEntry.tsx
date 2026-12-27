import { useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router'
import { today } from '../domain/dates'
import { formatRupees } from '../domain/money'
import { ENTRY_TYPES, type Entry } from '../domain/types'
import { Conflict } from '../store/tallyStore'
import { EntryForm } from './EntryForm'
import { useTally } from './TallyContext'
import { Alert, Done, useOpen } from './parts'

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
  const open = useOpen()
  const keepAs = `tally.form${search}`

  const save = async (e: Entry) => {
    setSaved(null)
    setClash(null)
    const error = await run(() => tally.addEntry(e))
    if (error && !(error instanceof Conflict)) return
    if (error) {
      // An earlier try saved this ID with other values. What is typed now may be another payment, so keep it, as a new entry.
      const kept = JSON.parse(sessionStorage.getItem(keepAs)!)
      sessionStorage.setItem(keepAs, JSON.stringify({ ...kept, entry: { ...kept.entry, id: crypto.randomUUID() } }))
      return setClash(e)
    }
    sessionStorage.removeItem(keepAs)
    // Keep a past date for typing up old bills, but let today move on by itself.
    setNext({ account: e.account, ...(e.date === today() ? {} : { date: e.date }) })
    setSaved(e)
    if (search && open.current) navigate('/add', { replace: true })
  }

  return (
    <>
      <h1>Add entry</h1>
      <Done text={saved ? `Saved: ${saved.type}, ${formatRupees(saved.amount)}` : ''} />
      {clash && (
        <Alert>
          <p>An earlier try had already saved this form, as it was before you changed it. To correct that payment, open
            the saved entry. If this is another payment, save it as a new entry.</p>
          <Link to={`/entries/${clash.id}`}>Open the saved entry</Link>
        </Alert>
      )}
      <EntryForm key={`${search} ${saved?.id} ${clash?.id}`} keepAs={keepAs}
        initial={search ? fromLink(search) : next} onSave={save}
        saveLabel={clash ? 'Save as a new entry' : undefined} />
    </>
  )
}

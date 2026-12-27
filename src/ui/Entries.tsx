import { useState } from 'react'
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router'
import { today } from '../domain/dates'
import { monthsUsed } from '../domain/reports'
import { ACCOUNTS, ENTRY_TYPES, FIRM, type Entry } from '../domain/types'
import { Conflict } from '../store/tallyStore'
import { EntryForm } from './EntryForm'
import { useTally } from './TallyContext'
import { Alert, dateText, Field, monthText, Rupees, useOpen } from './parts'

const PAGE = 100

export function Entries() {
  const { tally } = useTally()
  const { book } = tally.loaded
  const [filters, setFilters] = useSearchParams()
  const [shown, setShown] = useState(PAGE)
  // A filter that is on must be visible, or a payment can look missing.
  const [filtered] = useState(() => [...filters.keys()].some((name) => name !== 'find'))

  const value = (name: string) => filters.get(name) ?? ''
  const set = (name: string, to: string) => {
    setShown(PAGE)
    setFilters((now) => {
      if (to) now.set(name, to)
      else now.delete(name)
      return now
    }, { replace: true })
  }

  const clients = new Map(book.projects.map((p) => [p.number, p.client]))
  const words = value('find').toLowerCase()
  const party = value('project')
  const account = value('account')
  const found = book.entries.filter((e) =>
    e.deleted === (value('show') === 'deleted') &&
    e.date.startsWith(value('month')) &&
    (!account || e.account === account || e.toAccount === account) &&
    (!party || (e.project ?? FIRM) === party || e.whoseMoney === party) &&
    (!value('type') || e.type === value('type')) &&
    (!words || [e.paidTo, e.note, e.project, clients.get(e.project ?? ''), e.category]
      .some((text) => text?.toLowerCase().includes(words))))
    // Newest first; within a day, the row added last comes first.
    .reverse().sort((a, b) => b.date.localeCompare(a.date))

  const choose = (name: string, label: string, all: string, options: readonly (string | [string, string])[]) => (
    <Field label={label}>
      {(control) => (
        <select {...control} value={value(name)} onChange={(e) => set(name, e.target.value)}>
          <option value="">{all}</option>
          {options.map((o) => (Array.isArray(o) ? <option key={o[0]} value={o[0]}>{o[1]}</option> : <option key={o}>{o}</option>))}
        </select>
      )}
    </Field>
  )

  return (
    <>
      <h1>Entries</h1>
      <div className="filters">
        <Field label="Search">
          {(control) => <input {...control} type="search" value={value('find')} onChange={(e) => set('find', e.target.value)} />}
        </Field>
        <details open={filtered}>
          <summary>Filter</summary>
          <div className="filters">
            {choose('month', 'Month', 'All months',
              monthsUsed(book, today().slice(0, 7)).map((m): [string, string] => [m, monthText(m)]))}
            {choose('account', 'Account', 'All accounts', ACCOUNTS)}
            {choose('project', 'Project', 'All projects', [[FIRM, 'The firm'],
              ...book.projects.map((p): [string, string] => [p.number, `${p.number} ${p.client}`])])}
            {choose('type', 'Type', 'All types', ENTRY_TYPES)}
            {choose('show', 'Show', 'Entries', [['deleted', 'Deleted entries']])}
          </div>
        </details>
      </div>
      {found.length === 0 ? (
        <p>{book.entries.length === 0 ? 'No entries yet. Start with an Opening entry for the money in each account today.'
          : 'No entries match.'}</p>
      ) : (
        <table className="stack">
          <thead><tr><th>Date</th><th>What</th><th>Project</th><th>Account</th><th className="num">Amount</th></tr></thead>
          <tbody>
            {found.slice(0, shown).map((e) => (
              <tr key={e.id}>
                <td className="soft date">{dateText(e.date)}</td>
                <td className="lead">
                  <EntryLink entry={e} />
                  {e.note && <span className="soft note">{e.note}</span>}
                </td>
                <td className="soft">{parties(e, clients)}</td>
                <td className="soft">{[e.account, e.toAccount].filter(Boolean).join(' to ')}</td>
                <td className="num"><Rupees paise={e.amount} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {found.length > shown && (
        <button onClick={() => setShown(shown + PAGE)}>Show more ({found.length - shown} left)</button>
      )}
    </>
  )
}

function parties(e: Entry, clients: Map<string, string>): string {
  const name = (party: string | null) => (!party || party === FIRM ? 'the firm' : `${party} ${clients.get(party) ?? ''}`.trim())
  switch (e.type) {
    case 'Transfer': return ''
    case 'Lend': return `From ${name(e.whoseMoney)} to ${name(e.project)}`
    case 'Repay': return `From ${name(e.project)} to ${name(e.whoseMoney)}`
    case 'Opening loan': return `Owed by ${name(e.project)} to ${name(e.whoseMoney)}`
    default: return (e.project ? name(e.project) : 'The firm') + (e.whoseMoney ? `, using money of ${name(e.whoseMoney)}` : '')
  }
}

/** Opens the entry, and comes back to this screen after saving. Plain text for someone who cannot edit. */
export function EntryLink({ entry }: { entry: Entry }) {
  const { pathname, search } = useLocation()
  if (!useTally().tally.access.canEdit) return title(entry)
  return <Link to={`/entries/${encodeURIComponent(entry.id)}`} state={pathname + search}>{title(entry)}</Link>
}

const title = (e: Entry) =>
  [e.category ?? e.type, e.type !== 'Expense' && e.category ? e.type : '', e.paidTo].filter(Boolean).join(', ')

export function EditEntry() {
  const { id } = useParams()
  const { tally, run } = useTally()
  const { state } = useLocation()
  const navigate = useNavigate()
  const open = useOpen()
  /** What the person is looking at. The store refuses to save if the sheet no longer says this. */
  const [before, setBefore] = useState(() => tally.loaded.book.entries.find((e) => e.id === id) ?? null)
  const [clash, setClash] = useState(false)

  if (!before) {
    return (
      <>
        <h1>Edit entry</h1>
        {clash ? <Alert><p>Your change was not saved. Someone removed this entry from the sheet, or its row can no longer be read.</p></Alert>
          : <p>This entry is not in the sheet.</p>}
        <p><Link to="/entries">Back to entries</Link></p>
      </>
    )
  }
  const save = async (after: Entry) => {
    setClash(false)
    const error = await run(() => tally.changeEntry(before, after))
    if (error instanceof Conflict) {
      setClash(true)
      setBefore(error.current)
    } else if (!error && open.current) navigate(typeof state === 'string' ? state : '/entries')
  }

  return (
    <>
      <h1>{before.deleted ? 'Deleted entry' : 'Edit entry'}</h1>
      {clash && (
        <Alert>
          <p>Your change was not saved, because {before.changedBy || 'someone'} changed this entry in the meantime.
            The newer version is shown below. Make your change again if it is still needed.</p>
        </Alert>
      )}
      {!tally.access.canEdit ? <p>{title(before)}, <Rupees paise={before.amount} />. You can view this sheet but not change it.</p> : (
        <>
          {!before.deleted && <EntryForm key={JSON.stringify(before)} initial={before} onSave={save} saveLabel="Save changes" />}
          {before.deleted && <p>{title(before)}, {dateText(before.date)}, <Rupees paise={before.amount} />. It is not counted anywhere.</p>}
          <button className={before.deleted ? 'main' : 'danger'} onClick={() => save({ ...before, deleted: !before.deleted })}>
            {before.deleted ? 'Restore entry' : 'Delete entry'}
          </button>
        </>
      )}
      {before.changedBy && <p className="soft">Last changed by {before.changedBy}, {new Date(before.changedAt).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}</p>}
    </>
  )
}

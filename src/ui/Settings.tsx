import { useState, type FormEvent } from 'react'
import { today } from '../domain/dates'
import { parseRupees, rupeesToType } from '../domain/money'
import { FIRM, GROUPS, type Category, type Group, type Project } from '../domain/types'
import { BackupReminder } from './Accounts'
import { sheetUrl } from './Problems'
import { useTally } from './TallyContext'
import { dateText, Done, Field, goToMistake, partyName, useFirst, useSaving } from './parts'

export function Settings() {
  const { tally, sheetId, run, busy, leave, signOut } = useTally()
  const { access } = tally
  const [done, setDone] = useState('')
  const act = async (job: () => Promise<void>, message: string) => {
    setDone('')
    const error = await run(job)
    if (!error) setDone(message)
    return !error
  }
  return (
    <>
      <h1>Settings</h1>
      <Done text={done} />
      <BackupReminder link={false} />

      <h2>Your sheet</h2>
      <p>{access.title}</p>
      <p><a href={sheetUrl(sheetId)} target="_blank" rel="noreferrer">Open in Google Sheets</a></p>
      {access.canEdit && (
        <>
          <p>Reports are extra tabs in the sheet with the totals from this app. They change only when you update them.</p>
          <div className="actions">
            <button disabled={busy} onClick={() => act(() => tally.updateReports(new Date()), 'Reports updated in the sheet.')}>Update reports in sheet</button>
          </div>
          <p>A backup is a dated copy of the sheet in your Google Drive.{access.lastBackup && ` The last one was made on ${dateText(access.lastBackup)}.`}</p>
          <div className="actions">
            <button disabled={busy} onClick={() => act(() => tally.backup(today()), 'Backup copy made in your Google Drive.')}>Make a backup copy</button>
          </div>
        </>
      )}
      <p>Leaving the sheet or disconnecting deletes nothing.</p>
      <div className="actions">
        <button disabled={busy} onClick={leave}>Use another sheet</button>
        <button disabled={busy} onClick={signOut}>Disconnect</button>
      </div>

      {access.canEdit && <><ProjectList act={act} /><CategoryList act={act} /></>}
    </>
  )
}

/** Closing a form removes the focused button, so move on to the list it came from. */
const backTo = (id: string) => setTimeout(() => document.getElementById(id)?.focus())

type Act = (job: () => Promise<void>, message: string) => Promise<boolean>

function ProjectList({ act }: { act: Act }) {
  const { tally } = useTally()
  const { book } = tally.loaded
  const [shown, more] = useFirst(book.projects)
  /** The project being changed, as it was when the form opened. null is a new one. */
  const [editing, setEditing] = useState<Project | null | undefined>()
  if (editing !== undefined) {
    return (
      <section>
        <h2>{editing ? `Change ${partyName(book, editing.number)}` : 'Add project'}</h2>
        <ProjectForm before={editing} cancel={() => { setEditing(undefined); backTo('projects') }}
          save={async (after) => {
            if (await act(() => tally.saveProject(editing, after), `Project ${after.number} saved.`)) setEditing(undefined)
          }} />
      </section>
    )
  }
  return (
    <section>
      <h2 id="projects" tabIndex={-1}>Projects</h2>
      {book.projects.length > 0 && (
        <table>
          <thead><tr><th>Project</th><th>Status</th><th>Change</th></tr></thead>
          <tbody>
            {shown.map((p) => (
              <tr key={p.number}>
                <td>{partyName(book, p.number)}</td><td className="soft">{p.status}</td>
                <td><button className="edit" aria-label={`Edit project ${p.number}`} onClick={() => setEditing(p)}>Edit</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {more}
      <div className="actions"><button onClick={() => setEditing(null)}>Add project</button></div>
    </section>
  )
}

const AMOUNTS = [
  ['designQuote', 'Design quote'], ['executionQuote', 'Execution quote'], ['projectQuote', 'Project quote'],
  ['receivedBefore', 'Received before'], ['spentBefore', 'Spent before'],
] as const
const HINTS: Record<string, string> = {
  receivedBefore: 'Paid by the client before you started with this app. It counts for the project, not for any account.',
  spentBefore: 'Spent on the project before you started with this app.',
}

function ProjectForm({ before, save, cancel }: { before: Project | null; save(p: Project): Promise<void>; cancel(): void }) {
  const [saving, track] = useSaving()
  const [number, setNumber] = useState(before?.number ?? '')
  const [client, setClient] = useState(before?.client ?? '')
  const [status, setStatus] = useState<Project['status']>(before?.status ?? 'Active')
  const [amounts, setAmounts] = useState(() => Object.fromEntries(
    AMOUNTS.map(([key]) => [key, before?.[key] ? rupeesToType(before[key]) : ''])))
  const [checked, setChecked] = useState(false)

  const paise = (key: string) => (amounts[key].trim() ? parseRupees(amounts[key]) : 0)
  const name = number.trim()
  const wrongNumber = before ? undefined
    : !name ? 'Enter a project number.'
      // Whether it is already used is for the store to say: it knows a retry of a half-done save from a real clash.
      : name.toLowerCase() === FIRM.toLowerCase() ? `A project cannot be called "${FIRM}".` : undefined

  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    setChecked(true)
    if (wrongNumber || AMOUNTS.some(([key]) => paise(key) === null)) return void goToMistake(e.currentTarget)
    void track(save({ number: name, client, status, ...Object.fromEntries(AMOUNTS.map(([key]) => [key, paise(key)])) } as Project))
  }
  return (
    <form noValidate onSubmit={submit}><fieldset disabled={saving}>
      <Field label="Number" error={checked ? wrongNumber : undefined} hint={before ? 'A project keeps its number.' : 'Any short number or code. It cannot be changed later.'}>
        {(control) => <input {...control} autoFocus={!before} autoComplete="off" readOnly={before !== null} value={number} onChange={(e) => setNumber(e.target.value)} />}
      </Field>
      <Field label="Client name">
        {(control) => <input {...control} autoFocus={before !== null} autoComplete="off" value={client} onChange={(e) => setClient(e.target.value)} />}
      </Field>
      <Field label="Status" hint={status === 'Closed' ? 'Money left becomes margin to take. A loss is shown on the project, and is no longer owed to the firm.' : undefined}>
        {(control) => (
          <select {...control} value={status} onChange={(e) => setStatus(e.target.value as Project['status'])}>
            <option>Active</option><option>Closed</option>
          </select>
        )}
      </Field>
      {AMOUNTS.map(([key, label]) => (
        <Field key={key} label={label} hint={HINTS[key]}
          error={checked && paise(key) === null ? 'Type a plain amount, such as 1,250.50.' : undefined}>
          {(control) => <input {...control} inputMode="decimal" autoComplete="off" placeholder="0" value={amounts[key]}
            onChange={(e) => setAmounts({ ...amounts, [key]: e.target.value })} />}
        </Field>
      ))}
      <div className="actions">
        <button className="main">Save project</button>
        <button type="button" onClick={cancel}>Cancel</button>
      </div>
    </fieldset></form>
  )
}

function CategoryList({ act }: { act: Act }) {
  const { tally, busy } = useTally()
  const { book } = tally.loaded
  const [editing, setEditing] = useState<Category | null | undefined>()
  if (editing !== undefined) {
    return (
      <section>
        <h2>{editing ? `Change ${editing.name}` : 'Add category'}</h2>
        <CategoryForm before={editing} cancel={() => { setEditing(undefined); backTo('categories') }}
          save={async (after) => {
            if (await act(() => tally.saveCategory(editing, after), `Category ${after.name} saved.`)) setEditing(undefined)
          }} />
      </section>
    )
  }
  return (
    <section>
      <h2 id="categories" tabIndex={-1}>Categories</h2>
      <p>Archived categories stay on old entries but cannot be chosen for new ones. The Client receipt names are fixed, because the
        calculations depend on them.</p>
      <table>
        <thead><tr><th>Category</th><th>Group</th><th>Change</th></tr></thead>
        <tbody>
          {book.categories.map((c) => (
            <tr key={c.name}>
              <td>{c.name}{c.archived && <span className="soft"> (archived)</span>}</td>
              <td className="soft">{c.group}</td>
              <td>{c.group !== 'Client receipt' && (
                <>
                  <button className="edit" aria-label={`Edit category ${c.name}`} onClick={() => setEditing(c)}>Edit</button>
                  <button className="edit" disabled={busy} aria-label={`${c.archived ? 'Use again' : 'Archive'}: ${c.name}`}
                    onClick={() => act(() => tally.saveCategory(c, { ...c, archived: !c.archived }),
                      c.archived ? `${c.name} can be chosen again.` : `${c.name} archived.`)}>
                    {c.archived ? 'Use again' : 'Archive'}
                  </button>
                </>
              )}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="actions"><button onClick={() => setEditing(null)}>Add category</button></div>
    </section>
  )
}

function CategoryForm({ before, save, cancel }: { before: Category | null; save(c: Category): Promise<void>; cancel(): void }) {
  const { tally } = useTally()
  const [saving, track] = useSaving()
  const [name, setName] = useState(before?.name ?? '')
  const [group, setGroup] = useState<Group>(before?.group ?? 'Labour')
  const [checked, setChecked] = useState(false)
  const { book } = tally.loaded
  const used = before !== null && book.entries.some((e) => e.category === before.name)
  const wrong = name.trim() ? undefined : 'Enter a name.'
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    setChecked(true)
    if (wrong) goToMistake(e.currentTarget)
    else void track(save({ name: name.trim(), group, archived: before?.archived ?? false }))
  }
  return (
    <form noValidate onSubmit={submit}><fieldset disabled={saving}>
      <Field label="Name" error={checked ? wrong : undefined} hint={used ? 'Entries that use this category get the new name too.' : undefined}>
        {(control) => <input {...control} autoFocus autoComplete="off" value={name} onChange={(e) => setName(e.target.value)} />}
      </Field>
      <Field label="Group" hint={used ? 'Entries use this category, so its group cannot be changed.' : undefined}>
        {(control) => (
          <select {...control} disabled={used} value={group} onChange={(e) => setGroup(e.target.value as Group)}>
            {GROUPS.filter((g) => g !== 'Client receipt').map((g) => <option key={g}>{g}</option>)}
          </select>
        )}
      </Field>
      <div className="actions">
        <button className="main">Save category</button>
        <button type="button" onClick={cancel}>Cancel</button>
      </div>
    </fieldset></form>
  )
}

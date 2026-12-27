import { useEffect, useRef, useState, type FormEvent } from 'react'
import { today } from '../domain/dates'
import { formatRupees, parseRupees, rupeesToType } from '../domain/money'
import { ACCOUNTS, ENTRY_TYPES, FIRM, type Account, type Entry, type EntryType } from '../domain/types'
import { categoriesFor, FIELD_RULES, similarEntries, validateEntry, type Problem } from '../domain/validate'
import { useTally } from './TallyContext'
import { dateText, Field } from './parts'

const HELP: Record<EntryType, string> = {
  'Money in': 'A client paid you, or the firm earned something.',
  Expense: 'You paid for something.',
  'Withdraw and pay': 'You took cash out of the bank and paid someone with all of it.',
  Transfer: 'You moved money between your own accounts.',
  'Fee or margin taken': 'Money held for a project becomes the firm’s. Leave both accounts blank if it stays where it is.',
  'Vendor refund': 'A vendor gave money back.',
  'Client refund': 'You gave a client money back.',
  Lend: 'One side’s money is set aside for another, without paying anyone yet.',
  Repay: 'Borrowed money goes back to whoever it belongs to.',
  Opening: 'Money already in an account on the day you start. Leave Project blank for the firm’s own.',
  'Opening loan': 'A debt that already exists on the day you start.',
}
/** Labels for the two sides: who owes, and whose money it is. */
const SIDES: Partial<Record<EntryType, [string, string]>> = {
  Lend: ['Who is borrowing', 'Whose money'],
  Repay: ['Who is paying back', 'Who gets it back'],
  'Opening loan': ['Who is borrowing', 'Whose money'],
}

type Draft = { entry: Entry; amount: string; borrowed: boolean }

function draftFrom(initial: Partial<Entry>): Draft {
  const entry: Entry = {
    id: crypto.randomUUID(), date: today(), type: 'Expense', amount: 0, account: null, project: null,
    category: null, paidTo: '', note: '', toAccount: null, whoseMoney: null, deleted: false,
    changedBy: '', changedAt: '', ...initial,
  }
  return { entry, amount: entry.amount > 0 ? rupeesToType(entry.amount) : '', borrowed: entry.whoseMoney !== null }
}

/** keepAs: where to keep the form while it is being typed, so a reload loses nothing. */
export function EntryForm({ initial, onSave, keepAs, saveLabel = 'Save entry' }: {
  initial: Partial<Entry>; onSave(e: Entry): Promise<void>; keepAs?: string; saveLabel?: string
}) {
  const { book } = useTally().tally.loaded
  const [kept] = useState<Draft | null>(() => keepAs ? JSON.parse(sessionStorage.getItem(keepAs) ?? 'null') : null)
  const [typed, setTyped] = useState<Draft | null>(kept)
  const [fresh] = useState(() => draftFrom(initial))
  // A form left open overnight must not start with yesterday's date.
  const draft = typed ?? (initial.date ? fresh : { ...fresh, entry: { ...fresh.entry, date: today() } })
  const [showProblems, setShowProblems] = useState(false)
  const [similar, setSimilar] = useState<Entry[]>([])
  const [saving, setSaving] = useState(false)
  const isSaving = useRef(false)
  const form = useRef<HTMLFormElement>(null)

  const keep = (next: Draft) => {
    setTyped(next)
    if (keepAs) sessionStorage.setItem(keepAs, JSON.stringify(next))
  }
  const change = (next: Partial<Draft>) => {
    setSimilar([])
    keep({ ...draft, ...next })
  }
  const set = (fields: Partial<Entry>) => change({ entry: { ...draft.entry, ...fields } })

  const { type, project } = draft.entry
  const rules = FIELD_RULES[type]
  const sides = SIDES[type]
  const client = project ?? FIRM
  // An archived category stays available on an entry that already has it.
  const categories = categoriesFor(type, project,
    book.categories.map((c) => (c.name === initial.category ? { ...c, archived: false } : c)))
  const borrows = sides !== undefined || (rules.whoseMoney === 'optional' && draft.borrowed)

  /** What would be saved: fields this type does not use are dropped, but stay in the form. */
  const entry: Entry = {
    ...draft.entry,
    amount: parseRupees(draft.amount) ?? 0,
    account: rules.account === 'none' ? null : draft.entry.account,
    toAccount: rules.toAccount === 'none' ? null : draft.entry.toAccount,
    project: rules.project === 'none' ? null : project,
    category: categories.some((c) => c.name === draft.entry.category) ? draft.entry.category : null,
    whoseMoney: !borrows || (!sides && draft.entry.whoseMoney === client) ? null : draft.entry.whoseMoney,
  }
  const problems: Problem[] = validateEntry(entry, book)
  if (borrows && !entry.whoseMoney && !sides) problems.push({ field: 'whoseMoney', message: 'Choose whose money this is.' })
  const errorOf = (field: keyof Entry) => {
    if (!showProblems) return undefined
    if (field === 'amount' && draft.amount.trim() && parseRupees(draft.amount) === null)
      return 'Type a plain amount, such as 1,250.50.'
    return problems.find((p) => p.field === field)?.message
  }

  useEffect(() => {
    if (showProblems) form.current?.querySelector<HTMLElement>('[aria-invalid=true]')?.focus()
  }, [showProblems])

  const save = async (evenIfSimilar: boolean) => {
    if (isSaving.current) return
    setShowProblems(false)
    if (problems.length > 0) return setTimeout(() => setShowProblems(true)) // focus the first one again
    const twins = similarEntries(entry, book.entries)
    if (twins.length > 0 && !evenIfSimilar) return setSimilar(twins)
    isSaving.current = true
    setSaving(true)
    keep(draft) // the same ID must be used again if this fails
    await onSave(entry)
    isSaving.current = false
    setSaving(false)
  }

  const accountField = (field: 'account' | 'toAccount', label: string) => rules[field] !== 'none' && (
    <Field label={label} error={errorOf(field)}>
      {(control) => (
        <select {...control} value={draft.entry[field] ?? ''} onChange={(e) => set({ [field]: (e.target.value || null) as Account | null })}>
          <option value="">{rules[field] === 'required' ? 'Choose' : 'None'}</option>
          {ACCOUNTS.map((a) => <option key={a}>{a}</option>)}
        </select>
      )}
    </Field>
  )
  const projects = (['Active', 'Closed'] as const).map((status) => {
    const these = book.projects.filter((p) => p.status === status)
    return these.length > 0 && (
      <optgroup key={status} label={status}>
        {these.map((p) => <option key={p.number} value={p.number}>{p.number} {p.client}</option>)}
      </optgroup>
    )
  })

  return (
    <form ref={form} noValidate onSubmit={(e: FormEvent) => { e.preventDefault(); void save(false) }}>
      <Field label="Type" hint={HELP[type]}>
        {(control) => (
          <select {...control} value={type} onChange={(e) => set({ type: e.target.value as EntryType })}>
            {ENTRY_TYPES.map((t) => <option key={t}>{t}</option>)}
          </select>
        )}
      </Field>
      <Field label="Amount" error={errorOf('amount')}>
        {(control) => (
          <input {...control} className="amount" inputMode="decimal" autoComplete="off" placeholder="0"
            value={draft.amount} onChange={(e) => change({ amount: e.target.value })} />
        )}
      </Field>
      <Field label="Date" error={errorOf('date')}>
        {(control) => <input {...control} type="date" value={draft.entry.date} onChange={(e) => set({ date: e.target.value })} />}
      </Field>
      {accountField('account', rules.toAccount === 'none' ? 'Account' : 'From account')}
      {accountField('toAccount', 'To account')}
      {rules.project !== 'none' && (
        <Field label={sides?.[0] ?? 'Project'} error={errorOf('project')}>
          {(control) => (
            <select {...control} value={project ?? ''} onChange={(e) => set({ project: e.target.value || null })}>
              <option value="">{rules.project === 'required' ? 'Choose' : 'The firm'}</option>
              {projects}
            </select>
          )}
        </Field>
      )}
      {rules.category !== 'none' && (
        <Field label="Category" error={errorOf('category')}
          hint={project ? undefined : type === 'Money in' ? 'Choose a project to see client payments.'
            : 'Choose a project to see labour and materials.'}>
          {(control) => (
            <select {...control} value={entry.category ?? ''} onChange={(e) => set({ category: e.target.value || null })}>
              <option value="">Choose</option>
              {[...new Set(categories.map((c) => c.group))].map((group) => (
                <optgroup key={group} label={group}>
                  {categories.filter((c) => c.group === group).map((c) => <option key={c.name}>{c.name}</option>)}
                </optgroup>
              ))}
            </select>
          )}
        </Field>
      )}
      {rules.whoseMoney === 'optional' && (
        <label className="switch">
          <input type="checkbox" checked={draft.borrowed} onChange={(e) => change({ borrowed: e.target.checked })} />
          Used someone else’s money
        </label>
      )}
      {borrows && (
        <Field label={sides?.[1] ?? 'Whose money'} error={errorOf('whoseMoney')}>
          {(control) => (
            <select {...control} value={entry.whoseMoney ?? ''} onChange={(e) => set({ whoseMoney: e.target.value || null })}>
              <option value="">Choose</option>
              {client !== FIRM && <option value={FIRM}>The firm</option>}
              {book.projects.filter((p) => p.number !== client)
                .map((p) => <option key={p.number} value={p.number}>{p.number} {p.client}</option>)}
            </select>
          )}
        </Field>
      )}
      <Field label="Paid to (optional)">
        {(control) => <input {...control} value={draft.entry.paidTo} onChange={(e) => set({ paidTo: e.target.value })} />}
      </Field>
      <Field label="Note (optional)">
        {(control) => <input {...control} value={draft.entry.note} onChange={(e) => set({ note: e.target.value })} />}
      </Field>
      {similar.length > 0 ? (
        <div role="alert" className="notice">
          <p>This looks like an entry you already have:</p>
          <ul>{similar.map((s) => (
            <li key={s.id}>{[dateText(s.date), formatRupees(s.amount), s.type, s.category, s.paidTo].filter(Boolean).join(', ')}</li>
          ))}</ul>
          <button type="button" className="main" onClick={() => save(true)}>Save anyway</button>
        </div>
      ) : <button className="main" disabled={saving}>{saving ? 'Saving' : saveLabel}</button>}
    </form>
  )
}

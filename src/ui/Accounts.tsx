import { useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router'
import { today } from '../domain/dates'
import { formatRupees, parseRupees } from '../domain/money'
import { accountStatement, compareReal } from '../domain/reports'
import { ACCOUNTS, FIRM, type Account } from '../domain/types'
import { dateToSerial } from '../store/codec'
import { Lines } from './Lines'
import { useTally } from './TallyContext'
import { Alert, dateText, Field, goToMistake, partyName, Rupees, useSaving } from './parts'

export function Accounts() {
  const { tally, ledger } = useTally()
  const { book } = tally.loaded
  const [chosen, setChosen] = useSearchParams()
  const account = ACCOUNTS.find((a) => a === chosen.get('account')) ?? 'Current'
  const parties = [FIRM, ...book.projects.filter((p) => p.status === 'Active' || ledger.funds[p.number] !== 0).map((p) => p.number)]

  return (
    <>
      <h1>Accounts</h1>
      <BackupReminder />
      {ledger.difference !== 0 && (
        <Alert><p>The accounts and the money held for each side differ by {formatRupees(ledger.difference)}. They must always
          match, so this is a fault in the app. Do not rely on these totals until it is fixed.</p></Alert>
      )}
      <div className="accounts">{ACCOUNTS.map((a) => <AccountBox key={a} account={a} />)}</div>

      <h2>Whose money it is</h2>
      <table>
        <thead><tr><th>Held for</th><th className="num">Amount</th></tr></thead>
        <tbody>
          {parties.map((p) => (
            <tr key={p}>
              <td>{p === FIRM ? partyName(book, p) : <Link to={`/projects/${encodeURIComponent(p)}`}>{partyName(book, p)}</Link>}</td>
              <td className="num"><Rupees paise={ledger.funds[p]} /></td>
            </tr>
          ))}
        </tbody>
        <tfoot><tr className="total"><th>Difference from the accounts (must be 0)</th><td className="num"><Rupees paise={ledger.difference} /></td></tr></tfoot>
      </table>

      <h2>Statement</h2>
      <div className="filters">
        <Field label="Account">
          {(control) => (
            <select {...control} value={account} onChange={(e) => setChosen({ account: e.target.value }, { replace: true })}>
              {ACCOUNTS.map((a) => <option key={a}>{a}</option>)}
            </select>
          )}
        </Field>
      </div>
      <Lines key={account} lines={accountStatement(book, account)} heads={['In', 'Out', 'Balance']}
        empty="Nothing has gone in or out of this account." />
    </>
  )
}

function AccountBox({ account }: { account: Account }) {
  const { tally, ledger, run } = useTally()
  const [saving, track] = useSaving()
  const [amount, setAmount] = useState('')
  const [wrong, setWrong] = useState(false)
  const [open, setOpen] = useState(false)
  const real = tally.loaded.real.find((r) => r.account === account)
  const check = real && compareReal(tally.loaded.book, real)

  const save = async (paise: number) => {
    if (await run(() => tally.saveRealBalance({ account, amount: paise, date: today() }))) return
    setAmount('')
    setOpen(false)
  }

  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const paise = parseRupees(amount)
    setWrong(paise === null)
    if (paise === null) goToMistake(e.currentTarget)
    else void track(save(paise))
  }

  return (
    <section aria-label={account}>
      <h2>{account}</h2>
      <p className="big"><Rupees paise={ledger.accounts[account]} /></p>
      <div role="status">{real && check && (
        <p className={check.gap === 0 ? 'soft' : 'bad'}>
          {check.gap === 0 ? `Matched the real balance on ${dateText(real.date)}.`
            : `Gap of ${formatRupees(Math.abs(check.gap))}. On ${dateText(real.date)} the real balance was ${formatRupees(real.amount)}, but the entries up to the end of that day give ${formatRupees(check.balance)}.`}
        </p>
      )}</div>
      {tally.access.canEdit && (
        <details open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
          <summary>Enter the real balance</summary>
          <form noValidate onSubmit={submit}><fieldset disabled={saving}>
            <Field label={`Real ${account} balance now`} error={wrong ? 'Type a plain amount, such as 1,250.50.' : undefined}>
              {(control) => <input {...control} inputMode="decimal" autoComplete="off" value={amount} onChange={(e) => setAmount(e.target.value)} />}
            </Field>
            <button>Save real balance</button>
          </fieldset></form>
        </details>
      )}
    </section>
  )
}

/** link: whether to point to Settings, where a copy is made. */
export function BackupReminder({ link = true }: { link?: boolean }) {
  const { access, loaded } = useTally().tally
  const { lastBackup } = access
  const due = lastBackup ? dateToSerial(today()) - dateToSerial(lastBackup) > 30 : loaded.book.entries.length > 0
  if (!due || !access.canEdit) return null
  return (
    <p className="notice">
      {lastBackup ? `The last backup copy was made on ${dateText(lastBackup)}.` : 'There is no backup copy yet.'}{' '}
      {link && <Link to="/settings">Make one in Settings</Link>}
    </p>
  )
}

import { Link } from 'react-router'
import { formatRupees } from '../domain/money'
import { FIRM } from '../domain/types'
import { addLink } from './AddEntry'
import { useTally } from './TallyContext'
import { partyName, Rupees } from './parts'

export function Borrowing() {
  const { tally, ledger } = useTally()
  const { book } = tally.loaded
  return (
    <>
      <h1>Borrowing</h1>
      {ledger.overspent.map((party) => (
        <p key={party} className="notice">
          {partyName(book, party)} has used {formatRupees(-ledger.funds[party])} more than the money held for it. That money
          belongs to someone else: record a Lend entry to show whose.
        </p>
      ))}
      {ledger.debts.length === 0 ? <p>Nobody owes anyone.</p> : (
        <table className="stack">
          <thead><tr><th>Who owes</th><th>To</th><th className="num">Amount</th>{tally.access.canEdit && <th>Repayment</th>}</tr></thead>
          <tbody>
            {ledger.debts.map((d) => (
              <tr key={JSON.stringify([d.owes, d.to])}>
                <td className="lead">{partyName(book, d.owes)}</td>
                <td data-label="Owes">{partyName(book, d.to)}</td>
                <td className="num"><Rupees paise={d.amount} /></td>
                {tally.access.canEdit && (
                  <td className="act"><Link to={addLink({ type: 'Repay', amount: d.amount, project: d.owes === FIRM ? null : d.owes, whoseMoney: d.to })}>
                    Record repayment</Link></td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  )
}

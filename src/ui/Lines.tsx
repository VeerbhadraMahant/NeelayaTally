import type { Line } from '../domain/reports'
import { EntryLink } from './Entries'
import { dateText, Rupees, useFirst } from './parts'

/** Entries with a running balance, newest first. */
export function Lines({ lines, heads: [into, out, balance], empty }: {
  lines: Line[]; heads: [string, string, string]; empty: string
}) {
  const [shown, more] = useFirst(lines.toReversed())
  if (lines.length === 0) return <p>{empty}</p>
  return (
    <>
      <table className="stack">
        <thead><tr><th>Date</th><th>What</th><th className="num">{into}</th><th className="num">{out}</th><th className="num">{balance}</th></tr></thead>
        <tbody>
          {shown.map((l) => (
            <tr key={l.entry.id}>
              <td className="soft date">{dateText(l.entry.date)}</td>
              <td className="lead"><EntryLink entry={l.entry} />{l.entry.note && <span className="soft note">{l.entry.note}</span>}</td>
              <td className="num" data-label={into}>{l.in !== 0 && <Rupees paise={l.in} />}</td>
              <td className="num" data-label={out}>{l.out !== 0 && <Rupees paise={l.out} />}</td>
              <td className="num" data-label={balance}><Rupees paise={l.balance} /></td>
            </tr>
          ))}
        </tbody>
      </table>
      {more}
    </>
  )
}

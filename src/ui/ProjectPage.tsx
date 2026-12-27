import { Link, useParams } from 'react-router'
import { projectPage } from '../domain/reports'
import { addLink } from './AddEntry'
import { EntryLink } from './Entries'
import { Lines } from './Lines'
import { useTally } from './TallyContext'
import { dateText, partyName, Rupees } from './parts'

export function ProjectPage() {
  const { number } = useParams()
  const { tally, ledger } = useTally()
  const { book } = tally.loaded
  const project = book.projects.find((p) => p.number === number)
  if (!project) {
    return <><h1>Project</h1><p>This project is not in the sheet. <Link to="/projects">Back to projects</Link></p></>
  }
  const t = ledger.projects[project.number]
  const { receipts, work, materials } = projectPage(book, project.number)
  const owes = ledger.debts.filter((d) => d.owes === project.number)
  const owed = ledger.debts.filter((d) => d.to === project.number)
  const closed = project.status === 'Closed'

  const row = (label: string, paise: number, total = false) => (
    <tr className={total ? 'total' : undefined}><th scope="row">{label}</th><td className="num"><Rupees paise={paise} /></td></tr>
  )
  return (
    <>
      <h1>{partyName(book, project.number)}</h1>
      <p className="soft">{project.status}</p>
      <div className="columns">
        <section>
          <h2>Quotes</h2>
          <table><tbody>
            {row('Design', project.designQuote)}
            {row('Execution', project.executionQuote)}
            {row('Project', project.projectQuote)}
            {row('Total quoted', t.quoted, true)}
          </tbody></table>
        </section>
        <section>
          <h2>Instalments</h2>
          <table><tbody>
            {project.receivedBefore > 0 && row('Before this app', project.receivedBefore)}
            {receipts.map((e) => (
              <tr key={e.id}>
                <th scope="row"><EntryLink entry={e} /><span className="soft note">{dateText(e.date)}</span></th>
                <td className="num"><Rupees paise={e.type === 'Client refund' ? -e.amount : e.amount} /></td>
              </tr>
            ))}
            {row('Total received', t.received, true)}
            {row('Still to come', t.balanceDue)}
          </tbody></table>
        </section>
      </div>

      <div className="columns">
        <section>
          <h2>Work and other costs</h2>
          <Lines lines={work} heads={['Returned', 'Spent', 'Total']} empty="Nothing spent on work yet." />
        </section>
        <section>
          <h2>Materials</h2>
          <Lines lines={materials} heads={['Returned', 'Spent', 'Total']} empty="Nothing spent on materials yet." />
        </section>
      </div>

      <div className="columns">
        <section>
          <h2>Profit</h2>
          <table><tbody>
            {row('Labour', t.labour)}
            {row('Materials', t.materials)}
            {row(project.spentBefore > 0 ? 'Other, with costs before this app' : 'Other', t.other)}
            {row('Total spent', t.spent, true)}
            {row(closed ? 'Received minus spent' : 'Received minus spent so far', t.profitSoFar)}
            {row(closed ? 'Expected profit' : 'Expected profit so far', t.expectedProfit)}
            {t.loss > 0 && row('Loss', t.loss)}
          </tbody></table>
          {!closed && <p className="soft">Expected profit is the quote minus what is spent so far. It falls as more is spent.</p>}
        </section>
        <section>
          <h2>Money held and owed</h2>
          <table><tbody>
            {row('Funds left', t.fundsLeft)}
            {t.marginToTake > 0 && row('Margin to take', t.marginToTake)}
            {owes.map((d) => <tr key={d.to}><th scope="row">Owes {partyName(book, d.to)}</th><td className="num"><Rupees paise={d.amount} /></td></tr>)}
            {owed.map((d) => <tr key={d.owes}><th scope="row">Owed by {partyName(book, d.owes)}</th><td className="num"><Rupees paise={d.amount} /></td></tr>)}
          </tbody></table>
          {t.marginToTake > 0 && owes.length > 0 && <p>This project still owes money to others. Repay that before taking the margin.</p>}
          {t.marginToTake > 0 && tally.access.canEdit && (
            <p><Link to={addLink({ type: 'Fee or margin taken', amount: t.marginToTake, project: project.number, whoseMoney: null })}>Record margin taken</Link></p>
          )}
        </section>
      </div>
    </>
  )
}

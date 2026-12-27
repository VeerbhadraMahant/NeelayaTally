import { Link } from 'react-router'
import { useTally } from './TallyContext'
import { partyName, Rupees } from './parts'

export function Projects() {
  const { tally, ledger } = useTally()
  const { book } = tally.loaded
  // Active ones first; sort is stable, so the sheet's order holds within each.
  const projects = book.projects.toSorted((a, b) => a.status.localeCompare(b.status))
  return (
    <>
      <h1>Projects</h1>
      {projects.length === 0 ? <p>No projects yet.</p> : (
        <table className="stack">
          <thead>
            <tr><th>Project</th><th>Status</th><th className="num">Quoted</th><th className="num">Received</th>
              <th className="num">Still to come</th><th className="num">Spent</th><th className="num">Expected profit</th><th className="num">Funds left</th><th className="num">At closing</th></tr>
          </thead>
          <tbody>
            {projects.map((p) => {
              const t = ledger.projects[p.number]
              return (
                <tr key={p.number}>
                  <td className="lead"><Link to={`/projects/${encodeURIComponent(p.number)}`}>{partyName(book, p.number)}</Link></td>
                  <td className="soft">{p.status}</td>
                  <td className="num" data-label="Quoted"><Rupees paise={t.quoted} /></td>
                  <td className="num" data-label="Received"><Rupees paise={t.received} /></td>
                  <td className="num" data-label="Still to come"><Rupees paise={t.balanceDue} /></td>
                  <td className="num" data-label="Spent"><Rupees paise={t.spent} /></td>
                  <td className="num" data-label="Expected profit"><Rupees paise={t.expectedProfit} />{p.status === 'Active' && ' so far'}</td>
                  <td className="num" data-label="Funds left"><Rupees paise={t.fundsLeft} /></td>
                  {/* A closed project can make a loss and still have money left in it. */}
                  <td className="num" data-label="">
                    {t.loss > 0 && <div>Loss <Rupees paise={t.loss} /></div>}
                    {t.marginToTake > 0 && <div>Margin to take <Rupees paise={t.marginToTake} /></div>}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      )}
      {tally.access.canEdit && <p><Link to="/settings">Add or change projects in Settings</Link></p>}
    </>
  )
}

import { useState } from 'react'
import { useSearchParams } from 'react-router'
import { today } from '../domain/dates'
import { formatRupees } from '../domain/money'
import { monthlyTally, monthsUsed, trend } from '../domain/reports'
import { useTally } from './TallyContext'
import { Field, monthText, Rupees } from './parts'

export function Monthly() {
  const { book } = useTally().tally.loaded
  const [chosen, setChosen] = useSearchParams()
  const months = monthsUsed(book, today().slice(0, 7))
  const month = months.find((m) => m === chosen.get('month')) ?? today().slice(0, 7)
  const tally = monthlyTally(book, month)
  const year = trend(book, month)

  const row = (label: string, paise: number, total = false) => (
    <tr className={total ? 'total' : undefined}><th scope="row">{label}</th><td className="num"><Rupees paise={paise} /></td></tr>
  )
  return (
    <>
      <h1>Monthly</h1>
      <div className="filters">
        <Field label="Month">
          {(control) => (
            <select {...control} value={month} onChange={(e) => setChosen({ month: e.target.value }, { replace: true })}>
              {months.map((m) => <option key={m} value={m}>{monthText(m)}</option>)}
            </select>
          )}
        </Field>
      </div>
      <div className="columns">
        <section>
          <h2>Total</h2>
          <table><tbody>
            {row('Projects', tally.projects)}
            {row('Company', tally.company)}
            {row('Personal', tally.personal)}
            {row('Money out', tally.moneyOut, true)}
            {row('Money in', tally.moneyIn)}
          </tbody></table>
        </section>
        <section>
          <h2>By category</h2>
          {tally.rows.length === 0 ? <p>Nothing spent this month.</p> : (
            <table>
              <thead><tr><th>Category</th><th>Group</th><th className="num">Amount</th></tr></thead>
              <tbody>
                {tally.rows.map((r) => (
                  <tr key={r.category}><td>{r.category}</td><td className="soft">{r.group}</td><td className="num"><Rupees paise={r.amount} /></td></tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      </div>

      <h2>Twelve months to {monthText(month)}</h2>
      <Chart key={month} months={year} />
      <div className="scroll" tabIndex={0} role="region" aria-label="Twelve months in numbers">
        <table>
          <thead><tr><th>Month</th><th className="num">In</th><th className="num">Out</th><th className="num">Projects</th>
            <th className="num">Company</th><th className="num">Personal</th></tr></thead>
          <tbody>
            {year.toReversed().map((m) => (
              <tr key={m.month}>
                <th scope="row" className="date">{monthText(m.month)}</th>
                {[m.moneyIn, m.moneyOut, m.projects, m.company, m.personal].map((n, i) => <td key={i} className="num"><Rupees paise={n} /></td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  )
}

const WIDTH = 360, HEIGHT = 200, LEFT = 48, TOP = 10, BOTTOM = 178
const SLOT = (WIDTH - LEFT) / 12, BAR = 10
const short = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', notation: 'compact', maximumFractionDigits: 1 })

/** The next of 1, 2, 5, 10, 20, 50 and so on, in whole rupees. */
function roundStep(paise: number): number {
  const size = 10 ** Math.max(2, Math.floor(Math.log10(paise)))
  return [1, 2, 5, 10].map((n) => n * size).find((n) => n >= paise)!
}

function Chart({ months }: { months: ReturnType<typeof trend> }) {
  const [at, setAt] = useState(11)
  const all = months.flatMap((m) => [m.moneyIn, m.moneyOut])
  const step = roundStep(Math.max(...all, -Math.min(...all), 100) / 3)
  const low = Math.floor(Math.min(0, ...all) / step), high = Math.ceil(Math.max(0, ...all) / step) || 1
  const lines = Array.from({ length: high - low + 1 }, (_, i) => (low + i) * step)
  const y = (paise: number) => BOTTOM - (paise / step - low) / (high - low) * (BOTTOM - TOP)

  // Rounded at the end that shows the amount, square at zero.
  const bar = (x: number, paise: number) => {
    const end = y(paise), r = Math.min(3, Math.abs(y(0) - end)) * Math.sign(paise)
    const c = Math.abs(r)
    return `M${x},${y(0)}V${end + r}Q${x},${end} ${x + c},${end}H${x + BAR - c}Q${x + BAR},${end} ${x + BAR},${end + r}V${y(0)}Z`
  }
  const shown = months[at]
  return (
    <figure className="chart">
      <p className="key">
        <strong>{monthText(shown.month)}</strong>
        <span><i style={{ background: 'var(--in)' }} />In <span className="num">{formatRupees(shown.moneyIn)}</span></span>
        <span><i style={{ background: 'var(--out)' }} />Out <span className="num">{formatRupees(shown.moneyOut)}</span></span>
      </p>
      <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} role="img" aria-label="Money in and money out for twelve months. The same numbers are in the table below.">
        <rect className="at" x={LEFT + at * SLOT} y={0} width={SLOT} height={HEIGHT} />
        {lines.map((n) => (
          <g key={n}>
            <line className={n === 0 ? 'zero' : 'grid'} x1={LEFT} x2={WIDTH} y1={y(n)} y2={y(n)} />
            <text x={LEFT - 6} y={y(n) + 4} textAnchor="end">{short.format(n / 100)}</text>
          </g>
        ))}
        {months.map((m, i) => {
          const x = LEFT + i * SLOT + (SLOT - 2 * BAR - 2) / 2
          return (
            <g key={m.month} onPointerEnter={() => setAt(i)} onClick={() => setAt(i)}>
              <rect x={LEFT + i * SLOT} y={0} width={SLOT} height={HEIGHT} fill="transparent" />
              {m.moneyIn !== 0 && <path className="in" d={bar(x, m.moneyIn)} />}
              {m.moneyOut !== 0 && <path className="out" d={bar(x + BAR + 2, m.moneyOut)} />}
              <text x={LEFT + (i + 0.5) * SLOT} y={HEIGHT - 6} textAnchor="middle">{monthText(m.month).trim().slice(0, 3)}</text>
            </g>
          )
        })}
      </svg>
    </figure>
  )
}

import { useTally } from './TallyContext'

export const sheetUrl = (id: string): string => `https://docs.google.com/spreadsheets/d/${id}/edit`

export function Problems() {
  const { tally, sheetId } = useTally()
  const { problems } = tally.loaded
  return (
    <>
      <h1>Rows left out</h1>
      {problems.length === 0 ? <p>Every row in the sheet can be used.</p> : (
        <>
          <p>Correct these in the sheet, then press Refresh here.{' '}
            <a href={sheetUrl(sheetId)} target="_blank" rel="noreferrer">Open in Google Sheets</a></p>
          <table>
            <thead><tr><th>Tab</th><th>Row</th><th>What is wrong</th></tr></thead>
            <tbody>
              {problems.map((p) => (
                <tr key={`${p.tab} ${p.row}`}><td>{p.tab}</td><td>{p.row}</td><td>{p.messages.join(' ')}</td></tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </>
  )
}

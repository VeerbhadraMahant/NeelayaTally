import { useId, type ReactNode } from 'react'
import { formatRupees } from '../domain/money'

type Control = { id: string; 'aria-invalid': boolean; 'aria-describedby': string | undefined }

export function Field(props: { label: string; hint?: string; error?: string; children(control: Control): ReactNode }) {
  const id = useId()
  const note = props.error ?? props.hint
  return (
    <div className="field">
      <label htmlFor={id}>{props.label}</label>
      {props.children({ id, 'aria-invalid': !!props.error, 'aria-describedby': note ? `${id}-note` : undefined })}
      {note && <p id={`${id}-note`} className={props.error ? 'bad' : 'soft'}>{note}</p>}
    </div>
  )
}

export function Rupees({ paise }: { paise: number }) {
  return <span className={paise < 0 ? 'num bad' : 'num'}>{formatRupees(paise)}</span>
}

/** 2026-12-27 as 27 Dec 2026 */
export function dateText(date: string): string {
  const [year, month, day] = date.split('-').map(Number)
  return new Date(year, month - 1, day).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
}

export const timeText = (time: Date): string => time.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })

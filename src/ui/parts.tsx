import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { formatRupees } from '../domain/money'
import { FIRM, type Book, type Party } from '../domain/types'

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

/** A background refresh must not take the page or the keyboard away from someone who is typing. A form that is
    being saved is disabled, so it does not count. */
const isTyping = () => document.activeElement?.matches('input:not(:disabled), select:not(:disabled)') ?? false

/** Pressing Enter in a field leaves the cursor there. After a save, the answer matters more than the field. */
export const stopTyping = () => (document.activeElement as HTMLElement | null)?.blur()

/** True while the job runs. Disable the form with it: what is typed meanwhile would be lost. */
export function useSaving(): [boolean, (job: Promise<unknown>) => Promise<void>] {
  const [saving, setSaving] = useState(false)
  return [saving, async (job) => {
    stopTyping()
    setSaving(true)
    await job
    setSaving(false)
  }]
}

/** A message that must not be missed: it scrolls into view, as the button that caused it may be far below. */
export function Alert({ focus, children }: { focus?: boolean; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (isTyping()) return
    box.current?.scrollIntoView({ block: 'center' })
    if (focus) box.current?.focus({ preventScroll: true })
  }, [focus])
  return <div ref={box} role="alert" tabIndex={-1} className="notice">{children}</div>
}

/** Always on the page, so that a screen reader announces the text when it appears. */
export function Done({ text }: { text: string }) {
  const line = useRef<HTMLParagraphElement>(null)
  useEffect(() => {
    if (!text || isTyping()) return
    line.current?.scrollIntoView({ block: 'center' })
    line.current?.focus({ preventScroll: true }) // the button that was pressed may be gone
  }, [text])
  return <p ref={line} role="status" tabIndex={-1} className="done">{text}</p>
}

/** Takes the person to the first mistake, which may be off screen. Waits until the messages are on the page. */
export const goToMistake = (form: HTMLFormElement) =>
  setTimeout(() => form.querySelector<HTMLElement>('[aria-invalid=true]')?.focus())

/** Shows a long list a hundred at a time. */
export function useFirst<T>(all: T[]): [T[], ReactNode] {
  const [shown, setShown] = useState(100)
  return [all.slice(0, shown), all.length > shown &&
    <button onClick={() => setShown(shown + 100)}>Show more ({all.length - shown} left)</button>]
}

/** False once the person has moved to another screen. */
export function useOpen() {
  const open = useRef(false)
  useEffect(() => {
    open.current = true
    return () => { open.current = false }
  }, [])
  return open
}

export function partyName(book: Book, party: Party): string {
  if (party === FIRM) return 'The firm'
  return `${party} ${book.projects.find((p) => p.number === party)?.client ?? ''}`.trim()
}

export function Rupees({ paise }: { paise: number }) {
  return <span className={paise < 0 ? 'num bad' : 'num'}>{formatRupees(paise)}</span>
}

/** 2026-12-27 as 27 Dec 2026 */
export function dateText(date: string): string {
  const [year, month, day] = date.split('-').map(Number)
  return new Date(year, month - 1, day).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
}

/** 2026-12 as Dec 2026 */
export const monthText = (month: string): string => dateText(`${month}-01`).slice(2)

export const timeText = (time: Date): string => time.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })

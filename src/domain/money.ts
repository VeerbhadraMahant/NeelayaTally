/** Rupee text to whole paise; null if it is not a plain non-negative amount. */
export function parseRupees(text: string): number | null {
  const plain = text.trim().replace(/^₹\s*/, '')
  // Commas must group digits (1,20,000 or 120,000), so a slip like 1,50 is not read as 150.
  const match = /^(\d+|\d{1,3}(?:,\d{2,3})*,\d{3})(?:\.(\d{1,2}))?$/.exec(plain)
  if (!match) return null
  const paise = Number(match[1].replaceAll(',', '')) * 100 + Number((match[2] ?? '').padEnd(2, '0'))
  return Number.isSafeInteger(paise) ? paise : null
}

export function formatRupees(paise: number): string {
  const digits = paise % 100 === 0 ? 0 : 2
  const rupees = (Math.abs(paise) / 100).toLocaleString('en-IN', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  })
  return `${paise < 0 ? '-' : ''}₹${rupees}`
}

/** For filling an input: no sign for rupees and no commas. */
export const rupeesToType = (paise: number): string => (paise / 100).toFixed(paise % 100 === 0 ? 0 : 2)

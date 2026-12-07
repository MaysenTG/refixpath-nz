/** NZ-friendly currency / rate / date formatting for the UI. */

export function formatMoney(n: number, opts?: { cents?: boolean }): string {
  const cents = opts?.cents !== false
  return new Intl.NumberFormat('en-NZ', {
    style: 'currency',
    currency: 'NZD',
    minimumFractionDigits: cents ? 2 : 0,
    maximumFractionDigits: cents ? 2 : 0,
  }).format(n)
}

export function formatMoneyPlain(n: number): string {
  return new Intl.NumberFormat('en-NZ', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(n)
}

/** Rate as percent to two decimal places, e.g. 0.0499 → "4.99%". */
export function formatRate(decimal: number): string {
  return `${(decimal * 100).toFixed(2)}%`
}

export function parseMoneyInput(raw: string): number | null {
  const cleaned = raw.replace(/[$,\s]/g, '')
  if (cleaned === '' || cleaned === '-' || cleaned === '.' || cleaned === '-.') return null
  const n = Number(cleaned)
  return Number.isFinite(n) ? n : null
}

/**
 * Live input display: 500000 → "$500,000", 3217.5 → "$3,217.5".
 * Keeps a trailing decimal while the user is still typing cents.
 */
export function formatMoneyInput(raw: string): string {
  const stripped = raw.replace(/[$,\s]/g, '')
  const negative = stripped.startsWith('-')
  const cleaned = stripped.replace(/[^\d.]/g, '')
  if (cleaned === '') return negative ? '-$' : ''

  const dot = cleaned.indexOf('.')
  let intDigits = dot === -1 ? cleaned : cleaned.slice(0, dot)
  const hasDot = dot !== -1
  const fracDigits = hasDot ? cleaned.slice(dot + 1).replace(/\./g, '').slice(0, 2) : null

  intDigits = intDigits.replace(/^0+(?=\d)/, '')
  if (intDigits === '') intDigits = '0'

  const withCommas = intDigits.replace(/\B(?=(\d{3})+(?!\d))/g, ',')
  const body = fracDigits === null ? `$${withCommas}` : `$${withCommas}.${fracDigits}`
  return negative ? `-${body}` : body
}

/** Format a numeric value for a money field (no forced trailing .00). */
export function formatMoneyInputValue(n: number): string {
  if (!Number.isFinite(n)) return ''
  const negative = n < 0
  const abs = Math.abs(n)
  const asCents = Math.round(abs * 100)
  const intPart = Math.floor(asCents / 100)
  const cents = asCents % 100
  const withCommas = String(intPart).replace(/\B(?=(\d{3})+(?!\d))/g, ',')
  const body = cents === 0 ? `$${withCommas}` : `$${withCommas}.${String(cents).padStart(2, '0')}`
  return negative ? `-${body}` : body
}

/** Count digits and decimal points before `caret` — used to restore caret after reformatting. */
export function moneyInputNumericIndex(text: string, caret: number): number {
  let count = 0
  const end = Math.max(0, Math.min(caret, text.length))
  for (let i = 0; i < end; i++) {
    if (/[\d.]/.test(text[i]!)) count++
  }
  return count
}

/** Place caret after the Nth digit/decimal in a formatted money string. */
export function moneyInputCaretFromNumericIndex(text: string, numericIndex: number): number {
  if (numericIndex <= 0) {
    const dollar = text.indexOf('$')
    return dollar === -1 ? 0 : dollar + 1
  }
  let seen = 0
  for (let i = 0; i < text.length; i++) {
    if (/[\d.]/.test(text[i]!)) {
      seen++
      if (seen === numericIndex) return i + 1
    }
  }
  return text.length
}

export function parseRateInput(raw: string): number | null {
  const cleaned = raw.replace(/%/g, '').trim()
  if (cleaned === '') return null
  const n = Number(cleaned)
  if (!Number.isFinite(n)) return null
  return n / 100
}

export function formatTerm(years: number, months: number): string {
  const parts: string[] = []
  if (years > 0) parts.push(`${years} year${years === 1 ? '' : 's'}`)
  if (months > 0) parts.push(`${months} month${months === 1 ? '' : 's'}`)
  return parts.join(' ') || '0 months'
}

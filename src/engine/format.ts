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
  if (cleaned === '' || cleaned === '-') return null
  const n = Number(cleaned)
  return Number.isFinite(n) ? n : null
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

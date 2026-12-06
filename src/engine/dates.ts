import type { Frequency } from './types'
import { paymentsPerYear } from './payment'

/** Add periods to an ISO start date for schedule labelling. */
export function addPeriods(startIso: string, periodIndex: number, frequency: Frequency): string {
  const start = parseIso(startIso)
  const d = new Date(start.getTime())

  switch (frequency) {
    case 'monthly': {
      d.setMonth(d.getMonth() + periodIndex)
      break
    }
    case 'fortnightly': {
      d.setDate(d.getDate() + periodIndex * 14)
      break
    }
    case 'weekly': {
      d.setDate(d.getDate() + periodIndex * 7)
      break
    }
  }
  return formatIso(d)
}

export function parseIso(iso: string): Date {
  const [y, m, day] = iso.split('-').map(Number)
  return new Date(y!, (m ?? 1) - 1, day ?? 1)
}

export function formatIso(d: Date): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

export function todayIso(): string {
  return formatIso(new Date())
}

/** First repayment period index (0-based) on or after the lump date. */
export function periodIndexOnOrAfter(
  startIso: string,
  lumpIso: string,
  frequency: Frequency,
  maxPeriods: number,
): number {
  const lump = parseIso(lumpIso).getTime()
  for (let i = 0; i < maxPeriods; i++) {
    const date = parseIso(addPeriods(startIso, i, frequency)).getTime()
    if (date >= lump) return i
  }
  return maxPeriods
}

export function formatNzDate(iso: string): string {
  const d = parseIso(iso)
  return d.toLocaleDateString('en-NZ', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
}

export function periodsToYearsMonths(periods: number, frequency: Frequency): {
  years: number
  months: number
} {
  const ppy = paymentsPerYear(frequency)
  const totalYears = periods / ppy
  const years = Math.floor(totalYears)
  const months = Math.round((totalYears - years) * 12)
  if (months === 12) return { years: years + 1, months: 0 }
  return { years, months }
}

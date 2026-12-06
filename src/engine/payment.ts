import { Decimal, roundUpToCent } from './money'
import type { Frequency } from './types'

export function paymentsPerYear(frequency: Frequency): number {
  switch (frequency) {
    case 'weekly':
      return 52
    case 'fortnightly':
      return 26
    case 'monthly':
      return 12
  }
}

/** Remaining repayment periods from years + months. */
export function remainingPeriods(
  termYears: number,
  termMonths: number,
  frequency: Frequency,
): number {
  const totalMonths = termYears * 12 + termMonths
  if (frequency === 'monthly') return totalMonths
  const years = totalMonths / 12
  return Math.round(years * paymentsPerYear(frequency))
}

/** Fixed-product length in periods for the chosen frequency. */
export function termPeriods(product: string, frequency: Frequency): number {
  const ppy = paymentsPerYear(frequency)
  switch (product) {
    case '6m':
      return Math.round(ppy / 2)
    case '1y':
      return ppy
    case '18m':
      return Math.round(ppy * 1.5)
    case '2y':
      return ppy * 2
    case '3y':
      return ppy * 3
    case '4y':
      return ppy * 4
    case '5y':
      return ppy * 5
    case 'floating':
      return Number.POSITIVE_INFINITY
    default:
      return ppy
  }
}

/**
 * Exact table-loan annuity (unrounded).
 * A = P × r / (1 − (1+r)^(−n)); if r = 0 then A = P / n.
 */
export function paymentExact(
  principal: Decimal.Value,
  annualRate: number,
  periods: number,
  frequency: Frequency,
): Decimal {
  const P = new Decimal(principal)
  const n = periods
  if (n <= 0) return new Decimal(0)
  if (annualRate === 0 || P.isZero()) {
    return annualRate === 0 ? P.dividedBy(n) : new Decimal(0)
  }
  const r = new Decimal(annualRate).dividedBy(paymentsPerYear(frequency))
  // A = P * r / (1 - (1+r)^(-n))
  const onePlusR = r.plus(1)
  const denom = new Decimal(1).minus(onePlusR.pow(-n))
  return P.times(r).dividedBy(denom)
}

/** Scheduled repayment: annuity rounded UP to the next cent. */
export function scheduledPayment(
  principal: Decimal.Value,
  annualRate: number,
  periods: number,
  frequency: Frequency,
): Decimal {
  if (periods <= 0) return new Decimal(0)
  return roundUpToCent(paymentExact(principal, annualRate, periods, frequency))
}

/** Period interest at full precision: opening × annualRate / paymentsPerYear. */
export function periodInterest(
  opening: Decimal.Value,
  annualRate: number,
  frequency: Frequency,
): Decimal {
  return new Decimal(opening).times(annualRate).dividedBy(paymentsPerYear(frequency))
}

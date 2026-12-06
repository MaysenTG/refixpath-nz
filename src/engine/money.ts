import Decimal from 'decimal.js'

Decimal.set({ precision: 40, rounding: Decimal.ROUND_HALF_UP })

export { Decimal }

/** Round up to the next cent. Exact cents stay as-is. */
export function roundUpToCent(value: Decimal.Value): Decimal {
  const d = new Decimal(value)
  if (d.isZero()) return new Decimal(0)
  const cents = d.times(100)
  if (cents.isInteger()) return d.toDecimalPlaces(2, Decimal.ROUND_HALF_UP)
  return cents.toDecimalPlaces(0, Decimal.ROUND_CEIL).dividedBy(100)
}

/** Half-up to the nearest cent (for display / reported totals). */
export function roundHalfUpCent(value: Decimal.Value): Decimal {
  return new Decimal(value).toDecimalPlaces(2, Decimal.ROUND_HALF_UP)
}

export function toNumber(value: Decimal.Value): number {
  return new Decimal(value).toNumber()
}

export function moneyEquals(a: Decimal.Value, b: Decimal.Value, tol = 0.005): boolean {
  return new Decimal(a).minus(b).abs().lte(tol)
}

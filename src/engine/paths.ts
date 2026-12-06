import type { PathKind, RatePath, RateProduct, TermRates } from './types'
import { RATE_PRODUCTS } from './types'

const MIN_RATE = 0
const MAX_RATE = 0.2

function clampRate(rate: number): number {
  return Math.min(MAX_RATE, Math.max(MIN_RATE, rate))
}

/** Whole years elapsed at a 0-based period index. Period 0 → t=0; month 13 → t=1. */
export function yearsElapsed(periodIndex: number, paymentsPerYear: number): number {
  return Math.floor(periodIndex / paymentsPerYear)
}

function closestFallback(base: TermRates, product: RateProduct): { rate: number; flagged: boolean } {
  const order: RateProduct[] = ['6m', '1y', '18m', '2y', '3y', '4y', '5y', 'floating']
  const idx = order.indexOf(product)
  if (idx < 0) return { rate: base.floating, flagged: true }

  for (let d = 1; d < order.length; d++) {
    const longer = order[idx + d]
    if (longer != null && base[longer] != null && !Number.isNaN(base[longer])) {
      return { rate: base[longer], flagged: true }
    }
    const shorter = order[idx - d]
    if (shorter != null && base[shorter] != null && !Number.isNaN(base[shorter])) {
      return { rate: base[shorter], flagged: true }
    }
  }
  return { rate: base.floating, flagged: true }
}

function baseRate(base: TermRates, product: RateProduct): { rate: number; flagged: boolean } {
  const v = base[product]
  if (v == null || Number.isNaN(v)) return closestFallback(base, product)
  return { rate: v, flagged: false }
}

function customRate(
  path: RatePath,
  base: TermRates,
  product: RateProduct,
  t: number,
): { rate: number; flagged: boolean } {
  const year = Math.min(10, Math.max(0, t))
  const grid = path.customGrid ?? {}

  for (let y = year; y >= 0; y--) {
    const row = grid[y]
    if (row && row[product] != null && !Number.isNaN(row[product]!)) {
      return { rate: row[product]!, flagged: false }
    }
  }
  return baseRate(base, product)
}

/**
 * Look up the path rate for a product at whole years elapsed `t`.
 * Flat / rising / falling shift each product from its own year-0 base.
 */
export function pathRate(
  path: RatePath,
  base: TermRates,
  product: RateProduct,
  t: number,
): { rate: number; flagged: boolean; heldMissing: boolean } {
  const kind: PathKind = path.kind
  const { rate: baseVal, flagged } = baseRate(base, product)

  if (kind === 'flat') {
    return { rate: baseVal, flagged, heldMissing: false }
  }

  if (kind === 'rising' || kind === 'falling') {
    const step = path.step ?? 0.0025
    const delta = t * step
    const raw = kind === 'rising' ? baseVal + delta : baseVal - delta
    return { rate: clampRate(raw), flagged, heldMissing: false }
  }

  // custom
  const looked = customRate(path, base, product, t)
  return { rate: looked.rate, flagged: looked.flagged, heldMissing: false }
}

/** Preview helper for rising/falling UI copy. */
export function previewRate(
  path: RatePath,
  base: TermRates,
  product: RateProduct,
  year: number,
): number {
  return pathRate(path, base, product, year).rate
}

export function emptyCustomGrid(base: TermRates): Record<number, TermRates> {
  const grid: Record<number, TermRates> = {}
  for (let y = 0; y <= 10; y++) {
    const row = {} as TermRates
    for (const p of RATE_PRODUCTS) {
      row[p] = base[p]
    }
    grid[y] = row
  }
  return grid
}

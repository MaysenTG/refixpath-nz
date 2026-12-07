import { addPeriods, periodIndexOnOrAfter } from './dates'
import { paymentsPerYear, remainingPeriods } from './payment'
import { pathRate } from './paths'
import {
  RATE_PRODUCTS,
  type Frequency,
  type LoanInput,
  type LumpSum,
  type RatePath,
  type RateProduct,
  type TermRates,
} from './types'

export type TimelineSelection =
  | { kind: 'rate'; year: number; product: RateProduct }
  | { kind: 'lump'; id: string }
  | null

export type TimelineTool = 'select' | 'add-rate' | 'add-lump'

/** Years the path story can explicitly edit (engine custom grid cap). */
export function pathYearCap(loan: Pick<LoanInput, 'termYears' | 'termMonths' | 'horizonYears'>): number {
  const termYears = loan.termYears + loan.termMonths / 12
  const horizon = loan.horizonYears ?? 5
  return Math.max(1, Math.min(10, Math.ceil(Math.max(termYears, horizon))))
}

export function buildRateSeries(
  path: RatePath,
  base: TermRates,
  product: RateProduct,
  maxYear: number,
): { year: number; rate: number }[] {
  const out: { year: number; rate: number }[] = []
  for (let y = 0; y <= maxYear; y++) {
    out.push({ year: y, rate: pathRate(path, base, product, y).rate })
  }
  return out
}

/**
 * Snapshot a formula path into an editable custom grid.
 * Only year 0 is filled so later rate points stay sparse user handles;
 * look-back keeps the curve flat from year 0 until the next pinned year.
 */
export function snapshotPathToCustom(
  path: RatePath,
  base: TermRates,
  _maxYear = 10,
): RatePath {
  if (path.kind === 'custom' && path.customGrid) {
    return { kind: 'custom', customGrid: { ...path.customGrid } }
  }
  const row = {} as TermRates
  for (const p of RATE_PRODUCTS) {
    row[p] = pathRate(path, base, p, 0).rate
  }
  return { kind: 'custom', customGrid: { 0: row } }
}

export function setRateAtYear(
  path: RatePath,
  base: TermRates,
  year: number,
  product: RateProduct,
  rate: number,
  maxYear = 10,
): { path: RatePath; termRates?: TermRates } {
  const y = Math.max(0, Math.min(10, Math.round(year)))
  const clamped = Math.min(0.2, Math.max(0, rate))
  // Year 0 on a formula path only retunes the term card; the story shape stays.
  if (y === 0 && path.kind !== 'custom') {
    return {
      path,
      termRates: { ...base, [product]: clamped },
    }
  }
  const custom = snapshotPathToCustom(path, base, maxYear)
  const grid = { ...(custom.customGrid ?? {}) }
  const row = { ...(grid[y] ?? {}) }
  row[product] = clamped
  grid[y] = row
  if (y === 0) {
    return {
      path: { kind: 'custom', customGrid: grid },
      termRates: { ...base, [product]: clamped },
    }
  }
  return { path: { kind: 'custom', customGrid: grid } }
}

export function clearRateAtYear(
  path: RatePath,
  base: TermRates,
  year: number,
  product: RateProduct,
  maxYear = 10,
): RatePath | null {
  const y = Math.round(year)
  if (y <= 0) return null
  const custom = snapshotPathToCustom(path, base, maxYear)
  const grid = { ...(custom.customGrid ?? {}) }
  const row = { ...(grid[y] ?? {}) }
  delete row[product]
  if (Object.keys(row).length === 0) delete grid[y]
  else grid[y] = row
  return { kind: 'custom', customGrid: grid }
}

/** Years that show as editable rate handles for the focus product. */
export function rateHandleYears(
  path: RatePath,
  product: RateProduct,
  maxYear: number,
): number[] {
  if (path.kind !== 'custom') return [0]
  const years = new Set<number>([0])
  const grid = path.customGrid ?? {}
  for (let y = 1; y <= maxYear; y++) {
    if (grid[y]?.[product] != null) years.add(y)
  }
  return [...years].sort((a, b) => a - b)
}

export function yearToIsoDate(
  startDate: string,
  year: number,
  frequency: Frequency,
): string {
  const ppy = paymentsPerYear(frequency)
  const periods = Math.round(year * ppy)
  return addPeriods(startDate, periods, frequency)
}

export function isoDateToYear(
  startDate: string,
  iso: string,
  frequency: Frequency,
  maxPeriods: number,
): number {
  const ppy = paymentsPerYear(frequency)
  const period = periodIndexOnOrAfter(startDate, iso, frequency, maxPeriods)
  return Math.min(10, Math.max(0, period / ppy))
}

export function clampLumpDate(loan: LoanInput, iso: string): string {
  const maxPeriods = remainingPeriods(loan.termYears, loan.termMonths, loan.frequency)
  const end = addPeriods(loan.startDate, Math.max(0, maxPeriods - 1), loan.frequency)
  if (iso < loan.startDate) return loan.startDate
  if (iso > end) return end
  return iso
}

export function newLumpId(): string {
  return `lump-${Math.random().toString(36).slice(2, 8)}`
}

export function upsertLump(lumps: LumpSum[], lump: LumpSum): LumpSum[] {
  const i = lumps.findIndex((l) => l.id === lump.id)
  if (i < 0) return [...lumps, lump]
  return lumps.map((l) => (l.id === lump.id ? lump : l))
}

export function removeLump(lumps: LumpSum[], id: string): LumpSum[] {
  return lumps.filter((l) => l.id !== id)
}

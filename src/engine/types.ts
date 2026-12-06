/** Rate product keys used on the term card and in paths. */
export type RateProduct =
  | 'floating'
  | '6m'
  | '1y'
  | '18m'
  | '2y'
  | '3y'
  | '4y'
  | '5y'

export type Frequency = 'weekly' | 'fortnightly' | 'monthly'

export type PortionType = 'fixed' | 'floating'

export type PathKind = 'flat' | 'rising' | 'falling' | 'custom'

export type RollTo = RateProduct

export interface TermRates {
  floating: number
  '6m': number
  '1y': number
  '18m': number
  '2y': number
  '3y': number
  '4y': number
  '5y': number
}

export interface PortionInput {
  id: string
  name: string
  amount: number
  type: PortionType
  /** Current annual rate as a decimal, e.g. 0.0499 for 4.99%. */
  rate: number
  /** Present only when type === 'fixed'. */
  fixedTerm?: RateProduct
  /** What to roll into when the fix ends. Default: same as fixedTerm. */
  rollTo?: RollTo
}

export interface LumpSum {
  id: string
  date: string // ISO date YYYY-MM-DD
  amount: number
  portionId: string
}

export interface ExtraRepayment {
  /** Amount added each repayment period. */
  amount: number
  /**
   * Portion to apply to, or 'pro-rata' to spread across all live portions,
   * or 'first-floating' resolved at runtime.
   */
  target: string | 'pro-rata' | 'first-floating'
}

export interface RatePath {
  kind: PathKind
  /** Percentage points per year as a decimal (0.0025 = 0.25 pp). */
  step?: number
  /** Year 0..10 → product → annual rate decimal. Year 0 mirrors term card. */
  customGrid?: Partial<Record<number, Partial<TermRates>>>
}

export interface LoanInput {
  amount: number
  /** Remaining term in whole years. */
  termYears: number
  /** Extra months on top of termYears (0–11). */
  termMonths: number
  startDate: string // ISO
  frequency: Frequency
  /** Optional existing scheduled repayment (total across portions) until first recalc. */
  currentRepayment?: number | null
  portions: PortionInput[]
  termRates: TermRates
  path: RatePath
  extras?: ExtraRepayment
  lumpSums?: LumpSum[]
  /** Keep paying the old amount when the new minimum is lower. */
  keepHigherRepayment?: boolean
  /** After a lump sum, recalculate the annuity over the original remaining term. */
  recalculateAfterLump?: boolean
  /** Spill leftover lump cash to the next portion. */
  spillLeftover?: boolean
  /** Comparison horizon in years. */
  horizonYears?: number
}

export type ScheduleEvent =
  | 'refix'
  | 'rate-change'
  | 'lump'
  | 'paid-off'
  | 'rate-held'
  | 'term-capped'
  | 'interest-capitalised'
  | null

export interface ScheduleRow {
  period: number
  date: string
  portionId: string
  portionName: string
  openingBalance: number
  rate: number
  /** Display interest (half-up to the cent). */
  interest: number
  /**
   * Full-precision interest as a decimal string for aggregating totals
   * without float64 drift.
   */
  interestExact: string
  scheduledRepayment: number
  extra: number
  lump: number
  principal: number
  closingBalance: number
  /** Full-precision closing balance as a decimal string. */
  closingBalanceExact: string
  payment: number
  event: ScheduleEvent
  note?: string
}

export interface PortionResult {
  portionId: string
  portionName: string
  schedule: ScheduleRow[]
  totalInterest: number
  periods: number
  payoffDate: string | null
  leftoverBalance: number
  startingRepayment: number
}

export interface StrategyResult {
  id: string
  name: string
  portions: PortionResult[]
  /** Combined period rows sorted by period then portion. */
  schedule: ScheduleRow[]
  startingRepayment: number
  totalInterestFull: number
  totalInterestHorizon: number
  repaymentMin: number
  repaymentMax: number
  balanceAtHorizon: number
  payoffDate: string | null
  periods: number
  leftoverBalance: number
  /** Per-period total scheduled repayment (for charts). */
  repaymentSeries: { period: number; date: string; repayment: number; balance: number; cumulativeInterest: number }[]
  notes: string[]
}

export interface StrategyDefinition {
  id: string
  name: string
  portions: PortionInput[]
}

export const RATE_PRODUCTS: RateProduct[] = [
  'floating',
  '6m',
  '1y',
  '18m',
  '2y',
  '3y',
  '4y',
  '5y',
]

export const FIXED_TERMS: RateProduct[] = [
  '6m',
  '1y',
  '18m',
  '2y',
  '3y',
  '4y',
  '5y',
]

export const PRODUCT_LABELS: Record<RateProduct, string> = {
  floating: 'Floating',
  '6m': '6 months',
  '1y': '1 year',
  '18m': '18 months',
  '2y': '2 years',
  '3y': '3 years',
  '4y': '4 years',
  '5y': '5 years',
}

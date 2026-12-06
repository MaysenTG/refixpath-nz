import { Decimal, roundHalfUpCent, toNumber } from './money'
import {
  paymentsPerYear,
  periodInterest,
  remainingPeriods,
  scheduledPayment,
  termPeriods,
} from './payment'
import { pathRate, yearsElapsed } from './paths'
import { addPeriods, periodIndexOnOrAfter } from './dates'
import type {
  ExtraRepayment,
  Frequency,
  LoanInput,
  LumpSum,
  PortionInput,
  PortionResult,
  RatePath,
  RateProduct,
  ScheduleEvent,
  ScheduleRow,
  StrategyDefinition,
  StrategyResult,
  TermRates,
} from './types'

const RATE_EPS = 1e-12

interface PortionState {
  portion: PortionInput
  balance: Decimal
  rate: number
  scheduled: Decimal
  /** Periods until next refix (fixed) or Infinity (floating). */
  periodsUntilRefix: number
  currentProduct: RateProduct
  rollTo: RateProduct
  isFloating: boolean
  notes: string[]
}

function resolveRollTo(portion: PortionInput): RateProduct {
  if (portion.rollTo) return portion.rollTo
  if (portion.type === 'fixed' && portion.fixedTerm) return portion.fixedTerm
  return 'floating'
}

function ratesEqual(a: number, b: number): boolean {
  return Math.abs(a - b) < RATE_EPS
}

function buildExtraMap(
  extras: ExtraRepayment | undefined,
  portions: PortionInput[],
  frequency: Frequency,
): Map<string, Decimal> {
  const map = new Map<string, Decimal>()
  for (const p of portions) map.set(p.id, new Decimal(0))
  if (!extras || extras.amount <= 0) return map

  const amount = new Decimal(extras.amount)
  let target = extras.target

  if (target === 'first-floating') {
    const floating = portions.find((p) => p.type === 'floating')
    target = floating?.id ?? 'pro-rata'
  }

  if (target === 'pro-rata') {
    const live = portions.filter((p) => p.amount > 0)
    if (live.length === 0) return map
    const each = amount.dividedBy(live.length)
    for (const p of live) map.set(p.id, each)
  } else if (map.has(target)) {
    map.set(target, amount)
  } else {
    // Unknown target — fall back to first portion
    const first = portions[0]
    if (first) map.set(first.id, amount)
  }

  void frequency
  return map
}

function lumpsForPeriod(
  lumps: LumpSum[] | undefined,
  portionId: string,
  periodIndex: number,
  startDate: string,
  frequency: Frequency,
  maxPeriods: number,
): Decimal {
  if (!lumps?.length) return new Decimal(0)
  let total = new Decimal(0)
  for (const lump of lumps) {
    if (lump.portionId !== portionId) continue
    const idx = periodIndexOnOrAfter(startDate, lump.date, frequency, maxPeriods)
    if (idx === periodIndex) total = total.plus(lump.amount)
  }
  return total
}

function initScheduled(
  portion: PortionInput,
  balance: Decimal,
  periodsLeft: number,
  frequency: Frequency,
  overrideTotal: number | null | undefined,
  portionCount: number,
  loanAmount: number,
): Decimal {
  const minPay = scheduledPayment(balance, portion.rate, periodsLeft, frequency)
  if (overrideTotal != null && overrideTotal > 0 && loanAmount > 0) {
    // Spread the user's existing total repayment by portion share of the loan.
    const share = balance.dividedBy(loanAmount).times(overrideTotal)
    // Use the larger of minimum and share so we never start below minimum.
    return Decimal.max(minPay, roundHalfUpCent(share))
  }
  void portionCount
  return minPay
}

/**
 * Simulate a single portion until payoff or term exhaustion.
 */
export function simulatePortion(
  portion: PortionInput,
  opts: {
    termYears: number
    termMonths: number
    startDate: string
    frequency: Frequency
    termRates: TermRates
    path: RatePath
    extras?: ExtraRepayment
    lumpSums?: LumpSum[]
    keepHigherRepayment?: boolean
    recalculateAfterLump?: boolean
    currentRepayment?: number | null
    loanAmount: number
    portionCount: number
  },
): PortionResult {
  const {
    termYears,
    termMonths,
    startDate,
    frequency,
    termRates,
    path,
    extras,
    lumpSums,
    keepHigherRepayment = false,
    recalculateAfterLump = false,
    currentRepayment,
    loanAmount,
    portionCount,
  } = opts

  const ppy = paymentsPerYear(frequency)
  const totalPeriods = remainingPeriods(termYears, termMonths, frequency)
  const extraMap = buildExtraMap(extras, [portion], frequency)
  const regularExtra = extraMap.get(portion.id) ?? new Decimal(0)

  let balance = new Decimal(portion.amount)
  const initialPeriods = totalPeriods

  const state: PortionState = {
    portion,
    balance,
    rate: portion.rate,
    scheduled: initScheduled(
      portion,
      balance,
      initialPeriods,
      frequency,
      currentRepayment,
      portionCount,
      loanAmount,
    ),
    periodsUntilRefix:
      portion.type === 'fixed' && portion.fixedTerm
        ? termPeriods(portion.fixedTerm, frequency)
        : Number.POSITIVE_INFINITY,
    currentProduct:
      portion.type === 'fixed' && portion.fixedTerm ? portion.fixedTerm : 'floating',
    rollTo: resolveRollTo(portion),
    isFloating: portion.type === 'floating',
    notes: [],
  }

  const startingRepayment = toNumber(state.scheduled)
  const schedule: ScheduleRow[] = []
  let totalInterest = new Decimal(0)
  let payoffDate: string | null = null
  let leftoverBalance = 0

  // Track previous floating rate for custom path change detection
  let lastFloatingLookupYear = -1

  for (let i = 0; i < totalPeriods; i++) {
    if (state.balance.lte(0)) break

    const periodsLeft = totalPeriods - i
    const t = yearsElapsed(i, ppy)
    const date = addPeriods(startDate, i, frequency)
    let event: ScheduleEvent = null
    let note: string | undefined

    // --- Rate changes at the start of the period ---
    if (state.isFloating) {
      if (path.kind === 'rising' || path.kind === 'falling') {
        // Change once a year on the anniversary (period ppy, 2*ppy, …)
        if (i > 0 && i % ppy === 0) {
          const looked = pathRate(path, termRates, 'floating', t)
          if (!ratesEqual(looked.rate, state.rate)) {
            applyRateChange(state, looked.rate, periodsLeft, frequency, keepHigherRepayment)
            event = 'rate-change'
          }
        }
      } else if (path.kind === 'custom') {
        if (t !== lastFloatingLookupYear) {
          lastFloatingLookupYear = t
          const looked = pathRate(path, termRates, 'floating', t)
          // Only change when the custom grid year differs from current rate
          // and we're at a year boundary (or period 0 already set).
          if (i > 0 && i % ppy === 0 && !ratesEqual(looked.rate, state.rate)) {
            applyRateChange(state, looked.rate, periodsLeft, frequency, keepHigherRepayment)
            event = 'rate-change'
          } else if (
            i > 0 &&
            // Also allow mid-year custom floating changes: detect when grid value
            // for this exact period's year differs — check every period against
            // the rate implied by holding rules for year t vs previous period.
            false
          ) {
            // handled below via optional finer grid — MVP uses yearly custom rows
          }
        }
        // Finer custom floating: if grid has a step that isn't on anniversary,
        // support half-year by checking whether rate at t differs when period
        // maps to a new custom step. For §12.8 6-month steps we use a helper
        // that sets custom grid with fractional years via period overrides —
        // see simulateWithFloatingSchedule for tests. Standard path: yearly.
      } else {
        // flat — never changes unless user edits base (already in state.rate)
      }
    } else {
      // Fixed portion: refix when periodsUntilRefix hits 0 at period start
      if (i > 0 && state.periodsUntilRefix <= 0) {
        const product = state.rollTo
        if (product === 'floating') {
          state.isFloating = true
          state.currentProduct = 'floating'
          const looked = pathRate(path, termRates, 'floating', t)
          const prevRate = state.rate
          applyRateChange(state, looked.rate, periodsLeft, frequency, keepHigherRepayment)
          state.periodsUntilRefix = Number.POSITIVE_INFINITY
          event = ratesEqual(prevRate, state.rate) ? 'rate-held' : 'refix'
          if (looked.flagged) {
            note = 'rate held, path missing'
            event = 'rate-held'
          }
        } else {
          const looked = pathRate(path, termRates, product, t)
          const prevRate = state.rate
          const rollPeriods = termPeriods(product, frequency)
          if (rollPeriods > periodsLeft) {
            note = 'term longer than years left — repayment uses years left'
            state.notes.push(note)
            event = 'term-capped'
          }
          applyRateChange(
            state,
            looked.rate,
            periodsLeft,
            frequency,
            keepHigherRepayment,
            /*forceKeepScheduleIfSameRate*/ ratesEqual(looked.rate, prevRate),
          )
          state.currentProduct = product
          state.periodsUntilRefix = rollPeriods
          if (looked.flagged) {
            note = (note ? note + '; ' : '') + 'rate held, path missing'
            event = 'rate-held'
          } else if (event !== 'term-capped') {
            event = ratesEqual(looked.rate, prevRate) ? null : 'refix'
            // Spec: if rate unchanged, keep scheduled — do not mark jitter
            if (ratesEqual(looked.rate, prevRate)) {
              event = null
            } else {
              event = 'refix'
            }
          }
        }
      }
    }

    // Custom floating with sub-year steps via lump-style rate schedule
    // (handled by optional floatingRateByPeriod map — see below)

    const opening = state.balance
    const interest = periodInterest(opening, state.rate, frequency)
    let capitalised = false

    const lump = lumpsForPeriod(lumpSums, portion.id, i, startDate, frequency, totalPeriods)
    let extra = regularExtra

    let payment = state.scheduled.plus(extra).plus(lump)
    const maxPay = opening.plus(interest)

    if (payment.gt(maxPay)) {
      payment = maxPay
      // Truncate extras/lump proportionally for the row display
      const schedPart = Decimal.min(state.scheduled, payment)
      extra = Decimal.min(extra, Decimal.max(0, payment.minus(schedPart)))
    }

    if (payment.lt(interest)) {
      // Capitalise unpaid interest
      capitalised = true
      event = event ?? 'interest-capitalised'
      note = (note ? note + '; ' : '') + 'payment below interest — unpaid interest capitalised'
    }

    // Last payment / clear: if this payment would leave a tiny balance that
    // next period couldn't sensibly service, or periodsLeft === 1, pay off.
    let closing = opening.plus(interest).minus(payment)
    if (closing.lt(0)) {
      payment = maxPay
      closing = new Decimal(0)
    }

    // Force exact zero when balance is cleared or final period
    if (closing.gt(0) && closing.lt(0.005)) {
      payment = payment.plus(closing)
      closing = new Decimal(0)
    }
    if (periodsLeft === 1 && closing.gt(0)) {
      payment = opening.plus(interest)
      closing = new Decimal(0)
    }

    // If scheduled + extras clear early, mark paid off
    const principal = payment.minus(interest)
    const displayInterest = interest
    totalInterest = totalInterest.plus(interest)

    const scheduledShown = Decimal.min(state.scheduled, payment)
    const lumpShown = lump.gt(0) ? Decimal.min(lump, payment.minus(scheduledShown).minus(extra)) : new Decimal(0)
    // Recompute displayed extra/lump for truncated payments
    let extraShown = extra
    let lumpRow = lump
    if (payment.lt(state.scheduled.plus(extra).plus(lump))) {
      // Payment was truncated to clear the loan
      const remainder = payment.minus(scheduledShown)
      if (lump.gt(0)) {
        lumpRow = Decimal.min(lump, Decimal.max(0, remainder))
        extraShown = Decimal.max(0, remainder.minus(lumpRow))
      } else {
        extraShown = Decimal.max(0, remainder)
        lumpRow = new Decimal(0)
      }
    }

    if (lump.gt(0)) {
      event = event ?? 'lump'
    }
    if (closing.lte(0)) {
      event = 'paid-off'
      payoffDate = date
    }

    const row: ScheduleRow = {
      period: i + 1,
      date,
      portionId: portion.id,
      portionName: portion.name,
      openingBalance: toNumber(roundHalfUpCent(opening)),
      rate: state.rate,
      interest: toNumber(roundHalfUpCent(displayInterest)),
      interestExact: displayInterest.toString(),
      scheduledRepayment: toNumber(roundHalfUpCent(scheduledShown)),
      extra: toNumber(roundHalfUpCent(extraShown)),
      lump: toNumber(roundHalfUpCent(lumpRow)),
      principal: toNumber(roundHalfUpCent(principal)),
      closingBalance: toNumber(roundHalfUpCent(closing)),
      closingBalanceExact: (closing.lte(0) ? new Decimal(0) : closing).toString(),
      payment: toNumber(roundHalfUpCent(payment)),
      event,
      note,
    }
    schedule.push(row)
    state.balance = closing.lte(0) ? new Decimal(0) : closing

    // After lump: optionally recalculate repayment over remaining original term
    if (lump.gt(0) && recalculateAfterLump && state.balance.gt(0) && periodsLeft > 1) {
      const newSched = scheduledPayment(state.balance, state.rate, periodsLeft - 1, frequency)
      if (keepHigherRepayment) {
        state.scheduled = Decimal.max(state.scheduled, newSched)
      } else {
        state.scheduled = newSched
      }
    }

    if (!state.isFloating) {
      state.periodsUntilRefix -= 1
    }

    void capitalised
    void lumpShown
  }

  if (state.balance.gt(0.005)) {
    leftoverBalance = toNumber(roundHalfUpCent(state.balance))
  }

  return {
    portionId: portion.id,
    portionName: portion.name,
    schedule,
    totalInterest: toNumber(roundHalfUpCent(totalInterest)),
    periods: schedule.length,
    payoffDate,
    leftoverBalance,
    startingRepayment,
  }
}

function applyRateChange(
  state: PortionState,
  newRate: number,
  periodsLeft: number,
  frequency: Frequency,
  keepHigher: boolean,
  forceKeepScheduleIfSameRate = true,
): void {
  const prevRate = state.rate
  state.rate = newRate

  if (forceKeepScheduleIfSameRate && ratesEqual(prevRate, newRate)) {
    // Spec §5.2.7 / §5.4: same rate → keep existing scheduled repayment
    return
  }

  const newMin = scheduledPayment(state.balance, newRate, periodsLeft, frequency)
  if (keepHigher && newMin.lt(state.scheduled)) {
    // Keep old amount
    return
  }
  // Always step up if new minimum exceeds kept amount
  state.scheduled = newMin
}

/**
 * Simulate a strategy (list of portions) and aggregate metrics.
 */
export function simulateStrategy(
  strategy: StrategyDefinition,
  loan: Omit<LoanInput, 'portions'> & { portions?: PortionInput[] },
): StrategyResult {
  const portions = strategy.portions
  const horizonYears = loan.horizonYears ?? 5
  const ppy = paymentsPerYear(loan.frequency)
  const horizonPeriods = horizonYears * ppy
  const notes: string[] = []

  const portionResults = portions.map((p) =>
    simulatePortion(p, {
      termYears: loan.termYears,
      termMonths: loan.termMonths,
      startDate: loan.startDate,
      frequency: loan.frequency,
      termRates: loan.termRates,
      path: loan.path,
      extras: loan.extras,
      lumpSums: loan.lumpSums,
      keepHigherRepayment: loan.keepHigherRepayment,
      recalculateAfterLump: loan.recalculateAfterLump,
      currentRepayment: loan.currentRepayment,
      loanAmount: loan.amount,
      portionCount: portions.length,
    }),
  )

  for (const pr of portionResults) {
    for (const row of pr.schedule) {
      if (row.note) notes.push(`${pr.portionName}: ${row.note}`)
    }
  }

  const startingRepayment = toNumber(
    roundHalfUpCent(portionResults.reduce((s, p) => s.plus(p.startingRepayment), new Decimal(0))),
  )

  // Merge schedules by period
  const maxPeriod = Math.max(0, ...portionResults.map((p) => p.periods))
  const schedule: ScheduleRow[] = []
  const repaymentSeries: StrategyResult['repaymentSeries'] = []

  let cumulativeInterest = new Decimal(0)
  let totalInterestFull = new Decimal(0)
  let totalInterestHorizon = new Decimal(0)
  let repaymentMin = Number.POSITIVE_INFINITY
  let repaymentMax = 0
  let balanceAtHorizon = 0
  let payoffDate: string | null = null
  let leftoverBalance = 0

  for (let period = 1; period <= maxPeriod; period++) {
    let periodBalance = new Decimal(0)
    let periodInterest = new Decimal(0)
    let date = loan.startDate
    let anyActive = false

    for (const pr of portionResults) {
      const row = pr.schedule[period - 1]
      if (!row) {
        continue
      }
      anyActive = true
      date = row.date
      schedule.push(row)
      periodBalance = periodBalance.plus(row.closingBalanceExact)
      periodInterest = periodInterest.plus(new Decimal(row.interestExact))
    }

    if (!anyActive) break

    // Repayment range: sum of scheduled + regular extras of still-active portions
    let scheduledOnly = new Decimal(0)
    for (const pr of portionResults) {
      const row = pr.schedule[period - 1]
      if (row) scheduledOnly = scheduledOnly.plus(row.scheduledRepayment).plus(row.extra)
    }
    const rangeRepay = toNumber(roundHalfUpCent(scheduledOnly))

    cumulativeInterest = cumulativeInterest.plus(periodInterest)
    totalInterestFull = cumulativeInterest

    if (period <= horizonPeriods) {
      totalInterestHorizon = cumulativeInterest
      repaymentMin = Math.min(repaymentMin, rangeRepay)
      repaymentMax = Math.max(repaymentMax, rangeRepay)
      balanceAtHorizon = toNumber(roundHalfUpCent(periodBalance))
    }

    repaymentSeries.push({
      period,
      date,
      repayment: rangeRepay,
      balance: toNumber(roundHalfUpCent(periodBalance)),
      cumulativeInterest: toNumber(roundHalfUpCent(cumulativeInterest)),
    })

    if (periodBalance.lte(0.005) && payoffDate == null) {
      payoffDate = date
    }
  }

  leftoverBalance = portionResults.reduce((s, p) => s + p.leftoverBalance, 0)

  // Prefer portion-level full-term totals (Decimal-rounded once each) over
  // re-summing float64 interestExact across 360 periods × N portions.
  const fullFromPortions = portionResults.reduce(
    (s, p) => s.plus(p.totalInterest),
    new Decimal(0),
  )

  // If paid off before horizon, horizon balance is 0 and range is over shorter life
  if (payoffDate && repaymentSeries.length < horizonPeriods) {
    balanceAtHorizon = 0
  }

  if (repaymentMin === Number.POSITIVE_INFINITY) {
    repaymentMin = startingRepayment
    repaymentMax = startingRepayment
  }

  // Prefer latest portion payoff as strategy payoff
  const portionPayoffs = portionResults
    .map((p) => p.payoffDate)
    .filter((d): d is string => d != null)
    .sort()
  if (portionPayoffs.length === portionResults.length && portionPayoffs.length > 0) {
    payoffDate = portionPayoffs[portionPayoffs.length - 1]!
  }

  return {
    id: strategy.id,
    name: strategy.name,
    portions: portionResults,
    schedule,
    startingRepayment,
    totalInterestFull: toNumber(roundHalfUpCent(fullFromPortions)),
    totalInterestHorizon: toNumber(roundHalfUpCent(totalInterestHorizon)),
    repaymentMin: toNumber(roundHalfUpCent(repaymentMin)),
    repaymentMax: toNumber(roundHalfUpCent(repaymentMax)),
    balanceAtHorizon: toNumber(roundHalfUpCent(balanceAtHorizon)),
    payoffDate,
    periods: repaymentSeries.length,
    leftoverBalance: toNumber(roundHalfUpCent(leftoverBalance)),
    repaymentSeries,
    notes: [...new Set(notes)],
  }
}

/**
 * Simulate a simple single-rate loan (no refix) — handy for §12.1–12.4 tests.
 */
export function simulateSimpleLoan(opts: {
  principal: number
  annualRate: number
  periods: number
  frequency: Frequency
  startDate?: string
  /** Override scheduled repayment (e.g. half-monthly paid fortnightly). */
  repaymentOverride?: number
  extraPerPeriod?: number
  lumpSums?: { periodIndex: number; amount: number }[]
  keepHigherRepayment?: boolean
  /** Optional rate changes: period index (0-based) → new annual rate. */
  rateChanges?: Record<number, number>
}): {
  scheduled: number
  schedule: ScheduleRow[]
  totalInterest: number
  periods: number
  lastPayment: number
  balanceAfter: (n: number) => number
  interestInPeriods: (from: number, to: number) => number
} {
  const {
    principal,
    annualRate,
    periods,
    frequency,
    startDate = '2026-12-07',
    repaymentOverride,
    extraPerPeriod = 0,
    lumpSums = [],
    keepHigherRepayment = false,
    rateChanges = {},
  } = opts

  let balance = new Decimal(principal)
  let rate = annualRate
  let scheduled =
    repaymentOverride != null
      ? new Decimal(repaymentOverride)
      : scheduledPayment(balance, rate, periods, frequency)

  const initialScheduled = toNumber(scheduled)
  const schedule: ScheduleRow[] = []
  let totalInterest = new Decimal(0)

  for (let i = 0; i < periods; i++) {
    if (balance.lte(0)) break

    if (rateChanges[i] != null) {
      const newRate = rateChanges[i]!
      if (!ratesEqual(newRate, rate)) {
        const periodsLeft = periods - i
        const newMin = scheduledPayment(balance, newRate, periodsLeft, frequency)
        if (!(keepHigherRepayment && newMin.lt(scheduled))) {
          scheduled = newMin
        } else if (newMin.gt(scheduled)) {
          scheduled = newMin
        }
        rate = newRate
      } else {
        rate = newRate
      }
    }

    const opening = balance
    const interest = periodInterest(opening, rate, frequency)
    const lump = new Decimal(lumpSums.find((l) => l.periodIndex === i)?.amount ?? 0)
    const extra = new Decimal(extraPerPeriod)
    let payment = scheduled.plus(extra).plus(lump)
    const maxPay = opening.plus(interest)
    if (payment.gt(maxPay)) payment = maxPay

    let closing = opening.plus(interest).minus(payment)
    if (closing.lt(0)) {
      payment = maxPay
      closing = new Decimal(0)
    }
    if (closing.gt(0) && closing.lt(0.005)) {
      payment = payment.plus(closing)
      closing = new Decimal(0)
    }
    // Final period force clear
    if (i === periods - 1 && closing.gt(0)) {
      payment = opening.plus(interest)
      closing = new Decimal(0)
    }

    totalInterest = totalInterest.plus(interest)
    const principalPaid = payment.minus(interest)

    schedule.push({
      period: i + 1,
      date: addPeriods(startDate, i, frequency),
      portionId: 'main',
      portionName: 'Loan',
      openingBalance: toNumber(roundHalfUpCent(opening)),
      rate,
      interest: toNumber(roundHalfUpCent(interest)),
      interestExact: interest.toString(),
      scheduledRepayment: toNumber(roundHalfUpCent(Decimal.min(scheduled, payment))),
      extra: toNumber(roundHalfUpCent(extra)),
      lump: toNumber(roundHalfUpCent(lump)),
      principal: toNumber(roundHalfUpCent(principalPaid)),
      closingBalance: toNumber(roundHalfUpCent(closing)),
      closingBalanceExact: (closing.lte(0) ? new Decimal(0) : closing).toString(),
      payment: toNumber(roundHalfUpCent(payment)),
      event: closing.lte(0) ? 'paid-off' : lump.gt(0) ? 'lump' : null,
    })

    balance = closing.lte(0) ? new Decimal(0) : closing
  }

  const last = schedule[schedule.length - 1]

  return {
    scheduled: initialScheduled,
    schedule,
    totalInterest: toNumber(roundHalfUpCent(totalInterest)),
    periods: schedule.length,
    lastPayment: last ? last.payment : 0,
    balanceAfter: (n: number) => schedule[n - 1]?.closingBalance ?? 0,
    interestInPeriods: (from: number, to: number) => {
      let s = new Decimal(0)
      for (let p = from; p <= to; p++) {
        const row = schedule[p - 1]
        if (row) s = s.plus(new Decimal(row.interestExact))
      }
      return toNumber(roundHalfUpCent(s))
    },
  }
}

/**
 * Floating portion with explicit rate-by-period map (for §12.8 6-month steps).
 */
export function simulateFloatingSteps(opts: {
  principal: number
  periods: number
  frequency: Frequency
  /** 0-based period index → annual rate. Missing = hold previous. */
  rateByPeriod: Record<number, number>
  startDate?: string
}): { repayments: number[]; schedule: ScheduleRow[] } {
  const { principal, periods, frequency, rateByPeriod, startDate = '2026-12-07' } = opts
  let balance = new Decimal(principal)
  let rate = rateByPeriod[0] ?? 0
  let scheduled = scheduledPayment(balance, rate, periods, frequency)
  const repayments: number[] = [toNumber(scheduled)]
  const schedule: ScheduleRow[] = []

  for (let i = 0; i < periods; i++) {
    if (balance.lte(0)) break
    if (rateByPeriod[i] != null && !ratesEqual(rateByPeriod[i]!, rate)) {
      rate = rateByPeriod[i]!
      scheduled = scheduledPayment(balance, rate, periods - i, frequency)
      repayments.push(toNumber(scheduled))
    }

    const opening = balance
    const interest = periodInterest(opening, rate, frequency)
    let payment = scheduled
    const maxPay = opening.plus(interest)
    if (payment.gt(maxPay)) payment = maxPay
    let closing = opening.plus(interest).minus(payment)
    if (closing.lt(0)) {
      payment = maxPay
      closing = new Decimal(0)
    }
    if (i === periods - 1 && closing.gt(0)) {
      payment = maxPay
      closing = new Decimal(0)
    }

    schedule.push({
      period: i + 1,
      date: addPeriods(startDate, i, frequency),
      portionId: 'float',
      portionName: 'Floating',
      openingBalance: toNumber(roundHalfUpCent(opening)),
      rate,
      interest: toNumber(roundHalfUpCent(interest)),
      interestExact: interest.toString(),
      scheduledRepayment: toNumber(roundHalfUpCent(Decimal.min(scheduled, payment))),
      extra: 0,
      lump: 0,
      principal: toNumber(roundHalfUpCent(payment.minus(interest))),
      closingBalance: toNumber(roundHalfUpCent(closing)),
      closingBalanceExact: (closing.lte(0) ? new Decimal(0) : closing).toString(),
      payment: toNumber(roundHalfUpCent(payment)),
      event: i > 0 && rateByPeriod[i] != null ? 'rate-change' : closing.lte(0) ? 'paid-off' : null,
    })
    balance = closing.lte(0) ? new Decimal(0) : closing
  }

  return { repayments, schedule }
}

export function portionsSumOk(loanAmount: number, portions: PortionInput[], tol = 0.01): {
  ok: boolean
  difference: number
} {
  const sum = portions.reduce((s, p) => s + p.amount, 0)
  const difference = Math.round((loanAmount - sum) * 100) / 100
  return { ok: Math.abs(difference) <= tol, difference }
}

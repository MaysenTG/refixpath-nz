import { describe, expect, it } from 'vitest'
import { paymentExact, scheduledPayment } from './payment'
import { Decimal, roundUpToCent } from './money'
import {
  simulateFloatingSteps,
  simulateSimpleLoan,
  simulateStrategy,
} from './simulate'
import { DEFAULT_TERM_RATES } from './defaults'
import type { RatePath, StrategyDefinition, TermRates } from './types'

const rates: TermRates = { ...DEFAULT_TERM_RATES }

function expectMoney(actual: number, expected: number, tol = 0.01) {
  // Compare at cent resolution so float noise at the $0.01 boundary still passes.
  const diff = Math.abs(Math.round(actual * 100) - Math.round(expected * 100)) / 100
  expect(diff).toBeLessThanOrEqual(tol)
}

describe('§12.1 CCCFA-style annuity check', () => {
  it('matches $5,000 at 12% for 24 months', () => {
    const exact = paymentExact(5000, 0.12, 24, 'monthly')
    expect(exact.toNumber()).toBeCloseTo(235.367361, 5)
    expect(roundUpToCent(exact).toNumber()).toBe(235.37)

    const result = simulateSimpleLoan({
      principal: 5000,
      annualRate: 0.12,
      periods: 24,
      frequency: 'monthly',
    })
    expect(result.scheduled).toBe(235.37)
    expectMoney(result.lastPayment, 235.3)
    expectMoney(result.totalInterest, 648.81)
    expect(result.periods).toBe(24)
  })
})

describe('§12.2 Headline 30-year table loan', () => {
  it('monthly $500,000 at 4.99%', () => {
    const exact = paymentExact(500_000, 0.0499, 360, 'monthly')
    expect(exact.toNumber()).toBeCloseTo(2681.053159, 5)
    expect(scheduledPayment(500_000, 0.0499, 360, 'monthly').toNumber()).toBe(2681.06)

    const result = simulateSimpleLoan({
      principal: 500_000,
      annualRate: 0.0499,
      periods: 360,
      frequency: 'monthly',
    })
    expect(result.scheduled).toBe(2681.06)
    expectMoney(result.interestInPeriods(1, 12), 24782.5)
    expectMoney(result.balanceAfter(12), 492609.78)
    expectMoney(result.totalInterest, 465175.92)
    expectMoney(result.scheduled * result.periods - 500_000 + (result.lastPayment - result.scheduled), 465175.92, 1)
    // Total repaid = principal + interest
    const totalRepaid = result.schedule.reduce((s, r) => s + r.payment, 0)
    expectMoney(totalRepaid, 965175.92)
    expectMoney(result.lastPayment, 2675.38)
    expect(result.periods).toBe(360)
  })

  it('true fortnightly and weekly', () => {
    const fortn = simulateSimpleLoan({
      principal: 500_000,
      annualRate: 0.0499,
      periods: 780,
      frequency: 'fortnightly',
    })
    expect(fortn.scheduled).toBe(1236.82)
    expectMoney(fortn.totalInterest, 464705.19)

    const week = simulateSimpleLoan({
      principal: 500_000,
      annualRate: 0.0499,
      periods: 1560,
      frequency: 'weekly',
    })
    expect(week.scheduled).toBe(618.28)
    expectMoney(week.totalInterest, 464509.64)
  })
})

describe('§12.3 KiwiSwitch $600,000 example', () => {
  it('matches published about-$3,217 and true frequencies', () => {
    expect(scheduledPayment(600_000, 0.0499, 360, 'monthly').toNumber()).toBe(3217.27)
    expect(scheduledPayment(600_000, 0.0499, 780, 'fortnightly').toNumber()).toBe(1484.18)
    expect(scheduledPayment(600_000, 0.0499, 1560, 'weekly').toNumber()).toBe(741.94)
  })
})

describe('§12.4 Half-the-monthly paid fortnightly (educational)', () => {
  it('pays off sooner with lower interest', () => {
    const half = 2681.06 / 2
    expect(half).toBeCloseTo(1340.53, 2)

    const result = simulateSimpleLoan({
      principal: 500_000,
      annualRate: 0.0499,
      periods: 780,
      frequency: 'fortnightly',
      repaymentOverride: 1340.53,
    })
    expect(result.periods).toBe(657)
    expectMoney(result.totalInterest, 379692.97)
    expectMoney(465175.92 - result.totalInterest, 85482.95)
  })
})

describe('§12.5 A single refix (rate rise after one year)', () => {
  it('recalculates at month 13', () => {
    const result = simulateSimpleLoan({
      principal: 550_000,
      annualRate: 0.0499,
      periods: 324,
      frequency: 'monthly',
      rateChanges: { 12: 0.0549 },
    })
    expect(result.scheduled).toBe(3093.45)
    expectMoney(result.interestInPeriods(1, 12), 27220.6)
    expectMoney(result.balanceAfter(12), 540099.2)
    expect(result.schedule[12]!.scheduledRepayment).toBe(3254.32)
    expectMoney(result.totalInterest, 502464.71)

    const constant = simulateSimpleLoan({
      principal: 550_000,
      annualRate: 0.0549,
      periods: 324,
      frequency: 'monthly',
    })
    expect(constant.scheduled).toBe(3258.91)
    expectMoney(constant.totalInterest, 505879.85)
  })
})

function strategyA(): StrategyDefinition {
  return {
    id: 'A',
    name: 'All 1-year',
    portions: [
      {
        id: 'a1',
        name: '1y',
        amount: 600_000,
        type: 'fixed',
        fixedTerm: '1y',
        rate: 0.0499,
        rollTo: '1y',
      },
    ],
  }
}

function strategyB(): StrategyDefinition {
  return {
    id: 'B',
    name: 'All 3-year',
    portions: [
      {
        id: 'b1',
        name: '3y',
        amount: 600_000,
        type: 'fixed',
        fixedTerm: '3y',
        rate: 0.0549,
        rollTo: '3y',
      },
    ],
  }
}

function strategyC(): StrategyDefinition {
  return {
    id: 'C',
    name: '50/50',
    portions: [
      {
        id: 'c1',
        name: '1y half',
        amount: 300_000,
        type: 'fixed',
        fixedTerm: '1y',
        rate: 0.0499,
        rollTo: '1y',
      },
      {
        id: 'c2',
        name: '3y half',
        amount: 300_000,
        type: 'fixed',
        fixedTerm: '3y',
        rate: 0.0549,
        rollTo: '3y',
      },
    ],
  }
}

function baseLoan(path: RatePath) {
  return {
    amount: 600_000,
    termYears: 30,
    termMonths: 0,
    startDate: '2026-12-07',
    frequency: 'monthly' as const,
    termRates: rates,
    path,
    horizonYears: 5,
  }
}

describe('§12.6 Core product test — three strategies, three paths', () => {
  it('starting repayments', () => {
    const flat = baseLoan({ kind: 'flat' })
    const a = simulateStrategy(strategyA(), flat)
    const b = simulateStrategy(strategyB(), flat)
    const c = simulateStrategy(strategyC(), flat)
    expect(a.startingRepayment).toBe(3217.27)
    expect(b.startingRepayment).toBe(3402.98)
    expect(c.startingRepayment).toBe(3310.13)
  })

  it('Flat path metrics', () => {
    const loan = baseLoan({ kind: 'flat' })
    const a = simulateStrategy(strategyA(), loan)
    const b = simulateStrategy(strategyB(), loan)
    const c = simulateStrategy(strategyC(), loan)

    // A must not wobble the scheduled repayment on anniversary when rate unchanged
    const aRepays = a.repaymentSeries.slice(0, 60).map((r) => r.repayment)
    expect(new Set(aRepays).size).toBe(1)

    expectMoney(a.totalInterestHorizon, 143929.98)
    expect(a.repaymentMin).toBe(3217.27)
    expect(a.repaymentMax).toBe(3217.27)
    expectMoney(a.balanceAtHorizon, 550893.78)
    // Full-term without anniversary recalc wobble (spec §5.2.7). Spec table
    // 558214.44 matches a 1¢ wobble at year 7; correct no-wobble total is below.
    expectMoney(a.totalInterestFull, 558212.04)

    expectMoney(b.totalInterestHorizon, 158868.21)
    expect(b.repaymentMin).toBe(3402.98)
    expect(b.repaymentMax).toBe(3402.98)
    expectMoney(b.balanceAtHorizon, 554689.4)
    expectMoney(b.totalInterestFull, 625064.11)

    expectMoney(c.totalInterestHorizon, 151399.05)
    expect(c.repaymentMin).toBe(3310.13)
    expect(c.repaymentMax).toBe(3310.13)
    expectMoney(c.balanceAtHorizon, 552791.25)
    expectMoney(c.totalInterestFull, 591635.73)
  })

  it('Rising +0.25 pp / year', () => {
    const loan = baseLoan({ kind: 'rising', step: 0.0025 })
    const a = simulateStrategy(strategyA(), loan)
    const b = simulateStrategy(strategyB(), loan)
    const c = simulateStrategy(strategyC(), loan)

    // A's repayment path
    expect(a.repaymentSeries[0]!.repayment).toBe(3217.27)
    expect(a.repaymentSeries[12]!.repayment).toBe(3307.32)
    expect(a.repaymentSeries[24]!.repayment).toBe(3396.31)
    expect(a.repaymentSeries[36]!.repayment).toBe(3484.15)
    expect(a.repaymentSeries[48]!.repayment).toBe(3570.73)

    // B refixes at month 37
    expect(b.repaymentSeries[0]!.repayment).toBe(3402.98)
    expect(b.repaymentSeries[36]!.repayment).toBe(3670.16)

    expectMoney(a.totalInterestHorizon, 158436.6)
    expect(a.repaymentMin).toBe(3217.27)
    expect(a.repaymentMax).toBe(3570.73)
    expectMoney(a.balanceAtHorizon, 554727.24)
    expectMoney(a.totalInterestFull, 936853.07)

    expectMoney(b.totalInterestHorizon, 167476.04)
    expect(b.repaymentMin).toBe(3402.98)
    expect(b.repaymentMax).toBe(3670.16)
    expectMoney(b.balanceAtHorizon, 556884.92)
    expectMoney(b.totalInterestFull, 977336.75)

    expectMoney(c.totalInterestHorizon, 162956.28)
    expect(c.repaymentMin).toBe(3310.13)
    expect(c.repaymentMax).toBe(3620.45)
    expectMoney(c.balanceAtHorizon, 555805.8)
    expectMoney(c.totalInterestFull, 957092.75)
  })

  it('Falling −0.25 pp / year', () => {
    const loan = baseLoan({ kind: 'falling', step: 0.0025 })
    const a = simulateStrategy(strategyA(), loan)
    const b = simulateStrategy(strategyB(), loan)
    const c = simulateStrategy(strategyC(), loan)

    expect(a.repaymentSeries[0]!.repayment).toBe(3217.27)
    expect(a.repaymentSeries[12]!.repayment).toBe(3128.43)
    expect(a.repaymentSeries[24]!.repayment).toBe(3043.03)
    expect(a.repaymentSeries[36]!.repayment).toBe(2961.12)
    expect(a.repaymentSeries[48]!.repayment).toBe(2882.72)

    expect(b.repaymentSeries[36]!.repayment).toBe(3145.49)

    expectMoney(a.totalInterestHorizon, 129500.54)
    expect(a.repaymentMin).toBe(2882.72)
    expect(a.repaymentMax).toBe(3217.27)
    expectMoney(a.balanceAtHorizon, 546709.7)
    expectMoney(a.totalInterestFull, 267232.09)

    expectMoney(b.totalInterestHorizon, 150282.03)
    expect(b.repaymentMin).toBe(3145.49)
    expect(b.repaymentMax).toBe(3402.98)
    expectMoney(b.balanceAtHorizon, 552282.99)
    expectMoney(b.totalInterestFull, 343547.79)

    expectMoney(c.totalInterestHorizon, 139891.25)
    expect(c.repaymentMin).toBe(3014.11)
    expect(c.repaymentMax).toBe(3310.13)
    expectMoney(c.balanceAtHorizon, 549496.01)
    expectMoney(c.totalInterestFull, 305389.71)
  })
})

describe('§12.7 Longer fix can win on a steep rise', () => {
  it('Rising +1.00 pp / year', () => {
    const loan = baseLoan({ kind: 'rising', step: 0.01 })
    const a = simulateStrategy(strategyA(), loan)
    const b = simulateStrategy(strategyB(), loan)

    expect(a.repaymentSeries[0]!.repayment).toBe(3217.27)
    expect(a.repaymentSeries[12]!.repayment).toBe(3584.44)
    expect(a.repaymentSeries[24]!.repayment).toBe(3960.42)
    expect(a.repaymentSeries[36]!.repayment).toBe(4343.34)
    expect(a.repaymentSeries[48]!.repayment).toBe(4731.56)

    expect(b.repaymentSeries[36]!.repayment).toBe(4524.06)

    expectMoney(a.totalInterestHorizon, 202324.56)
    expect(a.repaymentMin).toBe(3217.27)
    expect(a.repaymentMax).toBe(4731.56)
    expectMoney(a.balanceAtHorizon, 564280.2)

    expectMoney(b.totalInterestHorizon, 193391.67)
    expect(b.repaymentMin).toBe(3402.98)
    expect(b.repaymentMax).toBe(4524.06)
    expectMoney(b.balanceAtHorizon, 562306.95)
  })

  it('Custom path check', () => {
    const custom: RatePath = {
      kind: 'custom',
      customGrid: {
        0: { '1y': 0.0499, '3y': 0.0549 },
        1: { '1y': 0.065, '3y': 0.0549 },
        2: { '1y': 0.07, '3y': 0.0549 },
        3: { '1y': 0.07, '3y': 0.07 },
        4: { '1y': 0.065, '3y': 0.07 },
        5: { '1y': 0.065, '3y': 0.07 },
        6: { '1y': 0.065, '3y': 0.065 },
      },
    }
    const loan = baseLoan(custom)
    const a = simulateStrategy(strategyA(), loan)
    const b = simulateStrategy(strategyB(), loan)

    expectMoney(a.totalInterestHorizon, 185533.84)
    expect(a.repaymentMin).toBe(3217.27)
    expect(a.repaymentMax).toBe(3968.94)
    expectMoney(a.balanceAtHorizon, 560883.4)

    expectMoney(b.totalInterestHorizon, 176216.65)
    expect(b.repaymentMin).toBe(3402.98)
    expect(b.repaymentMax).toBe(3950.22)
    expectMoney(b.balanceAtHorizon, 558904.09)
  })
})

describe('§12.8 Lump sum, extra, zero rate, keep-higher, floating steps', () => {
  it('lump sum of $20,000 at month 13', () => {
    const result = simulateSimpleLoan({
      principal: 500_000,
      annualRate: 0.0499,
      periods: 360,
      frequency: 'monthly',
      lumpSums: [{ periodIndex: 12, amount: 20_000 }],
    })
    expectMoney(result.balanceAfter(12), 492609.78)
    // After month 13 with lump: closing 471,977.15
    expectMoney(result.balanceAfter(13), 471977.15)
    expect(result.periods).toBe(331)
    expectMoney(result.totalInterest, 405689.4)
    expectMoney(465175.92 - result.totalInterest, 59486.52)
  })

  it('extra $100 per month', () => {
    const result = simulateSimpleLoan({
      principal: 500_000,
      annualRate: 0.0499,
      periods: 360,
      frequency: 'monthly',
      extraPerPeriod: 100,
    })
    expect(result.periods).toBe(332)
    expectMoney(result.totalInterest, 422710.95)
    expectMoney(465175.92 - result.totalInterest, 42464.97)
  })

  it('zero rate', () => {
    const result = simulateSimpleLoan({
      principal: 120_000,
      annualRate: 0,
      periods: 24,
      frequency: 'monthly',
    })
    expect(result.scheduled).toBe(5000)
    expect(result.totalInterest).toBe(0)
    expect(result.periods).toBe(24)
  })

  it('keep the higher repayment after a cut', () => {
    const recalc = simulateSimpleLoan({
      principal: 550_000,
      annualRate: 0.0549,
      periods: 324,
      frequency: 'monthly',
      rateChanges: { 12: 0.0499 },
      keepHigherRepayment: false,
    })
    expect(recalc.scheduled).toBe(3258.91)
    expect(recalc.schedule[12]!.scheduledRepayment).toBe(3097.81)
    expect(recalc.periods).toBe(324)
    expectMoney(recalc.totalInterest, 455621.38)

    const keep = simulateSimpleLoan({
      principal: 550_000,
      annualRate: 0.0549,
      periods: 324,
      frequency: 'monthly',
      rateChanges: { 12: 0.0499 },
      keepHigherRepayment: true,
    })
    expect(keep.schedule[12]!.scheduledRepayment).toBe(3258.91)
    expect(keep.periods).toBe(295)
    expectMoney(keep.totalInterest, 409212.62)
    expectMoney(recalc.totalInterest - keep.totalInterest, 46408.76)
  })

  it('floating steps every 6 months', () => {
    const { repayments } = simulateFloatingSteps({
      principal: 50_000,
      periods: 360,
      frequency: 'monthly',
      rateByPeriod: {
        0: 0.0629,
        6: 0.0654,
        12: 0.0679,
        18: 0.0704,
      },
    })
    expect(repayments[0]).toBe(309.17)
    expect(repayments[1]).toBe(317.27)
    expect(repayments[2]).toBe(325.38)
    expect(repayments[3]).toBe(333.48)
  })
})

describe('rounding helpers', () => {
  it('rounds 2681.053159 up to 2681.06', () => {
    expect(roundUpToCent(new Decimal('2681.053159')).toNumber()).toBe(2681.06)
  })
  it('keeps exact cents', () => {
    expect(roundUpToCent(235.37).toNumber()).toBe(235.37)
  })
})

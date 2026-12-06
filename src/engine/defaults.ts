import type { LoanInput, TermRates } from './types'
import { todayIso } from './dates'

/** Snapshot dated 7 December 2026 — Westpac advertised rates (see docs/spec.md §10). */
export const RATE_SNAPSHOT_DATE = '2026-12-07'

export const DEFAULT_TERM_RATES: TermRates = {
  floating: 0.0639,
  '6m': 0.0489,
  '1y': 0.0499,
  '18m': 0.0519,
  '2y': 0.0535,
  '3y': 0.0549,
  '4y': 0.0555,
  '5y': 0.0559,
}

export const RATE_SNAPSHOT_CAPTION =
  'Illustrative advertised owner-occupier rates as at 7 December 2026, not a live feed and not an offer. Special rates usually need at least 20% equity and other conditions. Always confirm with the lender. Type the rate your bank has actually quoted.'

/** Worked example from §12.6 — default empty-state loan. */
export function exampleLoan(): LoanInput {
  return {
    amount: 600_000,
    termYears: 30,
    termMonths: 0,
    startDate: RATE_SNAPSHOT_DATE,
    frequency: 'monthly',
    currentRepayment: null,
    portions: [
      {
        id: 'p1',
        name: '1-year portion',
        amount: 300_000,
        type: 'fixed',
        fixedTerm: '1y',
        rate: 0.0499,
        rollTo: '1y',
      },
      {
        id: 'p2',
        name: '3-year portion',
        amount: 300_000,
        type: 'fixed',
        fixedTerm: '3y',
        rate: 0.0549,
        rollTo: '3y',
      },
    ],
    termRates: { ...DEFAULT_TERM_RATES },
    path: { kind: 'rising', step: 0.0025 },
    extras: { amount: 0, target: 'first-floating' },
    lumpSums: [],
    keepHigherRepayment: false,
    recalculateAfterLump: false,
    spillLeftover: false,
    horizonYears: 5,
  }
}

/** Default for Simple mode — one rate for the whole term, like a bank calculator. */
export function simpleLoan(): LoanInput {
  return {
    amount: 500_000,
    termYears: 30,
    termMonths: 0,
    startDate: todayIso(),
    frequency: 'monthly',
    currentRepayment: null,
    portions: [
      {
        id: 'p1',
        name: 'Loan',
        amount: 500_000,
        type: 'fixed',
        fixedTerm: '1y',
        rate: DEFAULT_TERM_RATES['1y'],
        rollTo: '1y',
      },
    ],
    termRates: { ...DEFAULT_TERM_RATES },
    path: { kind: 'flat', step: 0.0025 },
    extras: { amount: 0, target: 'p1' },
    lumpSums: [],
    keepHigherRepayment: false,
    recalculateAfterLump: false,
    spillLeftover: false,
    horizonYears: 5,
  }
}

export function blankLoan(): LoanInput {
  return simpleLoan()
}

/** Collapse any loan shape into a single-rate simple loan. */
export function toSimpleLoan(loan: LoanInput): LoanInput {
  const rate =
    loan.portions[0]?.rate ??
    loan.termRates['1y'] ??
    DEFAULT_TERM_RATES['1y']
  return {
    ...loan,
    portions: [
      {
        id: 'p1',
        name: 'Loan',
        amount: loan.amount,
        type: 'fixed',
        fixedTerm: '1y',
        rate,
        rollTo: '1y',
      },
    ],
    path: { kind: 'flat', step: loan.path.step ?? 0.0025 },
    extras: {
      amount: loan.extras?.amount ?? 0,
      target: 'p1',
    },
    lumpSums: [],
    keepHigherRepayment: false,
  }
}

export const DISCLAIMER_SHORT =
  'Not financial advice. Estimates only — banks usually calculate interest daily, so schedules can differ by a few dollars.'

export const DISCLAIMER_FULL = `Not financial advice. RefixPath NZ is a calculator for exploring numbers. It is not financial advice under the Financial Markets Conduct Act 2013, and it is not a quote or an offer of credit. It is not a Financial Advice Provider.

Results are estimates. New Zealand banks usually calculate interest daily (typically balance × rate ÷ 365) and charge it monthly, and they may round differently, so a bank schedule can differ by a few dollars. Fees, low-equity margins, insurance and taxes are not included. Fixed portions often limit extra repayments; leaving a fixed rate early can trigger a break fee — this tool does not estimate those.

The rate paths are stories you choose, not forecasts. Advertised rates shown as defaults were a snapshot dated 7 December 2026 and may already be out of date; type the rate your lender has quoted. Confirm every figure with your bank or a licensed financial adviser before you decide.`

export const ROUNDING_NOTE =
  'Scheduled repayments are rounded up to the next cent so the loan still clears on term. Interest in the engine is kept at full precision; displayed figures are half-up to the cent. The last repayment of each portion is reduced so the closing balance is exactly $0.00.'

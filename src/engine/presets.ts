import type { PortionInput, StrategyDefinition, TermRates } from './types'

let seq = 0
function uid(prefix: string): string {
  seq += 1
  return `${prefix}-${seq}`
}

/** Split amount into N parts; leftover cents go to the first portion. */
export function splitAmount(total: number, parts: number): number[] {
  if (parts <= 0) return []
  const cents = Math.round(total * 100)
  const base = Math.floor(cents / parts)
  const rem = cents - base * parts
  const out: number[] = []
  for (let i = 0; i < parts; i++) {
    out.push((base + (i === 0 ? rem : 0)) / 100)
  }
  return out
}

export function strategyAllTerm(
  id: string,
  name: string,
  loanAmount: number,
  term: '1y' | '2y' | '3y' | '4y' | '5y' | '6m' | '18m',
  rates: TermRates,
): StrategyDefinition {
  return {
    id,
    name,
    portions: [
      {
        id: uid('p'),
        name: `${name} portion`,
        amount: loanAmount,
        type: 'fixed',
        fixedTerm: term,
        rate: rates[term],
        rollTo: term,
      },
    ],
  }
}

export function strategy5050(
  id: string,
  loanAmount: number,
  rates: TermRates,
): StrategyDefinition {
  const [a, b] = splitAmount(loanAmount, 2)
  return {
    id,
    name: '50/50 1-year + 3-year',
    portions: [
      {
        id: uid('p'),
        name: '1-year half',
        amount: a!,
        type: 'fixed',
        fixedTerm: '1y',
        rate: rates['1y'],
        rollTo: '1y',
      },
      {
        id: uid('p'),
        name: '3-year half',
        amount: b!,
        type: 'fixed',
        fixedTerm: '3y',
        rate: rates['3y'],
        rollTo: '3y',
      },
    ],
  }
}

export function strategyFromPortions(
  id: string,
  name: string,
  portions: PortionInput[],
  opts?: { preserveIds?: boolean },
): StrategyDefinition {
  return {
    id,
    name,
    portions: portions.map((p) => ({
      ...p,
      id: opts?.preserveIds ? p.id : uid('p'),
    })),
  }
}

export function defaultStrategies(
  loanAmount: number,
  rates: TermRates,
  yourPortions: PortionInput[],
): StrategyDefinition[] {
  return [
    strategyAllTerm('all-1y', 'All 1-year', loanAmount, '1y', rates),
    strategyAllTerm('all-2y', 'All 2-year', loanAmount, '2y', rates),
    strategyAllTerm('all-3y', 'All 3-year', loanAmount, '3y', rates),
    // Keep portion ids so loan lump sums still match Your structure.
    strategyFromPortions('yours', 'Your structure', yourPortions, { preserveIds: true }),
  ]
}

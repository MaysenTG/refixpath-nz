import type { StrategyResult } from './types'
import { DISCLAIMER_SHORT } from './defaults'
import { formatMoneyPlain, formatRate } from './format'

export function buildCsvExport(opts: {
  pathName: string
  horizonYears: number
  frequency: string
  strategies: StrategyResult[]
}): string {
  const { pathName, horizonYears, frequency, strategies } = opts
  const lines: string[] = []

  lines.push(`# RefixPath NZ export — Estimate only. ${DISCLAIMER_SHORT.replace(/\n/g, ' ')}`)
  lines.push(`# Path: ${pathName}; Horizon: ${horizonYears} years; Frequency: ${frequency}`)
  lines.push('')
  lines.push('## Comparison summary')
  lines.push(
    [
      'Strategy',
      'Starting repayment',
      'Repayment min (horizon)',
      'Repayment max (horizon)',
      `Interest over ${horizonYears}y`,
      `Balance at ${horizonYears}y`,
      'Interest over full term',
      'Payoff date',
      'Periods',
    ].join(','),
  )

  for (const s of strategies) {
    lines.push(
      [
        csvEscape(s.name),
        s.startingRepayment.toFixed(2),
        s.repaymentMin.toFixed(2),
        s.repaymentMax.toFixed(2),
        s.totalInterestHorizon.toFixed(2),
        s.balanceAtHorizon.toFixed(2),
        s.totalInterestFull.toFixed(2),
        s.payoffDate ?? '',
        String(s.periods),
      ].join(','),
    )
  }

  lines.push('')
  lines.push('## Amortisation schedule')
  lines.push(
    [
      'Strategy',
      'Period',
      'Date',
      'Portion',
      'Opening',
      'Rate',
      'Interest',
      'Scheduled',
      'Extra',
      'Lump',
      'Principal',
      'Closing',
      'Event',
    ].join(','),
  )

  for (const s of strategies) {
    for (const row of s.schedule) {
      lines.push(
        [
          csvEscape(s.name),
          String(row.period),
          row.date,
          csvEscape(row.portionName),
          row.openingBalance.toFixed(2),
          formatRate(row.rate),
          row.interest.toFixed(2),
          row.scheduledRepayment.toFixed(2),
          row.extra.toFixed(2),
          row.lump.toFixed(2),
          row.principal.toFixed(2),
          row.closingBalance.toFixed(2),
          row.event ?? '',
        ].join(','),
      )
    }
  }

  void formatMoneyPlain
  return lines.join('\n')
}

function csvEscape(value: string): string {
  if (/[",\n]/.test(value)) return `"${value.replace(/"/g, '""')}"`
  return value
}

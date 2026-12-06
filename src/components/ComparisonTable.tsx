import type { StrategyResult } from '../engine'
import { formatMoney, formatNzDate, formatTerm, periodsToYearsMonths } from '../engine'
import type { Frequency } from '../engine'

interface Props {
  results: StrategyResult[]
  horizonYears: number
  frequency: Frequency
}

export function ComparisonTable({ results, horizonYears, frequency }: Props) {
  if (results.length === 0) return null

  const lowestInterest = Math.min(...results.map((r) => r.totalInterestHorizon))
  const lowestPeak = Math.min(...results.map((r) => r.repaymentMax))

  return (
    <div className="table-wrap" role="region" aria-label="Strategy comparison">
      <table>
        <caption className="sr-only">
          Side-by-side comparison of mortgage strategies. Estimate only.
        </caption>
        <thead>
          <tr>
            <th scope="col">Strategy</th>
            <th scope="col">Starting repayment</th>
            <th scope="col">Repayment range ({horizonYears}y)</th>
            <th scope="col">Interest over {horizonYears}y</th>
            <th scope="col">Balance at {horizonYears}y</th>
            <th scope="col">Interest over full term</th>
            <th scope="col">Paid off</th>
          </tr>
        </thead>
        <tbody>
          {results.map((r) => {
            const isLowestInterest = r.totalInterestHorizon === lowestInterest
            const isLowestPeak = r.repaymentMax === lowestPeak
            const termLeft = periodsToYearsMonths(r.periods, frequency)
            const payoff = r.payoffDate
              ? formatNzDate(r.payoffDate)
              : r.leftoverBalance > 0
                ? `Leftover ${formatMoney(r.leftoverBalance)}`
                : formatTerm(termLeft.years, termLeft.months)
            return (
              <tr key={r.id}>
                <th scope="row">{r.name}</th>
                <td>{formatMoney(r.startingRepayment)}</td>
                <td>
                  {formatMoney(r.repaymentMin)} – {formatMoney(r.repaymentMax)}
                  {isLowestPeak && (
                    <span className="badge badge-peak" title="Lowest peak repayment">
                      lowest peak repayment
                    </span>
                  )}
                </td>
                <td className={isLowestInterest ? 'hl-interest' : undefined}>
                  {formatMoney(r.totalInterestHorizon)}
                  {isLowestInterest && (
                    <span className="badge badge-ok" title="Lowest horizon interest">
                      lowest interest
                    </span>
                  )}
                </td>
                <td>{formatMoney(r.balanceAtHorizon)}</td>
                <td>{formatMoney(r.totalInterestFull)}</td>
                <td>{payoff}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

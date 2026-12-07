import type { StrategyResult } from '../engine'
import { formatMoney, formatNzDate, formatTerm, periodsToYearsMonths } from '../engine'
import type { Frequency } from '../engine'

interface Props {
  results: StrategyResult[]
  horizonYears: number
  frequency: Frequency
  blocked?: boolean
}

function payoffLabel(r: StrategyResult, frequency: Frequency): string {
  if (r.payoffDate) return formatNzDate(r.payoffDate)
  if (r.leftoverBalance > 0) return `Leftover ${formatMoney(r.leftoverBalance)}`
  const termLeft = periodsToYearsMonths(r.periods, frequency)
  return formatTerm(termLeft.years, termLeft.months)
}

export function ComparisonTable({ results, horizonYears, frequency, blocked }: Props) {
  if (results.length === 0) {
    return (
      <p className="empty-state" role="status">
        {blocked
          ? 'Comparison is waiting on valid inputs. Make portions sum to the loan amount (within $0.01), then the table will fill in.'
          : 'No strategies to compare yet. Add or refresh strategies from your loan structure.'}
      </p>
    )
  }

  const lowestInterest = Math.min(...results.map((r) => r.totalInterestHorizon))
  const lowestPeak = Math.min(...results.map((r) => r.repaymentMax))

  return (
    <>
      <div className="compare-cards" aria-label="Strategy comparison">
        {results.map((r) => {
          const isLowestInterest = r.totalInterestHorizon === lowestInterest
          const isLowestPeak = r.repaymentMax === lowestPeak
          return (
            <article
              key={r.id}
              className={`compare-card${isLowestInterest ? ' compare-card--interest' : ''}${isLowestPeak ? ' compare-card--peak' : ''}`}
            >
              <header className="compare-card__head">
                <h3>{r.name}</h3>
                <div className="compare-card__badges">
                  {isLowestInterest && (
                    <span className="badge badge-ok">lowest interest</span>
                  )}
                  {isLowestPeak && (
                    <span className="badge badge-peak">lowest peak repayment</span>
                  )}
                </div>
              </header>
              <dl className="compare-card__stats">
                <div>
                  <dt>Starting repayment</dt>
                  <dd>{formatMoney(r.startingRepayment)}</dd>
                </div>
                <div>
                  <dt>Repayment range ({horizonYears}y)</dt>
                  <dd>
                    {formatMoney(r.repaymentMin)} – {formatMoney(r.repaymentMax)}
                  </dd>
                </div>
                <div className={isLowestInterest ? 'hl-interest' : undefined}>
                  <dt>Interest over {horizonYears}y</dt>
                  <dd>{formatMoney(r.totalInterestHorizon)}</dd>
                </div>
                <div>
                  <dt>Balance at {horizonYears}y</dt>
                  <dd>{formatMoney(r.balanceAtHorizon)}</dd>
                </div>
                <div>
                  <dt>Interest over full term</dt>
                  <dd>{formatMoney(r.totalInterestFull)}</dd>
                </div>
                <div>
                  <dt>Paid off</dt>
                  <dd>{payoffLabel(r, frequency)}</dd>
                </div>
              </dl>
            </article>
          )
        })}
      </div>

      <p className="table-scroll-hint">Swipe sideways to see every column.</p>
      <div className="table-wrap compare-table" role="region" aria-label="Strategy comparison table">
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
              return (
                <tr key={r.id}>
                  <th scope="row">
                    <span className="compare-name">{r.name}</span>
                    {(isLowestInterest || isLowestPeak) && (
                      <span className="compare-card__badges">
                        {isLowestInterest && (
                          <span className="badge badge-ok">lowest interest</span>
                        )}
                        {isLowestPeak && (
                          <span className="badge badge-peak">lowest peak</span>
                        )}
                      </span>
                    )}
                  </th>
                  <td>{formatMoney(r.startingRepayment)}</td>
                  <td>
                    {formatMoney(r.repaymentMin)} – {formatMoney(r.repaymentMax)}
                  </td>
                  <td className={isLowestInterest ? 'hl-interest' : undefined}>
                    {formatMoney(r.totalInterestHorizon)}
                  </td>
                  <td>{formatMoney(r.balanceAtHorizon)}</td>
                  <td>{formatMoney(r.totalInterestFull)}</td>
                  <td>{payoffLabel(r, frequency)}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </>
  )
}

import { useMemo } from 'react'
import {
  DISCLAIMER_SHORT,
  formatMoney,
  formatNzDate,
  formatRate,
  formatTerm,
  parseMoneyInput,
  parseRateInput,
  periodsToYearsMonths,
  remainingPeriods,
  simulateSimpleLoan,
  type Frequency,
  type LoanInput,
} from '../engine'

interface Props {
  loan: LoanInput
  onChange: (patch: Partial<LoanInput>) => void
  onOpenAdvanced: () => void
}

export function SimpleCalculator({ loan, onChange, onOpenAdvanced }: Props) {
  const rate = loan.portions[0]?.rate ?? 0.0499
  const extra = loan.extras?.amount ?? 0

  const termOk =
    loan.termYears * 12 + loan.termMonths >= 1 &&
    loan.termYears * 12 + loan.termMonths <= 40 * 12
  const rateOk = rate >= 0 && rate <= 0.2

  const result = useMemo(() => {
    if (!termOk || !rateOk || loan.amount <= 0) return null
    const periods = remainingPeriods(loan.termYears, loan.termMonths, loan.frequency)
    return simulateSimpleLoan({
      principal: loan.amount,
      annualRate: rate,
      periods,
      frequency: loan.frequency,
      startDate: loan.startDate,
      extraPerPeriod: extra > 0 ? extra : 0,
    })
  }, [loan.amount, loan.termYears, loan.termMonths, loan.frequency, loan.startDate, rate, extra, termOk, rateOk])

  function setRate(next: number) {
    const portion = loan.portions[0] ?? {
      id: 'p1',
      name: 'Loan',
      amount: loan.amount,
      type: 'fixed' as const,
      fixedTerm: '1y' as const,
      rate: next,
      rollTo: '1y' as const,
    }
    onChange({
      portions: [{ ...portion, amount: loan.amount, rate: next }],
      path: { kind: 'flat', step: loan.path.step ?? 0.0025 },
    })
  }

  function setAmount(amount: number) {
    const portion = loan.portions[0]
    onChange({
      amount,
      portions: portion
        ? [{ ...portion, amount }]
        : [
            {
              id: 'p1',
              name: 'Loan',
              amount,
              type: 'fixed',
              fixedTerm: '1y',
              rate,
              rollTo: '1y',
            },
          ],
    })
  }

  function setExtra(amount: number) {
    onChange({
      extras: { amount, target: loan.portions[0]?.id ?? 'p1' },
    })
  }

  const payoff = result
    ? periodsToYearsMonths(result.periods, loan.frequency)
    : null

  return (
    <div className="simple-layout">
      <section className="panel simple-inputs" aria-label="Loan inputs">
        <h2>Your loan</h2>
        <p className="panel-lead">
          Same idea as a bank calculator: one rate held for the whole term.
        </p>

        <div className="field-grid">
          <div className="field">
            <label htmlFor="simple-amount">Loan amount</label>
            <input
              id="simple-amount"
              inputMode="decimal"
              value={loan.amount}
              onChange={(e) => {
                const n = parseMoneyInput(e.target.value)
                if (n != null) setAmount(n)
              }}
            />
          </div>
          <div className="field">
            <label htmlFor="simple-rate">Interest rate (% p.a.)</label>
            <input
              id="simple-rate"
              inputMode="decimal"
              value={(rate * 100).toFixed(2)}
              onChange={(e) => {
                const n = parseRateInput(e.target.value)
                if (n != null) setRate(n)
              }}
              aria-describedby={!rateOk ? 'simple-rate-error' : undefined}
            />
            {!rateOk && (
              <p id="simple-rate-error" className="error-text" role="alert">
                Rate must be between 0% and 20%.
              </p>
            )}
          </div>
          <div className="field">
            <label htmlFor="simple-years">Term (years)</label>
            <input
              id="simple-years"
              type="number"
              min={0}
              max={40}
              value={loan.termYears}
              onChange={(e) => onChange({ termYears: Number(e.target.value) || 0 })}
            />
          </div>
          <div className="field">
            <label htmlFor="simple-months">Extra months</label>
            <input
              id="simple-months"
              type="number"
              min={0}
              max={11}
              value={loan.termMonths}
              onChange={(e) => onChange({ termMonths: Number(e.target.value) || 0 })}
            />
          </div>
        </div>
        <div className="field" style={{ marginTop: '0.7rem' }}>
          <label htmlFor="simple-extra">Extra per repayment (optional)</label>
          <input
            id="simple-extra"
            inputMode="decimal"
            value={extra || ''}
            placeholder="0"
            onChange={(e) => {
              if (e.target.value.trim() === '') {
                setExtra(0)
                return
              }
              const n = parseMoneyInput(e.target.value)
              if (n != null) setExtra(n)
            }}
          />
        </div>

        {!termOk && (
          <p className="error-text" role="alert">
            Term must be between 1 payment period and 40 years.
          </p>
        )}

        {(loan.frequency === 'fortnightly' || loan.frequency === 'weekly') && (
          <p className="aside-callout" role="note">
            Uses true {loan.frequency} repayments (
            {loan.frequency === 'fortnightly' ? '26' : '52'} a year), not half the monthly amount.
          </p>
        )}
      </section>

      <section className="panel simple-results" aria-label="Repayment results">
        <p className="estimate-label">Estimate only</p>
        <h2>Your repayment</h2>

        {result ? (
          <>
            <p className="simple-repay-hero">
              <span className="simple-repay-amount">{formatMoney(result.scheduled)}</span>
              <span className="simple-repay-freq">{frequencyLabel(loan.frequency)}</span>
            </p>
            {extra > 0 && (
              <p className="hint">
                Plus {formatMoney(extra)} extra each repayment → finishes sooner.
              </p>
            )}

            <dl className="simple-stats">
              <div>
                <dt>Total interest</dt>
                <dd>{formatMoney(result.totalInterest)}</dd>
              </div>
              <div>
                <dt>Total repaid</dt>
                <dd>{formatMoney(loan.amount + result.totalInterest)}</dd>
              </div>
              <div>
                <dt>Paid off in</dt>
                <dd>
                  {payoff ? formatTerm(payoff.years, payoff.months) : '—'}
                  {result.schedule.length > 0 && (
                    <span className="hint">
                      {' '}
                      ({formatNzDate(result.schedule[result.schedule.length - 1]!.date)})
                    </span>
                  )}
                </dd>
              </div>
              <div>
                <dt>Interest rate</dt>
                <dd>{formatRate(rate)} held for the full term</dd>
              </div>
            </dl>

            <p className="hint" style={{ marginTop: '0.85rem' }}>
              {DISCLAIMER_SHORT}
            </p>
          </>
        ) : (
          <p className="error-text" role="alert">
            Enter a valid loan amount, rate and term to see a repayment.
          </p>
        )}

        <div className="simple-advanced-cta">
          <p>
            Want to model splits, refixes, or rising and falling rates over time?
          </p>
          <button type="button" className="btn btn-primary" onClick={onOpenAdvanced}>
            Open advanced mode
          </button>
        </div>
      </section>
    </div>
  )
}

function frequencyLabel(frequency: Frequency): string {
  switch (frequency) {
    case 'weekly':
      return 'per week'
    case 'fortnightly':
      return 'per fortnight'
    case 'monthly':
      return 'per month'
  }
}

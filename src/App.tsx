import { useEffect, useMemo, useState } from 'react'
import './App.css'
import { AmortisationTable } from './components/AmortisationTable'
import { Charts } from './components/Charts'
import { ComparisonTable } from './components/ComparisonTable'
import { SimpleCalculator } from './components/SimpleCalculator'
import {
  DISCLAIMER_FULL,
  DISCLAIMER_SHORT,
  FIXED_TERMS,
  PRODUCT_LABELS,
  RATE_PRODUCTS,
  RATE_SNAPSHOT_CAPTION,
  ROUNDING_NOTE,
  buildCsvExport,
  blankLoan,
  decodeState,
  defaultStrategies,
  encodeState,
  exampleLoan,
  formatMoney,
  formatRate,
  parseMoneyInput,
  parseRateInput,
  portionsSumOk,
  previewRate,
  simpleLoan,
  simulateStrategy,
  strategy5050,
  strategyFromPortions,
  toSimpleLoan,
  type AppMode,
  type LoanInput,
  type LumpSum,
  type PathKind,
  type PortionInput,
  type RateProduct,
  type StrategyDefinition,
  type StrategyResult,
  type TermRates,
} from './engine'

function uid(prefix: string): string {
  return `${prefix}-${Math.random().toString(36).slice(2, 8)}`
}

function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false)
  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)')
    setReduced(mq.matches)
    const onChange = () => setReduced(mq.matches)
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [])
  return reduced
}

export default function App() {
  const reducedMotion = useReducedMotion()
  const [mode, setMode] = useState<AppMode>('simple')
  const [loan, setLoan] = useState<LoanInput>(() => simpleLoan())
  const [strategies, setStrategies] = useState<StrategyDefinition[]>(() =>
    defaultStrategies(simpleLoan().amount, simpleLoan().termRates, simpleLoan().portions),
  )
  const [toast, setToast] = useState<string | null>(null)
  const [ready, setReady] = useState(false)

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      const hash = window.location.hash
      if (hash && hash.length > 1) {
        const parsed = await decodeState(hash)
        if (!cancelled && parsed) {
          setLoan(parsed.loan)
          setStrategies(
            parsed.strategies.length > 0
              ? parsed.strategies
              : defaultStrategies(
                  parsed.loan.amount,
                  parsed.loan.termRates,
                  parsed.loan.portions,
                ),
          )
          const inferred: AppMode =
            parsed.mode ??
            (parsed.loan.portions.length > 1 || parsed.loan.path.kind !== 'flat'
              ? 'advanced'
              : 'simple')
          setMode(inferred)
          setReady(true)
          return
        }
        if (!cancelled) {
          setToast('That shared link looked corrupt, so a simple example loan was loaded instead.')
          setLoan(simpleLoan())
          setMode('simple')
        }
      }
      if (!cancelled) setReady(true)
    })()
    return () => {
      cancelled = true
    }
  }, [])

  const allocation = portionsSumOk(loan.amount, loan.portions)
  const termOk =
    loan.termYears * 12 + loan.termMonths >= 1 &&
    loan.termYears * 12 + loan.termMonths <= 40 * 12
  const ratesOk = loan.portions.every((p) => p.rate >= 0 && p.rate <= 0.2)
  const canCompare = allocation.ok && termOk && ratesOk && loan.portions.length > 0

  const results: StrategyResult[] = useMemo(() => {
    if (!ready || !canCompare || mode !== 'advanced') return []
    return strategies.slice(0, 4).map((s) =>
      simulateStrategy(s, {
        ...loan,
        portions: s.portions,
      }),
    )
  }, [loan, strategies, canCompare, ready, mode])

  useEffect(() => {
    if (!ready) return
    let cancelled = false
    ;(async () => {
      const encoded = await encodeState({
        v: 1,
        mode,
        loan,
        strategies,
        selectedStrategyIds: strategies.map((s) => s.id),
      })
      if (!cancelled) {
        const next = `#${encoded}`
        if (window.location.hash !== next) {
          history.replaceState(null, '', next)
        }
      }
    })()
    return () => {
      cancelled = true
    }
  }, [loan, strategies, ready, mode])

  function openAdvanced() {
    setLoan((prev) => {
      const next =
        prev.portions.length === 1 && prev.path.kind === 'flat'
          ? {
              ...prev,
              portions: prev.portions.map((p) => ({ ...p, amount: prev.amount })),
            }
          : prev
      setStrategies(defaultStrategies(next.amount, next.termRates, next.portions))
      return next
    })
    setMode('advanced')
  }

  function openSimple() {
    setLoan((prev) => toSimpleLoan(prev))
    setMode('simple')
  }

  function loadAdvancedExample() {
    const ex = exampleLoan()
    setLoan(ex)
    setStrategies(defaultStrategies(ex.amount, ex.termRates, ex.portions))
    setMode('advanced')
  }

  useEffect(() => {
    if (!toast) return
    const t = window.setTimeout(() => setToast(null), 4000)
    return () => window.clearTimeout(t)
  }, [toast])

  function updateLoan(patch: Partial<LoanInput>) {
    setLoan((prev) => ({ ...prev, ...patch }))
  }

  function updatePortion(id: string, patch: Partial<PortionInput>) {
    setLoan((prev) => ({
      ...prev,
      portions: prev.portions.map((p) => (p.id === id ? { ...p, ...patch } : p)),
    }))
  }

  function addPortion() {
    if (loan.portions.length >= 5) return
    const remaining = Math.max(0, Math.round((loan.amount - loan.portions.reduce((s, p) => s + p.amount, 0)) * 100) / 100)
    setLoan((prev) => ({
      ...prev,
      portions: [
        ...prev.portions,
        {
          id: uid('p'),
          name: `Portion ${prev.portions.length + 1}`,
          amount: remaining,
          type: 'fixed',
          fixedTerm: '1y',
          rate: prev.termRates['1y'],
          rollTo: '1y',
        },
      ],
    }))
  }

  function splitRemaining() {
    const sum = loan.portions.reduce((s, p) => s + p.amount, 0)
    const remaining = Math.round((loan.amount - sum) * 100) / 100
    if (remaining <= 0 || loan.portions.length === 0) return
    const last = loan.portions[loan.portions.length - 1]!
    updatePortion(last.id, { amount: Math.round((last.amount + remaining) * 100) / 100 })
  }

  function removePortion(id: string) {
    if (loan.portions.length <= 1) return
    setLoan((prev) => ({ ...prev, portions: prev.portions.filter((p) => p.id !== id) }))
  }

  function setTermRate(product: RateProduct, rate: number) {
    setLoan((prev) => ({
      ...prev,
      termRates: { ...prev.termRates, [product]: rate },
    }))
  }

  function syncStrategiesFromLoan() {
    setStrategies(
      defaultStrategies(loan.amount, loan.termRates, loan.portions),
    )
  }

  function add5050() {
    if (strategies.length >= 4) {
      setToast('You can compare up to four strategies. Remove one first.')
      return
    }
    setStrategies((prev) => [...prev, strategy5050(uid('s'), loan.amount, loan.termRates)])
  }

  function useStructure(strategy: StrategyDefinition) {
    setLoan((prev) => ({
      ...prev,
      portions: strategy.portions.map((p) => ({ ...p, id: uid('p') })),
      amount: strategy.portions.reduce((s, p) => s + p.amount, 0) || prev.amount,
    }))
    setToast(`Inputs updated to “${strategy.name}”.`)
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(window.location.href)
      setToast('Link copied. Share it to restore this scenario.')
    } catch {
      setToast('Could not copy automatically. Copy the address bar instead.')
    }
  }

  function exportCsv() {
    if (results.length === 0) return
    const csv = buildCsvExport({
      pathName: pathLabel(loan.path.kind, loan.path.step),
      horizonYears: loan.horizonYears ?? 5,
      frequency: loan.frequency,
      strategies: results,
    })
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'refixpath-nz-export.csv'
    a.click()
    URL.revokeObjectURL(url)
  }

  const preview =
    loan.path.kind === 'rising' || loan.path.kind === 'falling'
      ? previewRate(loan.path, loan.termRates, '1y', 1)
      : null

  return (
    <div className={`app-shell app-shell--${mode}`}>
      <header className="topbar">
        <div className="brand">
          <p className="brand-mark" aria-hidden="true">
            <span />
            <span />
            <span />
          </p>
          <div className="brand-copy">
            <h1 className="brand-name">RefixPath NZ</h1>
            <p className="brand-tag">
              {mode === 'simple'
                ? 'NZ mortgage repayment calculator: amount, rate and term.'
                : 'Split loans, refixes and rate paths over time.'}
            </p>
          </div>
        </div>
        <div
          className="mode-toggle"
          role="group"
          aria-label="Calculator mode"
        >
          <button
            type="button"
            aria-pressed={mode === 'simple'}
            onClick={openSimple}
          >
            Simple
          </button>
          <button
            type="button"
            aria-pressed={mode === 'advanced'}
            onClick={openAdvanced}
          >
            Advanced
          </button>
        </div>
        {mode === 'advanced' && (
          <nav className="mobile-jump" aria-label="On this page">
            <a href="#inputs">Loan inputs</a>
            <a href="#results">Results</a>
          </nav>
        )}
        <div className="topbar-actions">
          <div className="freq-toggle" role="group" aria-label="Repayment frequency">
            {([
              ['weekly', 'Weekly'],
              ['fortnightly', 'Fortnightly'],
              ['monthly', 'Monthly'],
            ] as const).map(([value, label]) => (
              <button
                key={value}
                type="button"
                aria-pressed={loan.frequency === value}
                onClick={() => updateLoan({ frequency: value })}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="topbar-buttons">
            <button type="button" className="btn" onClick={copyLink}>
              Copy link
            </button>
            {mode === 'advanced' && (
              <button
                type="button"
                className="btn"
                onClick={exportCsv}
                disabled={results.length === 0}
              >
                Export CSV
              </button>
            )}
          </div>
        </div>
      </header>

      <main id="main">
      {mode === 'simple' ? (
        <SimpleCalculator
          loan={loan}
          onChange={updateLoan}
          onOpenAdvanced={openAdvanced}
        />
      ) : (
        <>
      {(loan.frequency === 'fortnightly' || loan.frequency === 'weekly') && (
        <p className="aside-callout" role="note">
          A true {loan.frequency} repayment is the amount the bank would set for{' '}
          {loan.frequency === 'fortnightly' ? '26' : '52'} payments a year. Paying{' '}
          <em>half the monthly amount</em> each fortnight is a different choice: 26 halves
          equal 13 monthly repayments a year, so you pay an extra month every year and usually
          finish years sooner. This calculator uses true {loan.frequency} repayments.
        </p>
      )}

      <div className="layout">
        <section id="inputs" className="inputs-col" aria-label="Loan inputs" tabIndex={-1}>
          <div className="panel panel--sheet">
            <h2>Your loan</h2>
            <p className="panel-lead">
              Amounts in NZD. Start date labels the schedule and lump-sum dates.
            </p>
            <div className="field-grid">
              <div className="field">
                <label htmlFor="loan-amount">Loan amount</label>
                <input
                  id="loan-amount"
                  inputMode="decimal"
                  value={loan.amount}
                  onChange={(e) => {
                    const n = parseMoneyInput(e.target.value)
                    if (n != null) updateLoan({ amount: n })
                  }}
                />
              </div>
              <div className="field">
                <label htmlFor="start-date">Start date</label>
                <input
                  id="start-date"
                  type="date"
                  value={loan.startDate}
                  onChange={(e) => updateLoan({ startDate: e.target.value })}
                />
              </div>
              <div className="field">
                <label htmlFor="term-years">Remaining years</label>
                <input
                  id="term-years"
                  type="number"
                  min={0}
                  max={40}
                  value={loan.termYears}
                  onChange={(e) => updateLoan({ termYears: Number(e.target.value) || 0 })}
                />
              </div>
              <div className="field">
                <label htmlFor="term-months">Extra months</label>
                <input
                  id="term-months"
                  type="number"
                  min={0}
                  max={11}
                  value={loan.termMonths}
                  onChange={(e) => updateLoan({ termMonths: Number(e.target.value) || 0 })}
                />
              </div>
              <div className="field">
                <label htmlFor="current-repay">
                  Current regular repayment (optional)
                </label>
                <input
                  id="current-repay"
                  inputMode="decimal"
                  placeholder="Leave blank to use the minimum"
                  value={loan.currentRepayment ?? ''}
                  onChange={(e) => {
                    if (e.target.value.trim() === '') {
                      updateLoan({ currentRepayment: null })
                      return
                    }
                    const n = parseMoneyInput(e.target.value)
                    if (n != null) updateLoan({ currentRepayment: n })
                  }}
                />
              </div>
            </div>
            {!termOk && (
              <p className="error-text" id="term-error" role="alert">
                Remaining term must be between 1 payment period and 40 years.
              </p>
            )}
            <div className="empty-links">
              <button type="button" onClick={loadAdvancedExample}>
                Reset to path example
              </button>
              <button type="button" onClick={() => {
                const b = blankLoan()
                setLoan(b)
                setStrategies(defaultStrategies(b.amount, b.termRates, b.portions))
              }}>
                Start from a blank loan
              </button>
              <button type="button" onClick={openSimple}>
                Back to simple mode
              </button>
            </div>
          </div>

          <div className="panel panel--sheet">
            <h2>Portions</h2>
            <p className="panel-lead">
              Up to five splits. Fixed portions roll into the chosen term at each expiry.
            </p>
            <div className="portion-list">
              {loan.portions.map((p, idx) => (
                <PortionEditor
                  key={p.id}
                  portion={p}
                  index={idx}
                  termRates={loan.termRates}
                  onChange={(patch) => updatePortion(p.id, patch)}
                  onRemove={() => removePortion(p.id)}
                  canRemove={loan.portions.length > 1}
                />
              ))}
            </div>
            <div className="inline-actions" style={{ marginTop: '0.75rem' }}>
              <button
                type="button"
                className="btn"
                onClick={addPortion}
                disabled={loan.portions.length >= 5}
              >
                Add portion
              </button>
              <button type="button" className="btn btn-ghost" onClick={splitRemaining}>
                Split remaining onto last
              </button>
              <button type="button" className="btn btn-ghost" onClick={syncStrategiesFromLoan}>
                Refresh strategies from this structure
              </button>
            </div>
            <p style={{ marginTop: '0.75rem' }}>
              <span className={`total-pill ${allocation.ok ? '' : 'warn'}`}>
                {allocation.ok
                  ? `Portions sum to ${formatMoney(loan.amount)}`
                  : `${formatMoney(Math.abs(allocation.difference))} ${allocation.difference > 0 ? 'still unallocated' : 'over-allocated'}`}
              </span>
            </p>
            {!ratesOk && (
              <p className="error-text" role="alert">
                Each typed rate must be between 0.00% and 20.00%.
              </p>
            )}
          </div>

          <div className="panel panel--sheet">
            <h2>Rate path</h2>
            <p className="panel-lead">
              This is a story you chose, not a prediction. Applied at every refix.
            </p>
            <div className="path-tabs" role="radiogroup" aria-label="Rate path">
              {([
                ['flat', 'Flat'],
                ['rising', 'Rising'],
                ['falling', 'Falling'],
                ['custom', 'Custom'],
              ] as const).map(([kind, label]) => (
                <button
                  key={kind}
                  type="button"
                  role="radio"
                  aria-checked={loan.path.kind === kind}
                  onClick={() =>
                    updateLoan({
                      path: {
                        ...loan.path,
                        kind,
                        step: loan.path.step ?? 0.0025,
                      },
                    })
                  }
                >
                  {label}
                </button>
              ))}
            </div>

            <h3 style={{ fontSize: '0.95rem', margin: '0 0 0.45rem' }}>Term rate card</h3>
            <p className="hint">{RATE_SNAPSHOT_CAPTION}</p>
            <div className="rate-card" style={{ marginTop: '0.6rem' }}>
              {RATE_PRODUCTS.map((product) => (
                <div className="field" key={product}>
                  <label htmlFor={`rate-${product}`}>{PRODUCT_LABELS[product]}</label>
                  <input
                    id={`rate-${product}`}
                    inputMode="decimal"
                    value={(loan.termRates[product] * 100).toFixed(2)}
                    onChange={(e) => {
                      const n = parseRateInput(e.target.value)
                      if (n != null && n >= 0 && n <= 0.2) setTermRate(product, n)
                    }}
                    aria-describedby="rate-card-help"
                  />
                </div>
              ))}
            </div>
            <p id="rate-card-help" className="hint" style={{ marginTop: '0.5rem' }}>
              Rates as % p.a., editable anytime.
            </p>

            {(loan.path.kind === 'rising' || loan.path.kind === 'falling') && (
              <div className="field" style={{ marginTop: '0.75rem', maxWidth: 220 }}>
                <label htmlFor="path-step">Step (percentage points per year)</label>
                <input
                  id="path-step"
                  type="number"
                  step="0.05"
                  min="0"
                  max="5"
                  value={((loan.path.step ?? 0.0025) * 100).toFixed(2)}
                  onChange={(e) =>
                    updateLoan({
                      path: {
                        ...loan.path,
                        step: (Number(e.target.value) || 0) / 100,
                      },
                    })
                  }
                />
                {preview != null && (
                  <p className="hint">
                    Year 1 1-year rate would be {formatRate(preview)}.
                  </p>
                )}
              </div>
            )}

            {loan.path.kind === 'custom' && (
              <CustomPathGrid
                base={loan.termRates}
                grid={loan.path.customGrid}
                onChange={(customGrid) =>
                  updateLoan({ path: { ...loan.path, kind: 'custom', customGrid } })
                }
              />
            )}
          </div>

          <div className="panel panel--sheet">
            <h2>Extras</h2>
            <p className="panel-lead">
              Fixed portions usually cap extra repayments (often around 5% of the balance a
              year). Check your loan terms. This calculator does not enforce those caps or
              estimate break fees.
            </p>
            <div className="field-grid">
              <div className="field">
                <label htmlFor="extra-amount">Extra per repayment</label>
                <input
                  id="extra-amount"
                  inputMode="decimal"
                  value={loan.extras?.amount ?? 0}
                  onChange={(e) => {
                    const n = parseMoneyInput(e.target.value) ?? 0
                    updateLoan({
                      extras: {
                        amount: n,
                        target: loan.extras?.target ?? 'first-floating',
                      },
                    })
                  }}
                />
              </div>
              <div className="field">
                <label htmlFor="extra-target">Apply extra to</label>
                <select
                  id="extra-target"
                  value={loan.extras?.target ?? 'first-floating'}
                  onChange={(e) =>
                    updateLoan({
                      extras: {
                        amount: loan.extras?.amount ?? 0,
                        target: e.target.value as 'first-floating' | 'pro-rata' | string,
                      },
                    })
                  }
                >
                  <option value="first-floating">First floating (else pro-rata)</option>
                  <option value="pro-rata">Pro-rata across portions</option>
                  {loan.portions.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <h3 style={{ fontSize: '0.95rem', margin: '1rem 0 0.45rem' }}>Lump sums</h3>
            <LumpEditor
              lumps={loan.lumpSums ?? []}
              portions={loan.portions}
              onChange={(lumpSums) => updateLoan({ lumpSums })}
            />
            <label className="checkbox-row" style={{ marginTop: '0.75rem' }}>
              <span className="checkbox-hit">
                <input
                  type="checkbox"
                  checked={!!loan.recalculateAfterLump}
                  onChange={(e) => updateLoan({ recalculateAfterLump: e.target.checked })}
                />
              </span>
              <span>
                After a lump sum, recalculate the repayment to keep the original term
                (default is keep the repayment and finish earlier).
              </span>
            </label>
          </div>

          <div className="panel panel--sheet">
            <h2>Options</h2>
            <label className="checkbox-row">
              <span className="checkbox-hit">
                <input
                  type="checkbox"
                  checked={!!loan.keepHigherRepayment}
                  onChange={(e) => updateLoan({ keepHigherRepayment: e.target.checked })}
                />
              </span>
              <span>
                If the new minimum repayment is lower, keep paying the old amount.
              </span>
            </label>
            <div className="field" style={{ marginTop: '0.75rem', maxWidth: 220 }}>
              <label htmlFor="horizon">Comparison horizon</label>
              <select
                id="horizon"
                value={loan.horizonYears ?? 5}
                onChange={(e) => updateLoan({ horizonYears: Number(e.target.value) })}
              >
                {[3, 5, 7, 10].map((y) => (
                  <option key={y} value={y}>
                    {y} years
                  </option>
                ))}
              </select>
            </div>
          </div>
        </section>

        <section id="results" className="results-col" aria-label="Results" tabIndex={-1}>
          <div className="panel panel--focus">
            <h2>Comparison</h2>
            <p className="panel-lead">
              <span className="estimate-label">Estimate only.</span>{' '}
              Lowest horizon interest and lowest peak repayment are labelled separately.
              Nothing here is a recommendation.
            </p>
            <ComparisonTable
              results={results}
              horizonYears={loan.horizonYears ?? 5}
              frequency={loan.frequency}
              blocked={!canCompare}
            />
            <p className="hint" style={{ marginTop: '0.65rem' }}>
              {DISCLAIMER_SHORT}
            </p>
            <p className="hint">{ROUNDING_NOTE}</p>
          </div>

          <div className="panel panel--sheet panel--strategies">
            <h2>Strategies</h2>
            <p className="panel-lead">
              Same loan and path, different structures. Editing a strategy does not overwrite
              your left-column portions until you click “Use this as my structure”.
            </p>
            <div className="strategy-bar">
              {strategies.map((s) => (
                <span key={s.id} className="strategy-chip active">
                  {s.name}
                </span>
              ))}
              <button type="button" className="btn" onClick={add5050}>
                Add 50/50 1y + 3y
              </button>
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => {
                  if (strategies.length >= 4) {
                    setToast('You can compare up to four strategies.')
                    return
                  }
                  setStrategies((prev) => [
                    ...prev,
                    strategyFromPortions(uid('s'), 'Custom copy', loan.portions),
                  ])
                }}
              >
                Add custom copy
              </button>
            </div>
            <div className="stack strategy-list" style={{ marginTop: '0.75rem' }}>
              {strategies.map((s) => (
                <div key={s.id} className="strategy-row">
                  <div className="portion-head">
                    <label className="sr-only" htmlFor={`strat-name-${s.id}`}>
                      Strategy name
                    </label>
                    <input
                      id={`strat-name-${s.id}`}
                      value={s.name}
                      onChange={(e) =>
                        setStrategies((prev) =>
                          prev.map((x) =>
                            x.id === s.id ? { ...x, name: e.target.value } : x,
                          ),
                        )
                      }
                    />
                    <div className="inline-actions">
                      <button type="button" className="btn btn-ghost" onClick={() => useStructure(s)}>
                        Use this as my structure
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost"
                        onClick={() =>
                          setStrategies((prev) =>
                            prev.length <= 1 ? prev : prev.filter((x) => x.id !== s.id),
                          )
                        }
                      >
                        Remove
                      </button>
                    </div>
                  </div>
                  <p className="hint">
                    {s.portions
                      .map(
                        (p) =>
                          `${formatMoney(p.amount, { cents: false })} ${p.type === 'floating' ? 'floating' : PRODUCT_LABELS[p.fixedTerm ?? '1y']} @ ${formatRate(p.rate)}`,
                      )
                      .join(' · ')}
                  </p>
                </div>
              ))}
            </div>
            {!canCompare && (
              <p className="error-text" role="alert">
                Fix the inputs above before comparing: portions must sum to the loan.
              </p>
            )}
          </div>

          <div className="panel panel--charts">
            <h2>Charts</h2>
            <p className="panel-lead">
              How repayments, balance and interest move under the same path.
            </p>
            <Charts
              results={results}
              reducedMotion={reducedMotion}
              emptyReason={
                !canCompare
                  ? 'Fix portion totals so they sum to the loan, then charts will appear here.'
                  : 'Run a comparison to see repayment, balance and interest over time.'
              }
            />
          </div>

          <div className="panel panel--dense">
            <h2>Amortisation</h2>
            <p className="panel-lead">One year at a time so the table stays usable.</p>
            <AmortisationTable
              results={results}
              frequency={loan.frequency}
              emptyReason={
                !canCompare
                  ? 'Fix portion totals so they sum to the loan, then the schedule will appear here.'
                  : 'No schedule yet. Adjust the loan so strategies can be simulated.'
              }
            />
          </div>

          <aside className="disclaimer" aria-label="Disclaimer">
            <h3>Not financial advice</h3>
            {DISCLAIMER_FULL.split('\n\n').map((para) => (
              <p key={para.slice(0, 24)}>{para.replace(/^\*\*Not financial advice\.\*\*\s*/, '')}</p>
            ))}
          </aside>
        </section>
      </div>
        </>
      )}

      {mode === 'simple' && (
        <aside className="disclaimer simple-disclaimer" aria-label="Disclaimer">
          <h3>Not financial advice</h3>
          <p>{DISCLAIMER_SHORT}</p>
        </aside>
      )}
      </main>

      <p className="footer-note">
        RefixPath NZ runs entirely in your browser. Nothing you type is sent to a server.
      </p>

      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}
    </div>
  )
}

function pathLabel(kind: PathKind, step?: number): string {
  if (kind === 'rising') return `Rising +${((step ?? 0.0025) * 100).toFixed(2)} pp/year`
  if (kind === 'falling') return `Falling −${((step ?? 0.0025) * 100).toFixed(2)} pp/year`
  if (kind === 'custom') return 'Custom'
  return 'Flat'
}

function PortionEditor({
  portion,
  index,
  termRates,
  onChange,
  onRemove,
  canRemove,
}: {
  portion: PortionInput
  index: number
  termRates: TermRates
  onChange: (patch: Partial<PortionInput>) => void
  onRemove: () => void
  canRemove: boolean
}) {
  return (
    <div className="portion-card">
      <div className="portion-head">
        <strong>{portion.name || `Portion ${index + 1}`}</strong>
        {canRemove && (
          <button type="button" className="btn btn-ghost" onClick={onRemove}>
            Remove
          </button>
        )}
      </div>
      <div className="field-grid">
        <div className="field">
          <label htmlFor={`${portion.id}-name`}>Name</label>
          <input
            id={`${portion.id}-name`}
            value={portion.name}
            onChange={(e) => onChange({ name: e.target.value })}
          />
        </div>
        <div className="field">
          <label htmlFor={`${portion.id}-amount`}>Amount</label>
          <input
            id={`${portion.id}-amount`}
            inputMode="decimal"
            value={portion.amount}
            onChange={(e) => {
              const n = parseMoneyInput(e.target.value)
              if (n != null) onChange({ amount: n })
            }}
          />
        </div>
        <div className="field">
          <label htmlFor={`${portion.id}-type`}>Type</label>
          <select
            id={`${portion.id}-type`}
            value={portion.type}
            onChange={(e) => {
              const type = e.target.value as 'fixed' | 'floating'
              if (type === 'floating') {
                onChange({ type, fixedTerm: undefined, rollTo: 'floating', rate: termRates.floating })
              } else {
                onChange({ type, fixedTerm: '1y', rollTo: '1y', rate: termRates['1y'] })
              }
            }}
          >
            <option value="fixed">Fixed</option>
            <option value="floating">Floating</option>
          </select>
        </div>
        {portion.type === 'fixed' && (
          <div className="field">
            <label htmlFor={`${portion.id}-term`}>Fixed term</label>
            <select
              id={`${portion.id}-term`}
              value={portion.fixedTerm ?? '1y'}
              onChange={(e) => {
                const fixedTerm = e.target.value as RateProduct
                onChange({
                  fixedTerm,
                  rollTo: portion.rollTo ?? fixedTerm,
                  rate: termRates[fixedTerm],
                })
              }}
            >
              {FIXED_TERMS.map((t) => (
                <option key={t} value={t}>
                  {PRODUCT_LABELS[t]}
                </option>
              ))}
            </select>
          </div>
        )}
        <div className="field">
          <label htmlFor={`${portion.id}-rate`}>Current rate (% p.a.)</label>
          <input
            id={`${portion.id}-rate`}
            inputMode="decimal"
            value={(portion.rate * 100).toFixed(2)}
            onChange={(e) => {
              const n = parseRateInput(e.target.value)
              if (n != null) onChange({ rate: n })
            }}
          />
        </div>
        {portion.type === 'fixed' && (
          <div className="field">
            <label htmlFor={`${portion.id}-roll`}>When this ends, roll into</label>
            <select
              id={`${portion.id}-roll`}
              value={portion.rollTo ?? portion.fixedTerm ?? '1y'}
              onChange={(e) => onChange({ rollTo: e.target.value as RateProduct })}
            >
              {FIXED_TERMS.map((t) => (
                <option key={t} value={t}>
                  {PRODUCT_LABELS[t]}
                </option>
              ))}
              <option value="floating">Floating</option>
            </select>
          </div>
        )}
      </div>
    </div>
  )
}

function LumpEditor({
  lumps,
  portions,
  onChange,
}: {
  lumps: LumpSum[]
  portions: PortionInput[]
  onChange: (lumps: LumpSum[]) => void
}) {
  const defaultPortion =
    portions.find((p) => p.type === 'floating')?.id ?? portions[0]?.id ?? ''

  return (
    <div className="stack">
      {lumps.map((lump) => (
        <div key={lump.id} className="field-grid">
          <div className="field">
            <label htmlFor={`${lump.id}-date`}>Date</label>
            <input
              id={`${lump.id}-date`}
              type="date"
              value={lump.date}
              onChange={(e) =>
                onChange(lumps.map((l) => (l.id === lump.id ? { ...l, date: e.target.value } : l)))
              }
            />
          </div>
          <div className="field">
            <label htmlFor={`${lump.id}-amount`}>Amount</label>
            <input
              id={`${lump.id}-amount`}
              inputMode="decimal"
              value={lump.amount}
              onChange={(e) => {
                const n = parseMoneyInput(e.target.value)
                if (n != null) {
                  onChange(
                    lumps.map((l) => (l.id === lump.id ? { ...l, amount: n } : l)),
                  )
                }
              }}
            />
          </div>
          <div className="field">
            <label htmlFor={`${lump.id}-portion`}>Portion</label>
            <select
              id={`${lump.id}-portion`}
              value={lump.portionId}
              onChange={(e) =>
                onChange(
                  lumps.map((l) =>
                    l.id === lump.id ? { ...l, portionId: e.target.value } : l,
                  ),
                )
              }
            >
              {portions.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>
          <div className="field" style={{ alignSelf: 'end' }}>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => onChange(lumps.filter((l) => l.id !== lump.id))}
            >
              Remove lump
            </button>
          </div>
        </div>
      ))}
      <button
        type="button"
        className="btn"
        onClick={() =>
          onChange([
            ...lumps,
            {
              id: uid('lump'),
              date: new Date().toISOString().slice(0, 10),
              amount: 10000,
              portionId: defaultPortion,
            },
          ])
        }
      >
        Add lump sum
      </button>
    </div>
  )
}

function CustomPathGrid({
  base,
  grid,
  onChange,
}: {
  base: TermRates
  grid?: Partial<Record<number, Partial<TermRates>>>
  onChange: (grid: Partial<Record<number, Partial<TermRates>>>) => void
}) {
  const products: RateProduct[] = ['1y', '2y', '3y', '5y', 'floating']
  return (
    <div className="custom-path-wrap">
      <p className="hint">
        Year 0 mirrors the term card. Blank later years hold the last entered value.
      </p>
      <table>
        <thead>
          <tr>
            <th>Year</th>
            {products.map((p) => (
              <th key={p}>{PRODUCT_LABELS[p]}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {Array.from({ length: 11 }, (_, year) => (
            <tr key={year}>
              <td>{year}</td>
              {products.map((p) => {
                const value =
                  year === 0
                    ? base[p]
                    : grid?.[year]?.[p] ?? ''
                return (
                  <td key={p}>
                    <input
                      aria-label={`${PRODUCT_LABELS[p]} year ${year}`}
                      value={
                        value === ''
                          ? ''
                          : ((value as number) * 100).toFixed(2)
                      }
                      disabled={year === 0}
                      onChange={(e) => {
                        if (year === 0) return
                        const n = parseRateInput(e.target.value)
                        if (n == null) return
                        onChange({
                          ...grid,
                          [year]: { ...(grid?.[year] ?? {}), [p]: n },
                          0: { ...base },
                        })
                      }}
                    />
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

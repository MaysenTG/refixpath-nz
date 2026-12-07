import { useMemo, useState } from 'react'
import type { Frequency, StrategyResult } from '../engine'
import { formatMoney, formatNzDate, formatRate, paymentsPerYear } from '../engine'

interface Props {
  results: StrategyResult[]
  frequency: Frequency
  emptyReason?: string
}

export function AmortisationTable({ results, frequency, emptyReason }: Props) {
  const [strategyId, setStrategyId] = useState(results[0]?.id ?? '')
  const active = results.find((r) => r.id === strategyId) ?? results[0]
  const ppy = paymentsPerYear(frequency)
  const years = useMemo(() => {
    if (!active) return [1]
    const maxPeriod = Math.max(0, ...active.schedule.map((r) => r.period))
    const y = Math.max(1, Math.ceil(maxPeriod / ppy))
    return Array.from({ length: y }, (_, i) => i + 1)
  }, [active, ppy])
  const [year, setYear] = useState(1)
  const [portionId, setPortionId] = useState('all')

  if (!active) {
    return (
      <p className="empty-state" role="status">
        {emptyReason ??
          'No amortisation rows yet. When a strategy simulates, pick a year and portion to inspect the schedule.'}
      </p>
    )
  }

  const portions = active.portions
  const startPeriod = (year - 1) * ppy + 1
  const endPeriod = year * ppy
  const rows = active.schedule.filter((r) => {
    if (r.period < startPeriod || r.period > endPeriod) return false
    if (portionId !== 'all' && r.portionId !== portionId) return false
    return true
  })

  return (
    <div>
      <div className="estimate-label">Estimate only</div>
      <div className="amort-controls">
        <div className="field">
          <label htmlFor="amort-strategy">Strategy</label>
          <select
            id="amort-strategy"
            value={active.id}
            onChange={(e) => {
              setStrategyId(e.target.value)
              setYear(1)
              setPortionId('all')
            }}
          >
            {results.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="amort-portion">Portion</label>
          <select
            id="amort-portion"
            value={portionId}
            onChange={(e) => setPortionId(e.target.value)}
          >
            <option value="all">All portions</option>
            {portions.map((p) => (
              <option key={p.portionId} value={p.portionId}>
                {p.portionName}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="amort-year">Year</label>
          <select
            id="amort-year"
            value={year}
            onChange={(e) => setYear(Number(e.target.value))}
          >
            {years.map((y) => (
              <option key={y} value={y}>
                Year {y}
              </option>
            ))}
          </select>
        </div>
      </div>

      <p className="table-scroll-hint">Swipe sideways to see all columns.</p>
      <div className="table-wrap" role="region" aria-label="Amortisation schedule">
        <table>
          <thead>
            <tr>
              <th>Period</th>
              <th>Date</th>
              <th>Portion</th>
              <th>Opening</th>
              <th>Rate</th>
              <th>Interest</th>
              <th>Scheduled</th>
              <th>Extra / lump</th>
              <th>Principal</th>
              <th>Closing</th>
              <th>Event</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={`${r.portionId}-${r.period}`}>
                <td>{r.period}</td>
                <td>{formatNzDate(r.date)}</td>
                <td>{r.portionName}</td>
                <td>{formatMoney(r.openingBalance)}</td>
                <td>{formatRate(r.rate)}</td>
                <td>{formatMoney(r.interest)}</td>
                <td>{formatMoney(r.scheduledRepayment)}</td>
                <td>{formatMoney(r.extra + r.lump)}</td>
                <td>{formatMoney(r.principal)}</td>
                <td>{formatMoney(r.closingBalance)}</td>
                <td>
                  {r.event ? <span className="event-tag">{r.event}</span> : '-'}
                </td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td colSpan={11}>No rows in this year.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  )
}

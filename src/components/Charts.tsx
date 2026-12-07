import { useEffect, useId, useRef, useState, type RefObject } from 'react'
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import type { StrategyResult } from '../engine'
import { formatMoney, formatNzDate } from '../engine'

const COLORS = ['#0f4c3a', '#c45c26', '#1f5f8b', '#7a3e6d']
const DASHES = ['0', '6 4', '2 3', '8 3 2 3']
const SIDE_BREAKPOINT = '(min-width: 900px)'

interface Props {
  results: StrategyResult[]
  reducedMotion: boolean
  emptyReason?: string
}

type SelectedPoint = {
  period: number
  date: string
  values: { name: string; value: number; color: string }[]
}

function mergeSeries(
  results: StrategyResult[],
  key: 'repayment' | 'balance' | 'cumulativeInterest',
) {
  const map = new Map<number, Record<string, number | string>>()
  for (const r of results) {
    for (const point of r.repaymentSeries) {
      const row = map.get(point.period) ?? { period: point.period, date: point.date }
      row[r.name] = point[key]
      map.set(point.period, row)
    }
  }
  return [...map.values()].sort((a, b) => Number(a.period) - Number(b.period))
}

function useMediaQuery(query: string) {
  const [matches, setMatches] = useState(() =>
    typeof window !== 'undefined' ? window.matchMedia(query).matches : false,
  )
  useEffect(() => {
    const mq = window.matchMedia(query)
    const sync = () => setMatches(mq.matches)
    sync()
    mq.addEventListener('change', sync)
    return () => mq.removeEventListener('change', sync)
  }, [query])
  return matches
}

function PointDetail({
  title,
  selected,
  onClose,
  headingId,
  closeRef,
  emptyHint,
}: {
  title: string
  selected: SelectedPoint | null
  onClose: () => void
  headingId: string
  closeRef?: RefObject<HTMLButtonElement | null>
  emptyHint: string
}) {
  return (
    <div className="chart-point-detail__card">
      <div className="chart-point-detail__head">
        <h4 id={headingId}>{selected ? `Period ${selected.period}` : 'Point detail'}</h4>
        {selected && (
          <button
            ref={closeRef}
            type="button"
            className="btn btn-ghost chart-point-detail__close"
            onClick={onClose}
          >
            Close
          </button>
        )}
      </div>
      {selected ? (
        <>
          <p className="chart-point-detail__meta">
            {selected.date ? formatNzDate(selected.date) : 'Date unavailable'} · {title}
          </p>
          <ul className="chart-point-detail__list">
            {selected.values.map((v) => (
              <li key={v.name}>
                <span
                  className="chart-point-detail__swatch"
                  style={{ background: v.color }}
                  aria-hidden="true"
                />
                <span className="chart-point-detail__name">{v.name}</span>
                <span className="chart-point-detail__value">{formatMoney(v.value)}</span>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p className="chart-point-detail__hint">{emptyHint}</p>
      )}
    </div>
  )
}

function ChartBlock({
  title,
  dataKey,
  results,
  reducedMotion,
}: {
  title: string
  dataKey: 'repayment' | 'balance' | 'cumulativeInterest'
  results: StrategyResult[]
  reducedMotion: boolean
}) {
  const data = mergeSeries(results, dataKey)
  const step = Math.max(1, Math.floor(data.length / 180))
  const chartData = data.filter((_, i) => i % step === 0 || i === data.length - 1)
  const sideLayout = useMediaQuery(SIDE_BREAKPOINT)
  const fineHover = useMediaQuery('(hover: hover) and (pointer: fine)')
  const [selected, setSelected] = useState<SelectedPoint | null>(null)
  const headingId = useId()
  const closeRef = useRef<HTMLButtonElement>(null)
  const previouslyFocused = useRef<HTMLElement | null>(null)

  useEffect(() => {
    if (!selected) return

    previouslyFocused.current = document.activeElement as HTMLElement | null
    const frame = window.requestAnimationFrame(() => closeRef.current?.focus())

    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setSelected(null)
    }
    window.addEventListener('keydown', onKey)

    const prevOverflow = document.body.style.overflow
    if (!sideLayout) document.body.style.overflow = 'hidden'

    return () => {
      window.cancelAnimationFrame(frame)
      window.removeEventListener('keydown', onKey)
      document.body.style.overflow = prevOverflow
      previouslyFocused.current?.focus?.()
    }
  }, [selected, sideLayout])

  function selectPeriod(period: number) {
    const row = chartData.find((entry) => Number(entry.period) === period)
    if (!row) return
    const values = results
      .map((r, i) => {
        const raw = row[r.name]
        if (typeof raw !== 'number') return null
        return {
          name: r.name,
          value: raw,
          color: COLORS[i % COLORS.length]!,
        }
      })
      .filter((v): v is NonNullable<typeof v> => v != null)
    if (values.length === 0) return
    setSelected({
      period,
      date: String(row.date ?? ''),
      values,
    })
  }

  const emptyHint = sideLayout
    ? 'Click a point on the chart to pin its values here.'
    : 'Tap a point on the chart to open its values.'

  return (
    <div className="chart-block">
      <div className="estimate-label">Estimate only</div>
      <h3 className="chart-block__title">{title}</h3>
      <p className="chart-block__hint">
        {fineHover
          ? 'Hover for a quick read, or click a point to pin details beside the chart.'
          : 'Tap a point on the chart to open its values.'}
      </p>

      <div className={`chart-inspect${selected ? ' chart-inspect--open' : ''}`}>
        <div className="chart-frame" role="img" aria-label={title}>
          <ResponsiveContainer width="100%" height="100%">
            <LineChart
              data={chartData}
              margin={{ top: 8, right: 8, left: 0, bottom: 0 }}
              onClick={(state) => {
                if (state?.activeLabel == null) return
                selectPeriod(Number(state.activeLabel))
              }}
            >
              <CartesianGrid stroke="#d5e0d9" strokeDasharray="3 3" />
              <XAxis dataKey="period" tick={{ fontSize: 12 }} interval="preserveStartEnd" />
              <YAxis
                tick={{ fontSize: 12 }}
                tickFormatter={(v: number) =>
                  v >= 1000 ? `$${(v / 1000).toFixed(0)}k` : `$${v}`
                }
                width={48}
              />
              {fineHover && !selected && (
                <Tooltip
                  formatter={(value) => formatMoney(Number(value ?? 0))}
                  labelFormatter={(label) => `Period ${label}`}
                />
              )}
              <Legend wrapperStyle={{ fontSize: 12 }} />
              {results.map((r, i) => (
                <Line
                  key={r.id}
                  type="monotone"
                  dataKey={r.name}
                  stroke={COLORS[i % COLORS.length]}
                  strokeWidth={2}
                  strokeDasharray={DASHES[i % DASHES.length]}
                  dot={false}
                  activeDot={{
                    r: 5,
                    onClick: (_event, payload) => {
                      const period = Number(
                        (payload as { payload?: { period?: number } })?.payload?.period,
                      )
                      if (!Number.isFinite(period)) return
                      selectPeriod(period)
                    },
                  }}
                  isAnimationActive={!reducedMotion}
                />
              ))}
            </LineChart>
          </ResponsiveContainer>
        </div>

        {sideLayout && (
          <aside
            className="chart-point-detail chart-point-detail--side"
            aria-label={`${title} point detail`}
          >
            <PointDetail
              title={title}
              selected={selected}
              onClose={() => setSelected(null)}
              headingId={`${headingId}-side`}
              closeRef={closeRef}
              emptyHint={emptyHint}
            />
          </aside>
        )}
      </div>

      {!sideLayout && selected && (
        <div
          className="chart-point-popup"
          role="dialog"
          aria-modal="true"
          aria-labelledby={`${headingId}-popup`}
        >
          <button
            type="button"
            className="chart-point-popup__backdrop"
            aria-label="Dismiss point detail"
            onClick={() => setSelected(null)}
          />
          <div className="chart-point-popup__panel">
            <PointDetail
              title={title}
              selected={selected}
              onClose={() => setSelected(null)}
              headingId={`${headingId}-popup`}
              closeRef={closeRef}
              emptyHint={emptyHint}
            />
          </div>
        </div>
      )}

      <details className="chart-data">
        <summary>Data table for {title}</summary>
        <p className="table-scroll-hint">Swipe sideways to see all columns.</p>
        <div className="table-wrap" style={{ marginTop: '0.5rem' }}>
          <table>
            <thead>
              <tr>
                <th>Period</th>
                <th>Date</th>
                {results.map((r) => (
                  <th key={r.id}>{r.name}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data
                .filter((_, i) => i % Math.max(1, Math.floor(data.length / 40)) === 0)
                .map((row) => (
                  <tr key={String(row.period)}>
                    <td>{row.period}</td>
                    <td>{row.date}</td>
                    {results.map((r) => (
                      <td key={r.id}>
                        {typeof row[r.name] === 'number'
                          ? formatMoney(row[r.name] as number)
                          : '-'}
                      </td>
                    ))}
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  )
}

export function Charts({ results, reducedMotion, emptyReason }: Props) {
  if (results.length === 0) {
    return (
      <p className="empty-state" role="status">
        {emptyReason ??
          'No chart data yet. Once strategies simulate, repayment, balance and interest lines appear here.'}
      </p>
    )
  }
  return (
    <div className="stack">
      <ChartBlock
        title="Repayment over time"
        dataKey="repayment"
        results={results}
        reducedMotion={reducedMotion}
      />
      <ChartBlock
        title="Balance over time"
        dataKey="balance"
        results={results}
        reducedMotion={reducedMotion}
      />
      <ChartBlock
        title="Cumulative interest"
        dataKey="cumulativeInterest"
        results={results}
        reducedMotion={reducedMotion}
      />
    </div>
  )
}

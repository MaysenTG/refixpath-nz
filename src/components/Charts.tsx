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
import { formatMoney } from '../engine'

const COLORS = ['#0f4c3a', '#c45c26', '#1f5f8b', '#7a3e6d']
const DASHES = ['0', '6 4', '2 3', '8 3 2 3']

interface Props {
  results: StrategyResult[]
  reducedMotion: boolean
  emptyReason?: string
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
  // Downsample for chart performance on long terms
  const step = Math.max(1, Math.floor(data.length / 180))
  const chartData = data.filter((_, i) => i % step === 0 || i === data.length - 1)

  return (
    <div className="chart-block">
      <div className="estimate-label">Estimate only</div>
      <h3 style={{ margin: 0, fontFamily: 'var(--font-display)', fontSize: '1.05rem' }}>
        {title}
      </h3>
      <div className="chart-frame" role="img" aria-label={title}>
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={chartData} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
            <CartesianGrid stroke="#d5e0d9" strokeDasharray="3 3" />
            <XAxis dataKey="period" tick={{ fontSize: 12 }} interval="preserveStartEnd" />
            <YAxis
              tick={{ fontSize: 12 }}
              tickFormatter={(v: number) =>
                v >= 1000 ? `$${(v / 1000).toFixed(0)}k` : `$${v}`
              }
              width={48}
            />
            <Tooltip
              formatter={(value) => formatMoney(Number(value ?? 0))}
              labelFormatter={(label) => `Period ${label}`}
            />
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
                isAnimationActive={!reducedMotion}
              />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>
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

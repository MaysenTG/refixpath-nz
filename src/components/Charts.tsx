import { useEffect, useId, useRef, useState } from 'react'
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
const LONG_PRESS_MS = 480

interface Props {
  results: StrategyResult[]
  reducedMotion: boolean
  emptyReason?: string
}

type ChartRow = Record<string, number | string>

type MenuState = {
  x: number
  y: number
  period: number
  date: string
  values: { name: string; value: number; color: string }[]
}

function mergeSeries(
  results: StrategyResult[],
  key: 'repayment' | 'balance' | 'cumulativeInterest',
) {
  const map = new Map<number, ChartRow>()
  for (const r of results) {
    for (const point of r.repaymentSeries) {
      const row = map.get(point.period) ?? { period: point.period, date: point.date }
      row[r.name] = point[key]
      map.set(point.period, row)
    }
  }
  return [...map.values()].sort((a, b) => Number(a.period) - Number(b.period))
}

function useFineHover() {
  const [fineHover, setFineHover] = useState(false)
  useEffect(() => {
    const mq = window.matchMedia('(hover: hover) and (pointer: fine)')
    const sync = () => setFineHover(mq.matches)
    sync()
    mq.addEventListener('change', sync)
    return () => mq.removeEventListener('change', sync)
  }, [])
  return fineHover
}

function valuesForRow(row: ChartRow, results: StrategyResult[]) {
  return results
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
}

function nearestRowByDate(data: ChartRow[], isoDate: string): ChartRow | null {
  if (data.length === 0) return null
  const target = Date.parse(isoDate)
  if (!Number.isFinite(target)) return data[0] ?? null
  let best = data[0]!
  let bestDist = Math.abs(Date.parse(String(best.date)) - target)
  for (const row of data) {
    const dist = Math.abs(Date.parse(String(row.date)) - target)
    if (dist < bestDist) {
      best = row
      bestDist = dist
    }
  }
  return best
}

function clampMenuPosition(x: number, y: number, width: number, height: number) {
  const pad = 8
  const maxX = Math.max(pad, window.innerWidth - width - pad)
  const maxY = Math.max(pad, window.innerHeight - height - pad)
  return {
    x: Math.min(Math.max(pad, x), maxX),
    y: Math.min(Math.max(pad, y), maxY),
  }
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
  const fineHover = useFineHover()
  const [hoverPeriod, setHoverPeriod] = useState<number | null>(null)
  const [menu, setMenu] = useState<MenuState | null>(null)
  const headingId = useId()
  const frameRef = useRef<HTMLDivElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const dateInputRef = useRef<HTMLInputElement>(null)
  const previouslyFocused = useRef<HTMLElement | null>(null)
  const longPressTimer = useRef<number | null>(null)
  const longPressOrigin = useRef<{ x: number; y: number } | null>(null)

  const firstDate = String(data[0]?.date ?? '')
  const lastDate = String(data[data.length - 1]?.date ?? '')

  function buildMenu(period: number, x: number, y: number): MenuState | null {
    const row = data.find((entry) => Number(entry.period) === period)
    if (!row) return null
    const values = valuesForRow(row, results)
    if (values.length === 0) return null
    return {
      x,
      y,
      period,
      date: String(row.date ?? ''),
      values,
    }
  }

  function periodFromClientX(clientX: number): number | null {
    const frame = frameRef.current
    if (!frame || chartData.length === 0) return null
    const rect = frame.getBoundingClientRect()
    const leftPad = 52
    const rightPad = 10
    const usable = Math.max(1, rect.width - leftPad - rightPad)
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left - leftPad) / usable))
    const index = Math.round(ratio * (chartData.length - 1))
    return Number(chartData[index]!.period)
  }

  function resolvePeriod(clientX: number): number | null {
    // Prefer the pointer X so a stale hover period does not win over a right-click / long-press.
    return periodFromClientX(clientX) ?? (hoverPeriod != null ? hoverPeriod : null)
  }

  function openMenu(period: number, clientX: number, clientY: number) {
    const next = buildMenu(period, clientX, clientY)
    if (!next) return
    setMenu(next)
  }

  function updateMenuPeriod(period: number) {
    setMenu((current) => {
      if (!current) return current
      const next = buildMenu(period, current.x, current.y)
      return next ?? current
    })
  }

  function clearLongPress() {
    if (longPressTimer.current != null) {
      window.clearTimeout(longPressTimer.current)
      longPressTimer.current = null
    }
    longPressOrigin.current = null
  }

  const menuAnchor = menu ? `${Math.round(menu.x)}:${Math.round(menu.y)}` : null

  useEffect(() => {
    if (!menuAnchor) return

    previouslyFocused.current = document.activeElement as HTMLElement | null
    const frame = window.requestAnimationFrame(() => {
      // preventScroll: focusing a fixed menu must not yank the page to the top on mobile.
      dateInputRef.current?.focus({ preventScroll: true })
      const node = menuRef.current
      if (!node) return
      const rect = node.getBoundingClientRect()
      setMenu((current) => {
        if (!current) return current
        const clamped = clampMenuPosition(current.x, current.y, rect.width, rect.height)
        if (clamped.x === current.x && clamped.y === current.y) return current
        return { ...current, ...clamped }
      })
    })

    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenu(null)
    }
    const onPointerDown = (event: PointerEvent) => {
      if (event.button === 2) return
      if (menuRef.current?.contains(event.target as Node)) return
      setMenu(null)
    }

    window.addEventListener('keydown', onKey)
    window.addEventListener('pointerdown', onPointerDown)

    return () => {
      window.cancelAnimationFrame(frame)
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('pointerdown', onPointerDown)
      previouslyFocused.current?.focus?.()
    }
  }, [menuAnchor])

  const periodIndex = menu
    ? data.findIndex((row) => Number(row.period) === menu.period)
    : -1

  return (
    <div className="chart-block">
      <div className="estimate-label">Estimate only</div>
      <h3 className="chart-block__title">{title}</h3>
      <p className="chart-block__hint">
        {fineHover
          ? 'Hover for a quick read. Right-click a point to open details and change the date.'
          : 'Long-press a point to open details and change the date.'}
      </p>

      <div
        ref={frameRef}
        className="chart-frame"
        role="img"
        aria-label={title}
        onContextMenu={(event) => {
          event.preventDefault()
          const period = resolvePeriod(event.clientX)
          if (period == null || !Number.isFinite(period)) return
          openMenu(period, event.clientX, event.clientY)
        }}
        onTouchStart={(event) => {
          if (event.touches.length !== 1) return
          const touch = event.touches[0]!
          clearLongPress()
          longPressOrigin.current = { x: touch.clientX, y: touch.clientY }
          longPressTimer.current = window.setTimeout(() => {
            const origin = longPressOrigin.current
            if (!origin) return
            const period = resolvePeriod(origin.x)
            if (period == null) return
            openMenu(period, origin.x, origin.y)
          }, LONG_PRESS_MS)
        }}
        onTouchMove={(event) => {
          const origin = longPressOrigin.current
          const touch = event.touches[0]
          if (!origin || !touch) return
          if (
            Math.abs(touch.clientX - origin.x) > 12 ||
            Math.abs(touch.clientY - origin.y) > 12
          ) {
            clearLongPress()
          }
        }}
        onTouchEnd={() => clearLongPress()}
        onTouchCancel={() => clearLongPress()}
      >
        <ResponsiveContainer width="100%" height="100%">
          <LineChart
            data={chartData}
            margin={{ top: 8, right: 8, left: 0, bottom: 0 }}
            onMouseMove={(state) => {
              if (state?.activeLabel == null) return
              setHoverPeriod(Number(state.activeLabel))
            }}
            onMouseLeave={() => setHoverPeriod(null)}
            onContextMenu={(state, event) => {
              event.preventDefault()
              const period =
                state?.activeLabel != null
                  ? Number(state.activeLabel)
                  : resolvePeriod(event.clientX)
              if (period == null || !Number.isFinite(period)) return
              openMenu(period, event.clientX, event.clientY)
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
            {fineHover && !menu && (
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
                activeDot={{ r: 5 }}
                isAnimationActive={!reducedMotion}
              />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>

      {menu && (
        <div
          ref={menuRef}
          className="chart-context-menu"
          role="dialog"
          aria-modal="true"
          aria-labelledby={headingId}
          style={{ left: menu.x, top: menu.y }}
        >
          <div className="chart-context-menu__head">
            <h4 id={headingId}>{title}</h4>
            <button
              type="button"
              className="btn btn-ghost chart-context-menu__close"
              onClick={() => setMenu(null)}
            >
              Close
            </button>
          </div>

          <label className="chart-context-menu__date" htmlFor={`${headingId}-date`}>
            <span>Date</span>
            <div className="chart-context-menu__date-controls">
              <button
                type="button"
                className="chart-context-menu__step"
                aria-label="Earlier period"
                disabled={periodIndex <= 0}
                onClick={() => {
                  const prev = data[periodIndex - 1]
                  if (!prev) return
                  updateMenuPeriod(Number(prev.period))
                }}
              >
                ‹
              </button>
              <input
                ref={dateInputRef}
                id={`${headingId}-date`}
                type="date"
                min={firstDate || undefined}
                max={lastDate || undefined}
                value={menu.date}
                onChange={(event) => {
                  const next = nearestRowByDate(data, event.target.value)
                  if (!next) return
                  updateMenuPeriod(Number(next.period))
                }}
              />
              <button
                type="button"
                className="chart-context-menu__step"
                aria-label="Later period"
                disabled={periodIndex < 0 || periodIndex >= data.length - 1}
                onClick={() => {
                  const next = data[periodIndex + 1]
                  if (!next) return
                  updateMenuPeriod(Number(next.period))
                }}
              >
                ›
              </button>
            </div>
          </label>

          <p className="chart-context-menu__meta">
            Period {menu.period}
            {menu.date ? ` · ${formatNzDate(menu.date)}` : ''}
          </p>

          <ul className="chart-context-menu__list">
            {menu.values.map((v) => (
              <li key={v.name}>
                <span
                  className="chart-context-menu__swatch"
                  style={{ background: v.color }}
                  aria-hidden="true"
                />
                <span className="chart-context-menu__name">{v.name}</span>
                <span className="chart-context-menu__value">{formatMoney(v.value)}</span>
              </li>
            ))}
          </ul>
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

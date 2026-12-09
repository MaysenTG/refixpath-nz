import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import {
  PRODUCT_LABELS,
  addPeriods,
  clampLumpDate,
  clearRateAtYear,
  formatMoney,
  formatNzDate,
  formatRate,
  isoDateToYear,
  newLumpId,
  pathRate,
  pathYearCap,
  paymentsPerYear,
  rateHandleYears,
  remainingPeriods,
  removeLump,
  setRateAtYear,
  buildRateSeries,
  upsertLump,
  yearToIsoDate,
  type LoanInput,
  type RateProduct,
  type StrategyResult,
  type TimelineSelection,
  type TimelineTool,
} from '../engine'
import { MoneyInput } from './MoneyInput'

const FOCUS_PRODUCTS: RateProduct[] = ['1y', '2y', '3y', '5y', 'floating']
const LONG_PRESS_MS = 480

interface Props {
  loan: LoanInput
  result: StrategyResult | null
  reducedMotion: boolean
  onChange: (patch: Partial<LoanInput>) => void
}

type ContextMenuState = {
  x: number
  y: number
  date: string
  year: number
}

const PAD = { top: 28, right: 18, bottom: 56, left: 48 }
const LUMP_BAND = 28

function clampMenuPosition(x: number, y: number, width: number, height: number) {
  const pad = 8
  const maxX = Math.max(pad, window.innerWidth - width - pad)
  const maxY = Math.max(pad, window.innerHeight - height - pad)
  return {
    x: Math.min(Math.max(pad, x), maxX),
    y: Math.min(Math.max(pad, y), maxY),
  }
}

export function RateTimeline({ loan, result, reducedMotion, onChange }: Props) {
  const svgRef = useRef<SVGSVGElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const dateInputRef = useRef<HTMLInputElement>(null)
  const rateInputRef = useRef<HTMLInputElement>(null)
  const longPressTimer = useRef<number | null>(null)
  const longPressOrigin = useRef<{ x: number; y: number } | null>(null)
  const [width, setWidth] = useState(640)
  const [product, setProduct] = useState<RateProduct>('1y')
  const [tool, setTool] = useState<TimelineTool>('select')
  const [selection, setSelection] = useState<TimelineSelection>(null)
  const [hoverYear, setHoverYear] = useState<number | null>(null)
  const [menu, setMenu] = useState<ContextMenuState | null>(null)
  const [rateDraft, setRateDraft] = useState<string | null>(null)
  const labelId = useId()
  const menuHeadingId = useId()

  const maxYear = pathYearCap(loan)
  const maxPeriods = remainingPeriods(loan.termYears, loan.termMonths, loan.frequency)
  const series = useMemo(
    () => buildRateSeries(loan.path, loan.termRates, product, maxYear),
    [loan.path, loan.termRates, product, maxYear],
  )
  const handles = useMemo(
    () => rateHandleYears(loan.path, product, maxYear),
    [loan.path, product, maxYear],
  )
  const lumps = loan.lumpSums ?? []

  const rates = series.map((p) => p.rate)
  const minRate = Math.min(0, ...rates) 
  const maxRate = Math.max(0.08, ...rates, 0.01)
  const yMin = Math.max(0, minRate - 0.005)
  const yMax = Math.min(0.2, maxRate + 0.01)

  useEffect(() => {
    const el = svgRef.current
    if (!el) return
    const ro = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect.width
      if (w && w > 0) setWidth(w)
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const plotW = Math.max(120, width - PAD.left - PAD.right)
  const plotH = 220
  const height = PAD.top + plotH + LUMP_BAND + PAD.bottom

  const xAt = (year: number) => PAD.left + (year / maxYear) * plotW
  const yAt = (rate: number) => PAD.top + (1 - (rate - yMin) / (yMax - yMin || 1)) * plotH
  const yearAt = (clientX: number) => {
    const svg = svgRef.current
    if (!svg) return 0
    const rect = svg.getBoundingClientRect()
    const x = clientX - rect.left
    const raw = ((x - PAD.left) / plotW) * maxYear
    return Math.max(0, Math.min(maxYear, raw))
  }
  const rateAt = (clientY: number) => {
    const svg = svgRef.current
    if (!svg) return yMin
    const rect = svg.getBoundingClientRect()
    const y = clientY - rect.top
    const t = 1 - (y - PAD.top) / plotH
    return Math.max(0, Math.min(0.2, yMin + t * (yMax - yMin)))
  }

  const linePath = series
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${xAt(p.year).toFixed(1)} ${yAt(p.rate).toFixed(1)}`)
    .join(' ')

  const areaPath =
    series.length > 0
      ? `${linePath} L ${xAt(series[series.length - 1]!.year).toFixed(1)} ${(PAD.top + plotH).toFixed(1)} L ${xAt(0).toFixed(1)} ${(PAD.top + plotH).toFixed(1)} Z`
      : ''

  function applyRate(year: number, rate: number) {
    const next = setRateAtYear(loan.path, loan.termRates, year, product, rate, maxYear)
    onChange({
      path: next.path,
      ...(next.termRates ? { termRates: next.termRates } : {}),
    })
    setSelection({ kind: 'rate', year: Math.round(year), product })
    setTool('select')
  }

  function placeFromClick(clientX: number, clientY: number) {
    const year = yearAt(clientX)
    const rounded = Math.round(year)
    if (tool === 'add-rate') {
      const rate = rateAt(clientY)
      applyRate(rounded, rate)
      return
    }
    if (tool === 'add-lump') {
      const date = clampLumpDate(loan, yearToIsoDate(loan.startDate, year, loan.frequency))
      const id = newLumpId()
      const portionId =
        loan.portions.find((p) => p.type === 'floating')?.id ?? loan.portions[0]?.id ?? 'p1'
      const lump = { id, date, amount: 10000, portionId }
      onChange({ lumpSums: upsertLump(lumps, lump) })
      setSelection({ kind: 'lump', id })
      setTool('select')
    }
  }

  function onPlotPointerDown(e: ReactPointerEvent<SVGRectElement>) {
    if (e.button === 2) return
    if (tool === 'select') {
      setSelection(null)
      return
    }
    e.currentTarget.setPointerCapture(e.pointerId)
    placeFromClick(e.clientX, e.clientY)
  }

  function clearLongPress() {
    if (longPressTimer.current != null) {
      window.clearTimeout(longPressTimer.current)
      longPressTimer.current = null
    }
    longPressOrigin.current = null
  }

  function snapMenuYear(rawYear: number) {
    let year = Math.max(0, Math.min(maxYear, rawYear))
    let nearestHandle: number | null = null
    let best = Infinity
    for (const handle of handles) {
      const dist = Math.abs(handle - year)
      if (dist < best && dist <= 0.45) {
        best = dist
        nearestHandle = handle
        year = handle
      }
    }
    return { year, nearestHandle }
  }

  function openContextMenu(clientX: number, clientY: number) {
    const { year } = snapMenuYear(yearAt(clientX))
    const date = clampLumpDate(
      loan,
      yearToIsoDate(loan.startDate, year, loan.frequency),
    )
    setRateDraft(null)
    setMenu({
      x: clientX,
      y: clientY,
      date,
      year: isoDateToYear(loan.startDate, date, loan.frequency, maxPeriods),
    })
  }

  function updateMenuDate(nextDate: string) {
    const date = clampLumpDate(loan, nextDate)
    const year = isoDateToYear(loan.startDate, date, loan.frequency, maxPeriods)
    setRateDraft(null)
    setMenu((current) => (current ? { ...current, date, year } : current))
  }

  function applyMenuRate(ratePercent: number) {
    if (!menu || !Number.isFinite(ratePercent)) return
    const year = Math.round(menu.year)
    applyRate(year, ratePercent / 100)
    const date = clampLumpDate(
      loan,
      yearToIsoDate(loan.startDate, year, loan.frequency),
    )
    setMenu((current) =>
      current
        ? {
            ...current,
            date,
            year: isoDateToYear(loan.startDate, date, loan.frequency, maxPeriods),
          }
        : current,
    )
  }

  const menuAnchor = menu ? `${Math.round(menu.x)}:${Math.round(menu.y)}` : null

  useEffect(() => {
    if (!menuAnchor) return

    const frame = window.requestAnimationFrame(() => {
      rateInputRef.current?.focus({ preventScroll: true })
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
    }
  }, [menuAnchor])

  const menuRate =
    menu != null
      ? pathRate(loan.path, loan.termRates, product, menu.year).rate
      : null
  const menuHandleYear =
    menu != null
      ? handles.find((year) => Math.abs(year - menu.year) <= 0.45) ?? null
      : null
  const menuLumps =
    menu != null
      ? lumps.filter((lump) => {
          const y = isoDateToYear(loan.startDate, lump.date, loan.frequency, maxPeriods)
          return Math.abs(y - menu.year) < 0.51 / paymentsPerYear(loan.frequency)
        })
      : []
  const menuSchedule =
    menu != null && result ? nearestSchedulePoint(result, menu.date) : null
  const firstDate = loan.startDate
  const lastDate = clampLumpDate(
    loan,
    yearToIsoDate(loan.startDate, maxYear, loan.frequency),
  )

  function startRateDrag(year: number, e: ReactPointerEvent<SVGCircleElement>) {
    e.stopPropagation()
    e.currentTarget.setPointerCapture(e.pointerId)
    setSelection({ kind: 'rate', year, product })
    setTool('select')
    const target = e.currentTarget
    const onMove = (ev: PointerEvent) => {
      applyRate(year, rateAt(ev.clientY))
    }
    const onUp = () => {
      target.releasePointerCapture(e.pointerId)
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
  }

  const selectedLump =
    selection?.kind === 'lump' ? lumps.find((l) => l.id === selection.id) : null
  const selectedRateYear = selection?.kind === 'rate' ? selection.year : null
  const selectedRate =
    selectedRateYear != null
      ? series.find((p) => p.year === selectedRateYear)?.rate ??
        loan.termRates[product]
      : null

  const horizon = loan.horizonYears ?? 5
  const totalsBlocked = !result

  return (
    <section className="timeline-stage" aria-labelledby={labelId}>
      <div className="timeline-head">
        <div>
          <p className="estimate-label">Estimate only</p>
          <h2 id={labelId}>Rate path over time</h2>
          <p className="panel-lead">
            A story you chose, not a bank forecast. Drag rate points, or arm a tool and click
            the chart to place a rate change or lump sum. Right-click (or long-press) to inspect
            a date and nudge it.
          </p>
        </div>
        <div className="timeline-tools" role="toolbar" aria-label="Timeline tools">
          <button
            type="button"
            className="btn"
            aria-pressed={tool === 'select'}
            onClick={() => setTool('select')}
          >
            Select
          </button>
          <button
            type="button"
            className="btn btn-primary"
            aria-pressed={tool === 'add-rate'}
            onClick={() => setTool('add-rate')}
          >
            Add rate change
          </button>
          <button
            type="button"
            className="btn"
            aria-pressed={tool === 'add-lump'}
            onClick={() => setTool('add-lump')}
          >
            Add lump sum
          </button>
        </div>
      </div>

      <div className="path-tabs" role="radiogroup" aria-label="Rate path story">
        {(
          [
            ['flat', 'Flat'],
            ['rising', 'Rising'],
            ['falling', 'Falling'],
            ['custom', 'Custom'],
          ] as const
        ).map(([kind, label]) => (
          <button
            key={kind}
            type="button"
            role="radio"
            aria-checked={loan.path.kind === kind}
            onClick={() =>
              onChange({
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

      {(loan.path.kind === 'rising' || loan.path.kind === 'falling') && (
        <div className="timeline-step field">
          <label htmlFor="timeline-step">Step (pp per year)</label>
          <input
            id="timeline-step"
            type="number"
            step="0.05"
            min="0"
            max="5"
            value={((loan.path.step ?? 0.0025) * 100).toFixed(2)}
            onChange={(e) =>
              onChange({
                path: {
                  ...loan.path,
                  step: (Number(e.target.value) || 0) / 100,
                },
              })
            }
          />
        </div>
      )}

      <div className="timeline-products" role="radiogroup" aria-label="Focus product">
        {FOCUS_PRODUCTS.map((p) => (
          <button
            key={p}
            type="button"
            role="radio"
            aria-checked={product === p}
            onClick={() => {
              setProduct(p)
              setSelection(null)
            }}
          >
            {PRODUCT_LABELS[p]}
          </button>
        ))}
      </div>

      <div
        className={`timeline-frame${tool !== 'select' ? ' timeline-frame--armed' : ''}`}
        data-tool={tool}
        onContextMenu={(event) => {
          event.preventDefault()
          openContextMenu(event.clientX, event.clientY)
        }}
        onTouchStart={(event) => {
          if (event.touches.length !== 1) return
          const touch = event.touches[0]!
          clearLongPress()
          longPressOrigin.current = { x: touch.clientX, y: touch.clientY }
          longPressTimer.current = window.setTimeout(() => {
            const origin = longPressOrigin.current
            if (!origin) return
            openContextMenu(origin.x, origin.y)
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
        <svg
          ref={svgRef}
          className="timeline-svg"
          viewBox={`0 0 ${width} ${height}`}
          width="100%"
          height={height}
          role="img"
          aria-label={`${PRODUCT_LABELS[product]} rate path from year 0 to ${maxYear}`}
        >
          <defs>
            <linearGradient id={`${labelId}-fill`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#0f4c3a" stopOpacity="0.22" />
              <stop offset="100%" stopColor="#0f4c3a" stopOpacity="0.02" />
            </linearGradient>
          </defs>

          {/* Grid */}
          {Array.from({ length: maxYear + 1 }, (_, y) => (
            <g key={`gx-${y}`}>
              <line
                x1={xAt(y)}
                x2={xAt(y)}
                y1={PAD.top}
                y2={PAD.top + plotH}
                stroke="#d5e0d9"
                strokeDasharray={y === 0 ? undefined : '3 4'}
              />
              <text
                x={xAt(y)}
                y={PAD.top + plotH + 18}
                textAnchor="middle"
                className="timeline-axis-label"
              >
                Y{y}
              </text>
            </g>
          ))}
          {[0, 0.25, 0.5, 0.75, 1].map((t) => {
            const rate = yMin + t * (yMax - yMin)
            const y = yAt(rate)
            return (
              <g key={`gy-${t}`}>
                <line
                  x1={PAD.left}
                  x2={PAD.left + plotW}
                  y1={y}
                  y2={y}
                  stroke="#d5e0d9"
                  strokeDasharray="2 4"
                />
                <text
                  x={PAD.left - 8}
                  y={y + 4}
                  textAnchor="end"
                  className="timeline-axis-label"
                >
                  {(rate * 100).toFixed(1)}%
                </text>
              </g>
            )
          })}

          <path d={areaPath} fill={`url(#${labelId}-fill)`} className={reducedMotion ? undefined : 'timeline-area'} />
          <path
            d={linePath}
            fill="none"
            stroke="#0f4c3a"
            strokeWidth={2.5}
            strokeLinejoin="round"
            strokeLinecap="round"
            pathLength={1}
            className={reducedMotion ? undefined : 'timeline-line'}
          />

          {/* Hit target */}
          <rect
            x={PAD.left}
            y={PAD.top}
            width={plotW}
            height={plotH + LUMP_BAND}
            fill="transparent"
            className="timeline-hit"
            style={{ cursor: tool === 'select' ? 'default' : 'crosshair' }}
            onPointerDown={onPlotPointerDown}
            onPointerMove={(e) => setHoverYear(yearAt(e.clientX))}
            onPointerLeave={() => setHoverYear(null)}
          />

          {tool !== 'select' && hoverYear != null && (
            <line
              x1={xAt(hoverYear)}
              x2={xAt(hoverYear)}
              y1={PAD.top}
              y2={PAD.top + plotH + LUMP_BAND}
              stroke="#c45c26"
              strokeDasharray="4 3"
              pointerEvents="none"
            />
          )}

          {/* Rate handles */}
          {handles.map((year) => {
            const rate = series.find((p) => p.year === year)?.rate ?? loan.termRates[product]
            const selected =
              selection?.kind === 'rate' &&
              selection.year === year &&
              selection.product === product
            return (
              <g key={`h-${year}`}>
                <circle
                  cx={xAt(year)}
                  cy={yAt(rate)}
                  r={selected ? 9 : 7}
                  fill="#fff"
                  stroke={selected ? '#c45c26' : '#0f4c3a'}
                  strokeWidth={2.5}
                  className="timeline-handle"
                  style={{ cursor: 'ns-resize', touchAction: 'none' }}
                  onPointerDown={(e) => startRateDrag(year, e)}
                  role="button"
                  tabIndex={0}
                  aria-label={`Year ${year} ${PRODUCT_LABELS[product]} ${formatRate(rate)}. Drag to change.`}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault()
                      setSelection({ kind: 'rate', year, product })
                    }
                    if (e.key === 'ArrowUp') {
                      e.preventDefault()
                      applyRate(year, rate + 0.001)
                    }
                    if (e.key === 'ArrowDown') {
                      e.preventDefault()
                      applyRate(year, rate - 0.001)
                    }
                  }}
                />
                <text
                  x={xAt(year)}
                  y={yAt(rate) - 14}
                  textAnchor="middle"
                  className="timeline-handle-label"
                  pointerEvents="none"
                >
                  {formatRate(rate)}
                </text>
              </g>
            )
          })}

          {/* Lump rail */}
          <line
            x1={PAD.left}
            x2={PAD.left + plotW}
            y1={PAD.top + plotH + LUMP_BAND / 2}
            y2={PAD.top + plotH + LUMP_BAND / 2}
            stroke="#9eb0a6"
            strokeWidth={1}
          />
          <text
            x={PAD.left}
            y={PAD.top + plotH + LUMP_BAND + 28}
            className="timeline-axis-label"
          >
            Lump sums
          </text>
          {lumps.map((lump) => {
            const year = isoDateToYear(loan.startDate, lump.date, loan.frequency, maxPeriods)
            const cx = xAt(Math.min(maxYear, year))
            const cy = PAD.top + plotH + LUMP_BAND / 2
            const selected = selection?.kind === 'lump' && selection.id === lump.id
            return (
              <g key={lump.id}>
                <polygon
                  points={`${cx},${cy - 8} ${cx + 8},${cy} ${cx},${cy + 8} ${cx - 8},${cy}`}
                  fill={selected ? '#c45c26' : '#0f4c3a'}
                  stroke="#fff"
                  strokeWidth={2}
                  className="timeline-lump"
                  style={{ cursor: 'pointer' }}
                  onPointerDown={(e) => {
                    e.stopPropagation()
                    setSelection({ kind: 'lump', id: lump.id })
                    setTool('select')
                  }}
                  role="button"
                  tabIndex={0}
                  aria-label={`Lump sum ${formatMoney(lump.amount)} on ${formatNzDate(lump.date)}`}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault()
                      setSelection({ kind: 'lump', id: lump.id })
                    }
                  }}
                />
              </g>
            )
          })}

          {menu && menuRate != null && (
            <g className="timeline-ctx-mark" pointerEvents="none" aria-hidden="true">
              <line
                x1={xAt(menu.year)}
                x2={xAt(menu.year)}
                y1={PAD.top}
                y2={PAD.top + plotH + LUMP_BAND}
                stroke="#c45c26"
                strokeWidth={1.5}
                strokeDasharray="5 4"
              />
              <polygon
                points={`${xAt(menu.year)},${PAD.top - 2} ${xAt(menu.year) - 7},${PAD.top - 12} ${xAt(menu.year) + 7},${PAD.top - 12}`}
                fill="#c45c26"
              />
              <circle
                cx={xAt(menu.year)}
                cy={yAt(menuRate)}
                r={7}
                fill="#c45c26"
                stroke="#fff"
                strokeWidth={2.5}
              />
            </g>
          )}
        </svg>
        {tool !== 'select' && (
          <p className="timeline-hint" role="status">
            {tool === 'add-rate'
              ? 'Click the chart to place a rate change at that year.'
              : 'Click the chart to place a lump sum near that date.'}
          </p>
        )}
      </div>

      {menu && menuRate != null && (
        <div
          ref={menuRef}
          className="chart-context-menu chart-context-menu--timeline"
          role="dialog"
          aria-modal="true"
          aria-labelledby={menuHeadingId}
          style={{ left: menu.x, top: menu.y }}
        >
          <div className="chart-context-menu__head">
            <h4 id={menuHeadingId}>
              {menuHandleYear != null
                ? `Rate at year ${menuHandleYear}`
                : `Inspect · year ${menu.year.toFixed(1)}`}
            </h4>
            <button
              type="button"
              className="btn btn-ghost chart-context-menu__close"
              onClick={() => setMenu(null)}
              aria-label="Close"
            >
              ×
            </button>
          </div>

          <div className="chart-context-menu__date">
            <span className="chart-context-menu__label" id={`${menuHeadingId}-date-label`}>
              Date
            </span>
            <div
              className="chart-context-menu__date-controls"
              role="group"
              aria-labelledby={`${menuHeadingId}-date-label`}
            >
              <button
                type="button"
                className="chart-context-menu__step"
                aria-label="Earlier date"
                disabled={menu.date <= firstDate}
                onClick={() => updateMenuDate(addPeriods(menu.date, -1, loan.frequency))}
              >
                ‹
              </button>
              <input
                ref={dateInputRef}
                id={`${menuHeadingId}-date`}
                type="date"
                min={firstDate}
                max={lastDate}
                value={menu.date}
                onChange={(event) => updateMenuDate(event.target.value)}
              />
              <button
                type="button"
                className="chart-context-menu__step"
                aria-label="Later date"
                disabled={menu.date >= lastDate}
                onClick={() => updateMenuDate(addPeriods(menu.date, 1, loan.frequency))}
              >
                ›
              </button>
            </div>
          </div>

          <label className="chart-context-menu__rate" htmlFor={`${menuHeadingId}-rate`}>
            <span className="chart-context-menu__label">
              {PRODUCT_LABELS[product]} (% p.a.)
            </span>
            <input
              ref={rateInputRef}
              id={`${menuHeadingId}-rate`}
              inputMode="decimal"
              value={rateDraft ?? (menuRate * 100).toFixed(2)}
              onChange={(event) => setRateDraft(event.target.value)}
              onBlur={() => {
                if (rateDraft == null) return
                const n = Number(rateDraft)
                setRateDraft(null)
                if (!Number.isFinite(n)) return
                applyMenuRate(n)
              }}
              onKeyDown={(event) => {
                if (event.key !== 'Enter') return
                event.currentTarget.blur()
              }}
            />
          </label>
          <p className="chart-context-menu__meta">
            {formatNzDate(menu.date)}
            {menuHandleYear != null
              ? ' · existing rate point'
              : ' · editing pins a rate at the nearest year'}
          </p>

          {(menuSchedule || menuLumps.length > 0) && (
            <ul className="chart-context-menu__list">
              {menuSchedule && (
                <>
                  <li>
                    <span className="chart-context-menu__name">Repayment</span>
                    <span className="chart-context-menu__value">
                      {formatMoney(menuSchedule.repayment)}
                    </span>
                  </li>
                  <li>
                    <span className="chart-context-menu__name">Balance</span>
                    <span className="chart-context-menu__value">
                      {formatMoney(menuSchedule.balance)}
                    </span>
                  </li>
                </>
              )}
              {menuLumps.map((lump) => (
                <li key={lump.id}>
                  <span className="chart-context-menu__name">
                    Lump {formatNzDate(lump.date)}
                  </span>
                  <span className="chart-context-menu__value">{formatMoney(lump.amount)}</span>
                </li>
              ))}
            </ul>
          )}

          <div className="chart-context-menu__actions">
            {menuHandleYear != null && menuHandleYear > 0 && (
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => {
                  const next = clearRateAtYear(
                    loan.path,
                    loan.termRates,
                    menuHandleYear,
                    product,
                    maxYear,
                  )
                  if (next) onChange({ path: next })
                  setSelection(null)
                  setMenu(null)
                }}
              >
                Delete rate point
              </button>
            )}
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => {
                const id = newLumpId()
                const portionId =
                  loan.portions.find((p) => p.type === 'floating')?.id ??
                  loan.portions[0]?.id ??
                  'p1'
                onChange({
                  lumpSums: upsertLump(lumps, {
                    id,
                    date: menu.date,
                    amount: 10000,
                    portionId,
                  }),
                })
                setSelection({ kind: 'lump', id })
                setTool('select')
                setMenu(null)
              }}
            >
              Add lump sum here
            </button>
          </div>
        </div>
      )}

      {totalsBlocked ? (
        <p className="empty-state" role="status">
          Fix portion totals so they sum to the loan, then interest and total cost appear here.
        </p>
      ) : (
        <dl className="timeline-totals" aria-label="Your structure totals">
          <div>
            <dt>Interest over {horizon}y</dt>
            <dd>{formatMoney(result.totalInterestHorizon)}</dd>
          </div>
          <div>
            <dt>Interest full term</dt>
            <dd>{formatMoney(result.totalInterestFull)}</dd>
          </div>
          <div>
            <dt>Total cost</dt>
            <dd>{formatMoney(loan.amount + result.totalInterestFull)}</dd>
          </div>
          <div>
            <dt>Peak repayment</dt>
            <dd>{formatMoney(result.repaymentMax)}</dd>
          </div>
        </dl>
      )}

      {selection?.kind === 'rate' && selectedRate != null && selectedRateYear != null && (
        <div className="timeline-inspector panel panel--sheet" role="region" aria-label="Rate change">
          <h3>Rate change · year {selectedRateYear}</h3>
          <div className="field-grid">
            <div className="field">
              <label htmlFor="tl-rate-year">Year</label>
              <input
                id="tl-rate-year"
                type="number"
                min={0}
                max={maxYear}
                value={selectedRateYear}
                disabled={selectedRateYear === 0}
                onChange={(e) => {
                  const nextYear = Number(e.target.value)
                  if (!Number.isFinite(nextYear)) return
                  const cleared = clearRateAtYear(
                    loan.path,
                    loan.termRates,
                    selectedRateYear,
                    product,
                    maxYear,
                  )
                  if (!cleared && selectedRateYear !== 0) return
                  const basePath = cleared ?? loan.path
                  const next = setRateAtYear(
                    basePath,
                    loan.termRates,
                    nextYear,
                    product,
                    selectedRate,
                    maxYear,
                  )
                  onChange({
                    path: next.path,
                    ...(next.termRates ? { termRates: next.termRates } : {}),
                  })
                  setSelection({ kind: 'rate', year: Math.round(nextYear), product })
                }}
              />
            </div>
            <div className="field">
              <label htmlFor="tl-rate-value">{PRODUCT_LABELS[product]} (% p.a.)</label>
              <input
                id="tl-rate-value"
                inputMode="decimal"
                value={(selectedRate * 100).toFixed(2)}
                onChange={(e) => {
                  const n = Number(e.target.value)
                  if (!Number.isFinite(n)) return
                  applyRate(selectedRateYear, n / 100)
                }}
              />
            </div>
          </div>
          <div className="inline-actions" style={{ marginTop: '0.65rem' }}>
            {selectedRateYear > 0 && (
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => {
                  const next = clearRateAtYear(
                    loan.path,
                    loan.termRates,
                    selectedRateYear,
                    product,
                    maxYear,
                  )
                  if (next) onChange({ path: next })
                  setSelection(null)
                }}
              >
                Delete rate change
              </button>
            )}
            <button type="button" className="btn btn-ghost" onClick={() => setSelection(null)}>
              Done
            </button>
          </div>
        </div>
      )}

      {selection?.kind === 'lump' && selectedLump && (
        <div className="timeline-inspector panel panel--sheet" role="region" aria-label="Lump sum">
          <h3>Lump sum</h3>
          <div className="field-grid">
            <div className="field">
              <label htmlFor="tl-lump-date">Date</label>
              <input
                id="tl-lump-date"
                type="date"
                value={selectedLump.date}
                onChange={(e) => {
                  const date = clampLumpDate(loan, e.target.value)
                  onChange({
                    lumpSums: upsertLump(lumps, { ...selectedLump, date }),
                  })
                }}
              />
            </div>
            <div className="field">
              <label htmlFor="tl-lump-amount">Amount</label>
              <MoneyInput
                id="tl-lump-amount"
                value={selectedLump.amount}
                onValueChange={(n) => {
                  if (n == null) return
                  onChange({
                    lumpSums: upsertLump(lumps, { ...selectedLump, amount: n }),
                  })
                }}
              />
            </div>
            <div className="field">
              <label htmlFor="tl-lump-portion">Portion</label>
              <select
                id="tl-lump-portion"
                value={selectedLump.portionId}
                onChange={(e) =>
                  onChange({
                    lumpSums: upsertLump(lumps, {
                      ...selectedLump,
                      portionId: e.target.value,
                    }),
                  })
                }
              >
                {loan.portions.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="inline-actions" style={{ marginTop: '0.65rem' }}>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => {
                onChange({ lumpSums: removeLump(lumps, selectedLump.id) })
                setSelection(null)
              }}
            >
              Delete lump sum
            </button>
            <button type="button" className="btn btn-ghost" onClick={() => setSelection(null)}>
              Done
            </button>
          </div>
          <label className="checkbox-row" style={{ marginTop: '0.75rem' }}>
            <span className="checkbox-hit">
              <input
                type="checkbox"
                checked={!!loan.recalculateAfterLump}
                onChange={(e) => onChange({ recalculateAfterLump: e.target.checked })}
              />
            </span>
            <span>
              After a lump sum, recalculate the repayment to keep the original term (default is
              keep the repayment and finish earlier).
            </span>
          </label>
        </div>
      )}
    </section>
  )
}

function nearestSchedulePoint(result: StrategyResult, isoDate: string) {
  const series = result.repaymentSeries
  if (series.length === 0) return null
  const target = Date.parse(isoDate)
  let best = series[0]!
  let bestDist = Math.abs(Date.parse(best.date) - target)
  for (const point of series) {
    const dist = Math.abs(Date.parse(point.date) - target)
    if (dist < bestDist) {
      best = point
      bestDist = dist
    }
  }
  return best
}

import { describe, expect, it } from 'vitest'
import { DEFAULT_TERM_RATES } from './defaults'
import {
  buildRateSeries,
  clearRateAtYear,
  pathYearCap,
  rateHandleYears,
  setRateAtYear,
  snapshotPathToCustom,
} from './timeline'

describe('timeline path helpers', () => {
  it('builds a rising series', () => {
    const series = buildRateSeries(
      { kind: 'rising', step: 0.0025 },
      DEFAULT_TERM_RATES,
      '1y',
      3,
    )
    expect(series).toHaveLength(4)
    expect(series[0]!.rate).toBeCloseTo(DEFAULT_TERM_RATES['1y'], 6)
    expect(series[1]!.rate).toBeCloseTo(DEFAULT_TERM_RATES['1y'] + 0.0025, 6)
  })

  it('snapshots rising into editable custom handles', () => {
    const custom = snapshotPathToCustom(
      { kind: 'rising', step: 0.0025 },
      DEFAULT_TERM_RATES,
      2,
    )
    expect(custom.kind).toBe('custom')
    expect(rateHandleYears(custom, '1y', 2)).toEqual([0])
    const edited = setRateAtYear(custom, DEFAULT_TERM_RATES, 2, '1y', 0.06, 2)
    expect(edited.path.kind).toBe('custom')
    expect(rateHandleYears(edited.path, '1y', 2)).toEqual([0, 2])
    expect(edited.path.customGrid?.[2]?.['1y']).toBeCloseTo(0.06, 6)
  })

  it('clears a later year handle and keeps year 0', () => {
    const withPoint = setRateAtYear(
      { kind: 'flat' },
      DEFAULT_TERM_RATES,
      3,
      '1y',
      0.055,
      5,
    )
    const cleared = clearRateAtYear(withPoint.path, DEFAULT_TERM_RATES, 3, '1y', 5)
    expect(cleared?.customGrid?.[3]?.['1y']).toBeUndefined()
    expect(clearRateAtYear(withPoint.path, DEFAULT_TERM_RATES, 0, '1y', 5)).toBeNull()
  })

  it('caps path years between 1 and 10', () => {
    expect(pathYearCap({ termYears: 30, termMonths: 0, horizonYears: 5 })).toBe(10)
    expect(pathYearCap({ termYears: 2, termMonths: 0, horizonYears: 3 })).toBe(3)
  })
})

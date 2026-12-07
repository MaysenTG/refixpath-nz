import { describe, expect, it } from 'vitest'
import {
  formatMoneyInput,
  formatMoneyInputValue,
  moneyInputCaretFromNumericIndex,
  moneyInputNumericIndex,
  parseMoneyInput,
} from './format'

describe('formatMoneyInput', () => {
  it('adds $ and commas while typing whole dollars', () => {
    expect(formatMoneyInput('5')).toBe('$5')
    expect(formatMoneyInput('50')).toBe('$50')
    expect(formatMoneyInput('500')).toBe('$500')
    expect(formatMoneyInput('5000')).toBe('$5,000')
    expect(formatMoneyInput('500000')).toBe('$500,000')
    expect(formatMoneyInput('$500000')).toBe('$500,000')
  })

  it('keeps a trailing decimal for cents in progress', () => {
    expect(formatMoneyInput('3217.')).toBe('$3,217.')
    expect(formatMoneyInput('3217.5')).toBe('$3,217.5')
    expect(formatMoneyInput('3217.50')).toBe('$3,217.50')
  })
})

describe('formatMoneyInputValue', () => {
  it('formats stored amounts without forced .00', () => {
    expect(formatMoneyInputValue(500000)).toBe('$500,000')
    expect(formatMoneyInputValue(3217.5)).toBe('$3,217.50')
  })
})

describe('parseMoneyInput', () => {
  it('parses formatted currency', () => {
    expect(parseMoneyInput('$500,000')).toBe(500000)
    expect(parseMoneyInput('$3,217.50')).toBe(3217.5)
    expect(parseMoneyInput('')).toBeNull()
  })
})

describe('money input caret helpers', () => {
  it('restores caret after commas are inserted', () => {
    const typed = '$9999'
    const caret = typed.length
    const index = moneyInputNumericIndex(typed, caret)
    const formatted = formatMoneyInput(typed)
    expect(formatted).toBe('$9,999')
    expect(moneyInputCaretFromNumericIndex(formatted, index)).toBe(formatted.length)
  })
})

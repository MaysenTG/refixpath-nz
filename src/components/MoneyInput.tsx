import { useEffect, useRef, useState, type InputHTMLAttributes } from 'react'
import {
  formatMoneyInput,
  formatMoneyInputValue,
  moneyInputCaretFromNumericIndex,
  moneyInputNumericIndex,
  parseMoneyInput,
} from '../engine'

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'type' | 'inputMode'> & {
  value: number | null | undefined
  onValueChange: (value: number | null) => void
  /** When true, a stored 0 renders as an empty field (optional amounts). */
  emptyWhenZero?: boolean
}

export function MoneyInput({
  value,
  onValueChange,
  emptyWhenZero = false,
  onBlur,
  onFocus,
  ...rest
}: Props) {
  const inputRef = useRef<HTMLInputElement>(null)
  const focusedRef = useRef(false)
  const [text, setText] = useState(() => displayFromValue(value, emptyWhenZero))

  useEffect(() => {
    if (focusedRef.current) return
    setText(displayFromValue(value, emptyWhenZero))
  }, [value, emptyWhenZero])

  return (
    <input
      {...rest}
      ref={inputRef}
      inputMode="decimal"
      value={text}
      onFocus={(e) => {
        focusedRef.current = true
        onFocus?.(e)
      }}
      onBlur={(e) => {
        focusedRef.current = false
        const parsed = parseMoneyInput(text)
        if (parsed == null && !emptyWhenZero && value != null && Number.isFinite(value)) {
          setText(formatMoneyInputValue(value))
        } else {
          setText(displayFromValue(parsed, emptyWhenZero))
        }
        onBlur?.(e)
      }}
      onChange={(e) => {
        const input = e.target
        const nextRaw = input.value
        if (nextRaw.trim() === '') {
          setText('')
          onValueChange(null)
          return
        }

        const numericIndex = moneyInputNumericIndex(nextRaw, input.selectionStart ?? nextRaw.length)
        const formatted = formatMoneyInput(nextRaw)
        setText(formatted)
        onValueChange(parseMoneyInput(formatted))

        requestAnimationFrame(() => {
          const el = inputRef.current
          if (!el) return
          const caret = moneyInputCaretFromNumericIndex(formatted, numericIndex)
          el.setSelectionRange(caret, caret)
        })
      }}
    />
  )
}

function displayFromValue(value: number | null | undefined, emptyWhenZero: boolean): string {
  if (value == null || !Number.isFinite(value)) return ''
  if (emptyWhenZero && value === 0) return ''
  return formatMoneyInputValue(value)
}

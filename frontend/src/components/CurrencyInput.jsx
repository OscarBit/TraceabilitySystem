import React, { useLayoutEffect, useRef, useState } from 'react';
import { formatCOP, formatCOPLive, parseCOPInput } from '../utils/currency';

export default function CurrencyInput({
  id,
  'aria-label': ariaLabel,
  placeholder = 'Ej: $60,000.00 COP',
  disabled = false,
  className = '',
  value,
  onChange,
}) {
  const [isFocused, setIsFocused] = useState(false);
  const inputRef = useRef(null);
  const pendingCaretTokensRef = useRef(null);

  const rawValue = value == null ? '' : String(value);
  const formatted = formatCOP(rawValue);
  const liveFormatted = formatCOPLive(rawValue);
  const displayValue = isFocused
    ? liveFormatted
    : rawValue !== '' && formatted !== '-'
      ? formatted
      : '';

  useLayoutEffect(() => {
    if (!isFocused || pendingCaretTokensRef.current == null || !inputRef.current) {
      return;
    }
    const targetTokens = pendingCaretTokensRef.current;
    pendingCaretTokensRef.current = null;

    let pos = 0;
    if (targetTokens === 0 && displayValue.startsWith('$')) {
      pos = 1;
    } else {
      let seen = 0;
      while (pos < displayValue.length && seen < targetTokens) {
        if (/[0-9.]/.test(displayValue[pos])) {
          seen += 1;
        }
        pos += 1;
      }
    }
    try {
      inputRef.current.setSelectionRange(pos, pos);
    } catch {
      // Ignorar en entornos sin soporte de selección
    }
  }, [displayValue, isFocused]);

  const handleChange = (e) => {
    const rawInput = e.target.value;
    const selStart = e.target.selectionStart;
    if (selStart != null) {
      const before = rawInput.slice(0, selStart);
      pendingCaretTokensRef.current = (before.match(/[0-9.]/g) || []).length;
    }
    const clean = parseCOPInput(rawInput);
    onChange?.(clean);
  };

  return (
    <input
      ref={inputRef}
      id={id}
      type="text"
      inputMode="decimal"
      aria-label={ariaLabel}
      placeholder={placeholder}
      disabled={disabled}
      className={className}
      value={displayValue}
      onFocus={() => setIsFocused(true)}
      onBlur={() => setIsFocused(false)}
      onChange={handleChange}
    />
  );
}

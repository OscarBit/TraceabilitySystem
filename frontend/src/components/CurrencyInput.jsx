import React, { useState } from 'react';
import { formatCOP, parseCOPInput } from '../utils/currency';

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

  const rawValue = value == null ? '' : String(value);
  const formatted = formatCOP(rawValue);
  const displayValue = isFocused
    ? rawValue
    : rawValue !== '' && formatted !== '-'
      ? formatted
      : '';

  const handleChange = (e) => {
    const clean = parseCOPInput(e.target.value);
    onChange?.(clean);
  };

  return (
    <input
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

import React from 'react';

const extractRucomDigits = (val) => {
  if (val == null) return '';
  return String(val)
    .trim()
    .replace(/^rucom[-\s]*/i, '')
    .replace(/\D/g, '');
};

export default function RucomInput({
  id,
  'aria-label': ariaLabel,
  placeholder = 'Ej: 987654321012',
  disabled = false,
  className = '',
  inputClassName = 'p-2 bg-input text-foreground',
  value,
  onChange,
}) {
  const digits = extractRucomDigits(value);

  const handleChange = (e) => {
    const clean = extractRucomDigits(e.target.value);
    onChange?.(clean ? `RUCOM-${clean}` : '');
  };

  return (
    <div
      className={`flex items-stretch overflow-hidden rounded-lg border border-border focus-within:border-blue-500 ${className}`}
    >
      <span className="px-2.5 bg-gray-800/80 border-r border-border text-gray-300 font-mono text-sm font-semibold flex items-center select-none shrink-0">
        RUCOM-
      </span>
      <input
        id={id}
        type="text"
        inputMode="numeric"
        aria-label={ariaLabel}
        placeholder={placeholder}
        disabled={disabled}
        value={digits}
        onChange={handleChange}
        className={`w-full min-w-0 font-mono outline-none ${inputClassName}`}
      />
    </div>
  );
}

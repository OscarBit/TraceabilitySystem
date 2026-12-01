/**
 * Formatea un valor numérico en pesos colombianos con estándar en-US: `$60,000.00 COP`.
 * Retorna `'-'` si el valor es nulo, vacío o no numérico.
 */
export function formatCOP(val) {
  if (val == null || val === '' || Number.isNaN(Number(val))) {
    return '-';
  }
  const formatted = new Intl.NumberFormat('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number(val));
  return `$${formatted} COP`;
}

/**
 * Limpia una entrada de texto monetaria dejando solo dígitos y un único punto decimal.
 */
export function parseCOPInput(raw) {
  if (raw == null) return '';
  const cleaned = String(raw).replace(/[^0-9.]/g, '');
  const firstDotIndex = cleaned.indexOf('.');
  if (firstDotIndex === -1) return cleaned;
  return (
    cleaned.slice(0, firstDotIndex + 1) +
    cleaned.slice(firstDotIndex + 1).replace(/\./g, '')
  );
}

import { QRCodeSVG } from 'qrcode.react';

/**
 * Cuadrícula compacta de etiquetas QR para impresión en papel adhesivo (Carta/A4).
 * Usa bordes discontinuos compartidos (gap-0) para maximizar etiquetas por hoja.
 *
 * @param {Object} props
 * @param {Array<{id: string, qrValue: string, pesoCt?: number|string|null, badge?: string, subtitle?: string, action?: import('react').ReactNode}>} props.items
 * @param {number} [props.qrSize=56]
 * @param {string} [props.dataTestId='qr-print-grid']
 * @param {'dark'|'light'} [props.theme='dark']
 */
export default function QrPrintGrid({
  items = [],
  qrSize = 56,
  dataTestId = 'qr-print-grid',
  theme = 'dark',
}) {
  if (!items || items.length === 0) return null;

  const isLight = theme === 'light';

  return (
    <div
      data-testid={dataTestId}
      className={`grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 print:grid-cols-5 gap-0 border-t border-l border-dashed ${
        isLight
          ? 'border-slate-500 print:border-black'
          : 'border-gray-600 print:border-black'
      }`}
    >
      {items.map((item) => {
        const hasPeso = item.pesoCt != null && item.pesoCt !== '';
        return (
          <div
            key={item.id}
            className={`border-r border-b border-dashed p-1.5 print:p-1 flex items-center gap-1.5 break-inside-avoid ${
              isLight
                ? 'border-slate-500 bg-white print:border-black'
                : 'border-gray-600 bg-gray-900/40 print:bg-white print:border-black'
            }`}
          >
            <div className="bg-white p-0.5 shrink-0 leading-none">
              <QRCodeSVG value={item.qrValue} size={qrSize} marginSize={0} />
            </div>
            <div className="min-w-0 flex flex-col justify-center leading-tight">
              <span
                className={`font-mono text-[9px] font-bold break-all ${
                  isLight
                    ? 'text-slate-950 print:text-black'
                    : 'text-blue-300 print:text-black'
                }`}
              >
                {item.id}
              </span>
              {hasPeso && (
                <span
                  className={`font-mono text-[9px] font-semibold ${
                    isLight
                      ? 'text-slate-800 print:text-black'
                      : 'text-gray-200 print:text-black'
                  }`}
                >
                  {item.pesoCt} ct
                </span>
              )}
              {item.badge && (
                <span
                  className={`text-[8px] font-semibold ${
                    isLight
                      ? 'text-emerald-800 print:text-black'
                      : 'text-emerald-400 print:text-black'
                  }`}
                >
                  {item.badge}
                </span>
              )}
              {item.subtitle && (
                <span
                  className={`text-[8px] truncate ${
                    isLight
                      ? 'text-slate-600 print:text-gray-800'
                      : 'text-gray-400 print:text-gray-800'
                  }`}
                >
                  {item.subtitle}
                </span>
              )}
              {item.action && (
                <div className="print:hidden mt-0.5">{item.action}</div>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

import React, { useState, useEffect } from 'react';
import { flushSync } from 'react-dom';
import { QRCodeSVG } from 'qrcode.react';
import QrPrintGrid from './QrPrintGrid';

function toDateInputValue(isoString) {
  if (!isoString) return '';
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return '';
  return d.toISOString().slice(0, 10);
}

function formatDateDisplay(isoString) {
  if (!isoString) return null;
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleDateString('es-CO', { year: 'numeric', month: '2-digit', day: '2-digit', timeZone: 'UTC' });
}

function formatDateTimeDisplay(isoString) {
  if (!isoString) return '-';
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return '-';
  return d.toLocaleString('es-CO', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function FormatoLoteFinaPrint({
  lote,
  piedrasQrList = [],
  appBaseUrl,
  canEditDates = false,
  onSaveDates,
  onClose,
}) {
  const [fechaProgramada, setFechaProgramada] = useState(toDateInputValue(lote?.fecha_programada_desbaste));
  const [fechaAprobacion, setFechaAprobacion] = useState(toDateInputValue(lote?.fecha_aprobacion_talla));
  const [medioAprobacion, setMedioAprobacion] = useState(lote?.aprobacion_talla_medio || '');
  const [isSaving, setIsSaving] = useState(false);
  const [printOnlyQrs, setPrintOnlyQrs] = useState(false);

  const handlePrintOnlyQrs = () => {
    flushSync(() => setPrintOnlyQrs(true));
    window.print();
    setPrintOnlyQrs(false);
  };

  useEffect(() => {
    setFechaProgramada(toDateInputValue(lote?.fecha_programada_desbaste));
    setFechaAprobacion(toDateInputValue(lote?.fecha_aprobacion_talla));
    setMedioAprobacion(lote?.aprobacion_talla_medio || '');
  }, [lote?.fecha_programada_desbaste, lote?.fecha_aprobacion_talla, lote?.aprobacion_talla_medio]);

  if (!lote) return null;

  const isLocked = lote.is_active === 0 || lote.estado_granel === 'Entregado';
  const piedras = lote.piedras || [];
  const qrById = new Map((piedrasQrList || []).map((p) => [p.id, p.qr_token]));

  const fechaDesbasteDisplay = formatDateDisplay(
    fechaProgramada ? `${fechaProgramada}T00:00:00Z` : lote.fecha_programada_desbaste
  );
  const fechaAprobacionDisplay = formatDateDisplay(
    fechaAprobacion ? `${fechaAprobacion}T00:00:00Z` : lote.fecha_aprobacion_talla
  );

  const handleSave = async (e) => {
    e.preventDefault();
    if (!onSaveDates || isSaving || isLocked) return;
    setIsSaving(true);
    try {
      await onSaveDates({
        fecha_programada_desbaste: fechaProgramada ? `${fechaProgramada}T00:00:00Z` : null,
        fecha_aprobacion_talla: fechaAprobacion ? `${fechaAprobacion}T00:00:00Z` : null,
        aprobacion_talla_medio: medioAprobacion || null,
      });
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      data-testid="formato-lote-fina"
      className="bg-white text-slate-900 p-6 sm:p-8 rounded-2xl border-2 border-slate-800 shadow-2xl space-y-6 print:border-none print:shadow-none print:rounded-none print:p-0"
    >
      {/* Barra de control y persistencia de fechas (oculta al imprimir) */}
      <div className="print:hidden space-y-4 border-b-2 border-slate-200 pb-5">
        <div className="flex flex-wrap justify-between items-center gap-3">
          <div>
            <h3 className="text-lg font-bold text-slate-900">
              Vista previa: Formato de Lote — Esmeralda Fina
            </h3>
            <p className="text-xs text-slate-600">
              Diseñado para sobre de Orden/Lote y bolsas independientes por piedra.
            </p>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-bold rounded-lg cursor-pointer"
            >
              Imprimir Formato
            </button>
            <button
              type="button"
              onClick={handlePrintOnlyQrs}
              className="px-4 py-2 bg-blue-700 hover:bg-blue-800 text-white text-sm font-bold rounded-lg cursor-pointer"
            >
              Imprimir Solo QRs (Stickers)
            </button>
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 bg-slate-700 hover:bg-slate-800 text-white text-sm font-bold rounded-lg cursor-pointer"
            >
              Cerrar Vista
            </button>
          </div>
        </div>

        {canEditDates && !isLocked && (
          <form
            onSubmit={handleSave}
            className="grid grid-cols-1 md:grid-cols-4 gap-3 bg-slate-50 border border-slate-200 rounded-xl p-4 items-end"
          >
            <div>
              <label htmlFor="fecha-prog-desbaste" className="block text-xs font-bold text-slate-700 mb-1">
                Fecha Programada Desbaste
              </label>
              <input
                id="fecha-prog-desbaste"
                type="date"
                value={fechaProgramada}
                onChange={(e) => setFechaProgramada(e.target.value)}
                className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-lg bg-white text-slate-900"
              />
            </div>
            <div>
              <label htmlFor="medio-aprobacion-talla" className="block text-xs font-bold text-slate-700 mb-1">
                Canal de Aprobación
              </label>
              <select
                id="medio-aprobacion-talla"
                value={medioAprobacion}
                onChange={(e) => setMedioAprobacion(e.target.value)}
                className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-lg bg-white text-slate-900"
              >
                <option value="">Sin registrar (llenar en papel)</option>
                <option value="Presencial">Presencial</option>
                <option value="Telefónica">Telefónica</option>
              </select>
            </div>
            <div>
              <label htmlFor="fecha-aprobacion-talla" className="block text-xs font-bold text-slate-700 mb-1">
                Fecha de Aprobación
              </label>
              <input
                id="fecha-aprobacion-talla"
                type="date"
                value={fechaAprobacion}
                onChange={(e) => setFechaAprobacion(e.target.value)}
                className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-lg bg-white text-slate-900"
              />
            </div>
            <button
              type="submit"
              disabled={isSaving}
              className="px-4 py-2 bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-sm font-bold rounded-lg cursor-pointer"
            >
              {isSaving ? 'Guardando...' : 'Guardar Fechas'}
            </button>
          </form>
        )}
      </div>

      <div className={printOnlyQrs ? 'print:hidden space-y-6' : 'space-y-6'}>
      {/* Encabezado Institucional */}
      <header className="flex flex-wrap justify-between items-start gap-4 border-b-2 border-emerald-900 pb-4">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-emerald-800">
            Tracker System · Taller de Esmeralda Fina
          </p>
          <h2 className="text-xl sm:text-2xl font-bold uppercase tracking-tight text-slate-950 mt-0.5">
            Formato de Control de Lote y Aprobación de Talla
          </h2>
        </div>
        <div className="text-right font-mono text-xs sm:text-sm space-y-0.5 border border-slate-300 rounded-lg px-3 py-2 bg-slate-50">
          <p>
            <span className="text-slate-600">OT:</span>{' '}
            <strong>{lote.orden_trabajo_id || 'Sin OT asignada'}</strong>
          </p>
          <p>
            <span className="text-slate-600">LOTE:</span>{' '}
            <strong className="text-emerald-900">{lote.id}</strong>
          </p>
        </div>
      </header>

      {/* Sección 1: Datos de Recepción + QR de Orden y QR de Lote (Para el Sobre) */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-4 border border-slate-300 rounded-xl p-4 bg-slate-50/50">
        <div className="md:col-span-2 grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Cliente / Titular</p>
            <p className="font-semibold text-slate-900">
              {lote.cliente_nombre || (lote.cliente_id ? `Cliente #${lote.cliente_id}` : '-')}
            </p>
          </div>
          <div>
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Recibido Por</p>
            <p className="font-semibold text-slate-900">
              {lote.responsable_nombre || (lote.responsable_id ? `Responsable #${lote.responsable_id}` : '-')}
            </p>
          </div>
          <div>
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Fecha de Recepción</p>
            <p className="font-semibold text-slate-900">
              {formatDateTimeDisplay(lote.orden_fecha_recepcion || lote.fecha_registro)}
            </p>
          </div>
          <div>
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Material y Total Declarado</p>
            <p className="font-semibold text-slate-900">
              {lote.tipo_piedra || 'Esmeralda'} ({lote.calidad}) · {piedras.length || lote.cantidad_piedras} piedras · {lote.peso_total_ct} ct
            </p>
          </div>
        </div>

        <div className="flex justify-around items-center gap-3 border-t md:border-t-0 md:border-l border-slate-300 pt-3 md:pt-0 md:pl-3">
          <div className="flex flex-col items-center gap-1 text-center">
            <span className="text-[10px] font-bold uppercase text-slate-600">QR Orden</span>
            {lote.orden_trabajo_id ? (
              <div className="p-1.5 border border-slate-400 rounded bg-white">
                <QRCodeSVG value={`${appBaseUrl}/ordenes/${lote.orden_trabajo_id}`} size={76} />
              </div>
            ) : (
              <div className="w-[88px] h-[88px] border border-dashed border-slate-400 rounded flex items-center justify-center text-[10px] text-slate-500 px-1">
                Sin OT asignada
              </div>
            )}
            <span className="font-mono text-[10px] font-bold">{lote.orden_trabajo_id || 'N/A'}</span>
          </div>

          <div className="flex flex-col items-center gap-1 text-center">
            <span className="text-[10px] font-bold uppercase text-slate-600">QR Lote</span>
            <div className="p-1.5 border border-slate-400 rounded bg-white">
              <QRCodeSVG
                value={`${appBaseUrl}/lotes/${lote.id}${lote.qr_token ? `?token=${lote.qr_token}` : ''}`}
                size={76}
              />
            </div>
            <span className="font-mono text-[10px] font-bold">{lote.id}</span>
          </div>
        </div>
      </section>

      {/* Sección 2: Tabla Consecutiva de Piedras */}
      <section className="space-y-2">
        <h3 className="text-xs font-bold uppercase tracking-wider text-emerald-900 border-b border-slate-300 pb-1">
          Listado Consecutivo de Piedras y Programación de Desbaste
        </h3>
        <div className="overflow-x-auto border border-slate-400 rounded-lg">
          <table className="w-full text-left border-collapse text-xs sm:text-sm">
            <thead>
              <tr className="bg-slate-100 text-slate-800 border-b border-slate-400">
                <th className="py-2 px-3 font-bold w-10 text-center">#</th>
                <th className="py-2 px-3 font-bold">Consecutivo / Piedra</th>
                <th className="py-2 px-3 font-bold text-right">Peso (ct)</th>
                <th className="py-2 px-3 font-bold">Estado</th>
                <th className="py-2 px-3 font-bold">Tipo de Talla a Aplicar</th>
                <th className="py-2 px-3 font-bold">Fecha Programada Desbaste</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-300">
              {piedras.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-4 px-3 text-center text-slate-500">
                    No hay piedras registradas en este lote.
                  </td>
                </tr>
              ) : (
                piedras.map((piedra, idx) => (
                  <tr key={piedra.id} className="break-inside-avoid">
                    <td className="py-2 px-3 text-center font-mono text-slate-600">{idx + 1}</td>
                    <td className="py-2 px-3 font-mono font-bold text-slate-900">
                      {piedra.id}
                      {piedra.piedra_padre_id && (
                        <span className="ml-2 text-[10px] font-sans font-semibold px-1.5 py-0.5 rounded border border-slate-400 text-slate-700">
                          Recorte de {piedra.piedra_padre_id}
                        </span>
                      )}
                    </td>
                    <td className="py-2 px-3 text-right font-mono">
                      {piedra.peso_ct != null ? piedra.peso_ct : '—'}
                    </td>
                    <td className="py-2 px-3">{piedra.estado_actual}</td>
                    <td className="py-2 px-3 font-medium">
                      {piedra.plan_corte || <span className="text-slate-400 italic">Por definir</span>}
                    </td>
                    <td className="py-2 px-3 font-mono">
                      {fechaDesbasteDisplay || '____ / ____ / ________'}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Sección 3: Aprobación del Cliente */}
      <section className="border-2 border-slate-700 rounded-xl p-4 space-y-4 break-inside-avoid">
        <h3 className="text-xs font-bold uppercase tracking-wider text-emerald-900">
          Aprobación de Forma de Talla por el Cliente
        </h3>
        <p className="text-xs sm:text-sm text-slate-800 leading-relaxed bg-slate-50 border border-slate-200 rounded-lg p-3">
          Al aprobar la forma de la talla definida tras el desbaste, se procederá con el tallado de la(s) piedra(s)
          en la fecha indicada, mediante confirmación <strong>presencial</strong> o por <strong>vía telefónica</strong>.
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs sm:text-sm pt-1">
          <div>
            <p className="font-bold text-slate-700 mb-1">Canal de Aprobación:</p>
            <div className="flex gap-4 font-medium">
              <span>[{medioAprobacion === 'Presencial' ? 'X' : ' '}] Presencial</span>
              <span>[{medioAprobacion === 'Telefónica' ? 'X' : ' '}] Vía Telefónica</span>
            </div>
          </div>
          <div>
            <p className="font-bold text-slate-700 mb-1">Fecha de Aprobación:</p>
            <p className="font-mono font-semibold">
              {fechaAprobacionDisplay || '____ / ____ / ________'}
            </p>
          </div>
          <div>
            <p className="font-bold text-slate-700 mb-1">Visto Bueno / Firma Cliente:</p>
            <div className="border-b border-slate-700 h-6" />
          </div>
        </div>
      </section>
      </div>

      {/* Sección 4: Sección Final Separada con QRs de las Piedras */}
      <section className={`${printOnlyQrs ? '' : 'break-before-page '}pt-4 border-t-2 border-dashed border-slate-400 print:border-t-0 print:pt-0 space-y-3`}>
        <div className="border-b-2 border-emerald-900 pb-2 flex flex-wrap justify-between items-end gap-2 print:pb-1">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-emerald-800">
              Sección Final Separada · Empaque Individual
            </p>
            <h3 className="text-base font-bold uppercase text-slate-950 print:text-xs">
              Códigos QR Individuales de Piedras (Bolsa Independiente)
            </h3>
          </div>
          <p className="font-mono text-xs text-slate-700 print:text-[10px]">
            Lote: <strong>{lote.id}</strong> · OT: <strong>{lote.orden_trabajo_id || 'Sin OT'}</strong>
          </p>
        </div>

        <QrPrintGrid
          theme="light"
          dataTestId="formato-lote-fina-qr-grid"
          items={piedras.map((piedra) => {
            const token = qrById.get(piedra.id);
            return {
              id: piedra.id,
              qrValue: `${appBaseUrl}/trazabilidad/${piedra.id}${token ? `?token=${token}` : ''}`,
              pesoCt: piedra.peso_ct,
              badge: piedra.piedra_padre_id ? 'Recorte' : undefined,
            };
          })}
        />
      </section>
    </div>
  );
}

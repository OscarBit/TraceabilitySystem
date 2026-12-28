import React, { useState, useEffect } from 'react';
import { flushSync } from 'react-dom';
import { useParams, useNavigate } from 'react-router-dom';
import { QRCodeSVG } from 'qrcode.react';
import { fetchAuth } from '../utils/api';
import { useAuthStore } from '../store/useAuthStore';
import DynamicActorSelect from './DynamicActorSelect';
import CurrencyInput from './CurrencyInput';
import RucomInput from './RucomInput';
import { formatCOP } from '../utils/currency';
import { useToastStore } from '../store/useToastStore';

const toIntOrNull = (v) => (v === '' || v == null ? null : parseInt(v, 10));
const toFloatOrNull = (v) => (v === '' || v == null ? null : parseFloat(v));

const computeOrdenSummary = (ot) => {
  const activeLotes = (ot?.lotes || []).filter((l) => l.is_active !== 0);
  const isSingleLot = activeLotes.length === 1;
  const hasEstimatedLot = activeLotes.some((l) => l.modo_conteo === 'Estimado');

  const derivedQuilatesEntregados = Number(
    activeLotes.reduce((acc, l) => acc + (Number(l.quilates_entregados) || 0), 0).toFixed(4)
  );
  const derivedPiedrasEntregadas = activeLotes.reduce(
    (acc, l) => acc + (Number(l.piedras_entregadas) || 0),
    0
  );
  const hasLotDeliveries = activeLotes.some(
    (l) =>
      (Number(l.quilates_entregados) || 0) > 0 ||
      (Number(l.piedras_entregadas) || 0) > 0 ||
      l.estado_granel === 'Entregado'
  );

  const quilatesEntregados =
    ot?.quilates_entregados != null
      ? Number(ot.quilates_entregados)
      : hasLotDeliveries
        ? derivedQuilatesEntregados
        : ot?.estado === 'Entregada'
          ? 0
          : null;

  const piedrasEntregadas =
    ot?.piedras_entregadas != null
      ? Number(ot.piedras_entregadas)
      : hasLotDeliveries
        ? derivedPiedrasEntregadas
        : ot?.estado === 'Entregada'
          ? 0
          : null;

  const totalCalculado = activeLotes.reduce((acc, l) => acc + (Number(l.total_facturar) || 0), 0);
  const totalFacturar = ot?.total_facturar != null ? Number(ot.total_facturar) : totalCalculado;

  const singleLotValorCt = isSingleLot
    ? (activeLotes[0].valor_por_quilate ?? ot?.valor_por_quilate ?? null)
    : null;

  const hasAnyLotPrice = activeLotes.some((l) => l.valor_por_quilate != null);
  const hasUnpricedDeliveredLots = activeLotes.some(
    (l) => (Number(l.quilates_entregados) || 0) > 0 && l.valor_por_quilate == null
  );

  let valorPorQuilateOrden = null;
  let esValorPorQuilateAproximado = false;

  if (isSingleLot && singleLotValorCt != null) {
    valorPorQuilateOrden = Number(singleLotValorCt);
    esValorPorQuilateAproximado = false;
  } else if (
    quilatesEntregados != null &&
    quilatesEntregados > 0 &&
    (hasAnyLotPrice || ot?.total_facturar != null || ot?.valor_por_quilate != null)
  ) {
    const rawValorCt = totalFacturar / quilatesEntregados;
    valorPorQuilateOrden = Number(rawValorCt.toFixed(2));
    const reconstructedTotal = valorPorQuilateOrden * quilatesEntregados;
    const isExactDivision = Math.abs(reconstructedTotal - totalFacturar) <= 0.005;
    esValorPorQuilateAproximado = !isExactDivision || hasUnpricedDeliveredLots;
  } else if (activeLotes.length > 1) {
    const pricedRates = activeLotes
      .map((l) => l.valor_por_quilate)
      .filter((v) => v != null);
    if (pricedRates.length === activeLotes.length && new Set(pricedRates).size === 1) {
      valorPorQuilateOrden = Number(pricedRates[0]);
      esValorPorQuilateAproximado = false;
    }
  } else if (activeLotes.length === 0 && ot?.valor_por_quilate != null) {
    valorPorQuilateOrden = Number(ot.valor_por_quilate);
    esValorPorQuilateAproximado = false;
  }

  return {
    activeLotes,
    isSingleLot,
    hasEstimatedLot,
    quilatesEntregados,
    piedrasEntregadas,
    totalFacturar,
    valorPorQuilateOrden,
    esValorPorQuilateAproximado,
  };
};

export default function OrdenTrabajoViewer() {
  const { id: ordenId } = useParams();
  const navigate = useNavigate();
  const isAdmin = useAuthStore((state) => state.isAdmin);
  const user = useAuthStore((state) => state.user);
  const canManageDesk = isAdmin || ['Administrador', 'Operador'].includes(user?.rol);

  const [ot, setOt] = useState(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState(null);
  const [isSaving, setIsSaving] = useState(false);
  const [identidadVerificada, setIdentidadVerificada] = useState(false);
  const [printMode, setPrintMode] = useState('accounting');

  const handlePrintAccounting = () => {
    flushSync(() => setPrintMode('accounting'));
    window.print();
  };

  const handlePrintQRs = () => {
    flushSync(() => setPrintMode('qrs'));
    window.print();
    setPrintMode('accounting');
  };

  const [form, setForm] = useState({
    rucom: '',
    responsable_entrega_id: '',
    quilates_entregados: '',
    piedras_entregadas: '',
    piedras_aceite_resina_no_endurecida: '',
    quilates_aceite_resina_no_endurecida: '',
    piedras_resina_endurecida: '',
    quilates_resina_endurecida: '',
    piedras_sin_especificar: '',
    quilates_sin_especificar: '',
    piedras_sin_tratamiento: '',
    quilates_sin_tratamiento: '',
    valor_por_quilate: '',
    fecha_facturacion: '',
    nota_proceso: '',
    nota_figuras: '',
    desglose_figuras: [],
  });
  const [procesosFiguras, setProcesosFiguras] = useState([]);

  const loadOrden = async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetchAuth(`/ordenes/${ordenId}`);
      if (res.ok) {
        const data = await res.json();
        setOt(data);
        setForm({
          rucom: data.rucom || '',
          responsable_entrega_id: data.responsable_entrega_id ? String(data.responsable_entrega_id) : '',
          quilates_entregados: data.quilates_entregados ?? '',
          piedras_entregadas: data.piedras_entregadas ?? '',
          piedras_aceite_resina_no_endurecida: data.piedras_aceite_resina_no_endurecida ?? '',
          quilates_aceite_resina_no_endurecida: data.quilates_aceite_resina_no_endurecida ?? '',
          piedras_resina_endurecida: data.piedras_resina_endurecida ?? '',
          quilates_resina_endurecida: data.quilates_resina_endurecida ?? '',
          piedras_sin_especificar: data.piedras_sin_especificar ?? '',
          quilates_sin_especificar: data.quilates_sin_especificar ?? '',
          piedras_sin_tratamiento: data.piedras_sin_tratamiento ?? '',
          quilates_sin_tratamiento: data.quilates_sin_tratamiento ?? '',
          valor_por_quilate: data.valor_por_quilate ?? '',
          fecha_facturacion: data.fecha_facturacion ? data.fecha_facturacion.slice(0, 10) : '',
          nota_proceso: data.nota_proceso || '',
          nota_figuras: data.nota_figuras || '',
          desglose_figuras: Array.isArray(data.desglose_figuras) ? data.desglose_figuras : [],
        });
        try {
          const rProc = await fetchAuth('/procesos/');
          if (rProc.ok) {
            const pData = await rProc.json();
            setProcesosFiguras(Array.isArray(pData) ? pData : []);
          }
        } catch {
          // ignore optional catalog load error
        }
      } else {
        const err = await res.json();
        setErrorMsg(err.detail || 'Orden de trabajo no encontrada');
      }
    } catch (e) {
      console.error(e);
      setErrorMsg('Error de conexión al cargar la orden de trabajo');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadOrden();
  }, [ordenId]);

  const handleField = (key, value) => setForm((prev) => ({ ...prev, [key]: value }));

  const generarNotasSugeridas = () => {
    if (!ot) return;
    const qEnt = parseFloat(form.quilates_entregados || 0);
    const pEnt = parseInt(form.piedras_entregadas || 0, 10);
    const aprov = ot.quilates_recibidos > 0 ? ((qEnt / ot.quilates_recibidos) * 100).toFixed(1) : '0.0';
    const pResina = parseInt(form.piedras_resina_endurecida || 0, 10);
    const otras = Math.max(0, pEnt - pResina);

    const nota1 = `Nota: Se llevó a cabo el proceso de talla de ${ot.tipo_piedra || 'esmeraldas'} con un promedio de aprovechamiento del ${aprov}%. De un total recibido de ${ot.piedras_recibidas} piedras con un peso total de ${ot.quilates_recibidos} ct.${pResina > 0 ? ` Durante el proceso se identificaron fracturas estructurales en ${pResina} piedras con tratamiento de Resina sintética endurecida; las otras ${otras} piedras continuaron el proceso regular.` : ''}`;
    const nota2 = `Nota: De las ${pEnt} piedras obtuvimos un total de ${qEnt} ct. El peso por quilate se calcula dependiendo de la calidad del material (${(ot.calidad || 'Fina').replace('_', ' ')}).`;

    setForm((prev) => ({
      ...prev,
      nota_proceso: prev.nota_proceso || nota1,
      nota_figuras: prev.nota_figuras || nota2,
    }));
  };

  const handleCerrarOrden = async (e) => {
    e.preventDefault();
    const addToast = useToastStore.getState().addToast;
    const activeLotes = (ot?.lotes || []).filter((l) => l.is_active !== 0);
    const pendingLotes = activeLotes.filter((l) => l.estado_granel !== 'Entregado');
    if (activeLotes.length === 0 || pendingLotes.length > 0) {
      addToast({
        type: 'warning',
        title: 'Lotes pendientes',
        message: 'No se puede cerrar la Orden de Trabajo: todos los lotes activos deben estar en estado Entregado.',
      });
      return;
    }

    setIsSaving(true);
    try {
      const payload = {
        responsable_entrega_id: toIntOrNull(form.responsable_entrega_id),
        identidad_verificada: identidadVerificada,
        rucom: form.rucom.trim() || null,
        piedras_aceite_resina_no_endurecida: toIntOrNull(form.piedras_aceite_resina_no_endurecida),
        quilates_aceite_resina_no_endurecida: toFloatOrNull(form.quilates_aceite_resina_no_endurecida),
        piedras_resina_endurecida: toIntOrNull(form.piedras_resina_endurecida),
        quilates_resina_endurecida: toFloatOrNull(form.quilates_resina_endurecida),
        piedras_sin_especificar: toIntOrNull(form.piedras_sin_especificar),
        quilates_sin_especificar: toFloatOrNull(form.quilates_sin_especificar),
        piedras_sin_tratamiento: toIntOrNull(form.piedras_sin_tratamiento),
        quilates_sin_tratamiento: toFloatOrNull(form.quilates_sin_tratamiento),
        nota_proceso: form.nota_proceso.trim() || null,
        nota_figuras: form.nota_figuras.trim() || null,
        desglose_figuras: form.desglose_figuras
          .filter((item) => item.figura && item.figura.trim())
          .map((item) => ({
            figura: item.figura.trim(),
            cantidad_piedras: parseInt(item.cantidad_piedras || '0', 10),
            quilates: parseFloat(item.quilates || '0'),
          })),
      };
      if (isAdmin) {
        payload.valor_por_quilate = toFloatOrNull(form.valor_por_quilate);
        payload.fecha_facturacion = form.fecha_facturacion ? `${form.fecha_facturacion}T00:00:00` : null;
      }

      const res = await fetchAuth(`/ordenes/${ordenId}/cerrar`, {
        method: 'PUT',
        body: JSON.stringify(payload),
      });
      if (res.ok) {
        await loadOrden();
      } else {
        const err = await res.json();
        addToast({
          type: 'error',
          title: 'Error al cerrar orden',
          message: typeof err.detail === 'string' ? err.detail : JSON.stringify(err.detail),
        });
      }
    } catch (err) {
      console.error(err);
      addToast({
        type: 'error',
        title: 'Error de conexión',
        message: 'Error de conexión al cerrar la orden',
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleUpdateFacturacion = async () => {
    setIsSaving(true);
    try {
      const res = await fetchAuth(`/ordenes/${ordenId}/facturacion`, {
        method: 'PATCH',
        body: JSON.stringify({
          rucom: form.rucom.trim() || null,
          valor_por_quilate: toFloatOrNull(form.valor_por_quilate),
          fecha_facturacion: form.fecha_facturacion ? `${form.fecha_facturacion}T00:00:00` : null,
          nota_proceso: form.nota_proceso.trim() || null,
          nota_figuras: form.nota_figuras.trim() || null,
        }),
      });
      if (res.ok) {
        await loadOrden();
      } else {
        const err = await res.json();
        useToastStore.getState().addToast({
          type: 'error',
          title: 'Error de facturación',
          message: err.detail || 'Error al actualizar datos de facturación',
        });
      }
    } catch (err) {
      console.error(err);
    } finally {
      setIsSaving(false);
    }
  };

  const handleExportCSV = () => {
    if (!ot) return;
    const {
      activeLotes,
      quilatesEntregados,
      piedrasEntregadas,
      totalFacturar,
      valorPorQuilateOrden,
      esValorPorQuilateAproximado,
    } = computeOrdenSummary(ot);

    const rows = [
      ['Campo', 'Valor'],
      ['Orden de Trabajo', ot.id],
      ['Lote Principal', ot.lote_id || ''],
      ['Cliente', ot.cliente_nombre || ''],
      ['Tipo Documento', ot.cliente_tipo_documento || ''],
      ['Nit/CC', ot.cliente_cedula || ''],
      ['Correo', ot.cliente_email || ''],
      ['Tipo de Piedra', ot.tipo_piedra || 'Esmeralda'],
      ['Calidad', (ot.calidad || '').replace('_', ' ')],
      ['RUCOM', ot.rucom || ''],
      ['Responsable Entrega (CC)', `${ot.responsable_entrega_nombre || ''} - ${ot.responsable_entrega_cedula || ''}`],
      ['Total en quilates recibidos', ot.quilates_recibidos],
      ['Total en piedras recibidos', ot.piedras_recibidas],
      ['Total en quilates entregados', quilatesEntregados ?? ''],
      ['Total en piedras entregados', piedrasEntregadas ?? ''],
      ['Total piedras con Aceite/Resina no endurecida', ot.piedras_aceite_resina_no_endurecida ?? ''],
      ['Total quilates con Aceite/Resina no endurecida', ot.quilates_aceite_resina_no_endurecida ?? ''],
      ['Total piedras con Resina endurecida', ot.piedras_resina_endurecida ?? ''],
      ['Total quilates con Resina endurecida', ot.quilates_resina_endurecida ?? ''],
      ['Total piedras Sin Especificar', ot.piedras_sin_especificar ?? ''],
      ['Total quilates Sin Especificar', ot.quilates_sin_especificar ?? ''],
      ['Total piedras Sin Tratamiento', ot.piedras_sin_tratamiento ?? ''],
      ['Total quilates Sin Tratamiento', ot.quilates_sin_tratamiento ?? ''],
      ...(valorPorQuilateOrden != null
        ? [
            [
              esValorPorQuilateAproximado ? 'Valor por quilate (aprox.)' : 'Valor por quilate',
              valorPorQuilateOrden,
            ],
          ]
        : []),
      ['Total a facturar', totalFacturar ?? ot.total_facturar ?? ''],
      ['Fecha recepción', ot.fecha_recepcion ? new Date(ot.fecha_recepcion).toLocaleDateString('es-CO') : ''],
      ['Fecha entrega', ot.fecha_entrega ? new Date(ot.fecha_entrega).toLocaleDateString('es-CO') : ''],
      ['Fecha facturación', ot.fecha_facturacion ? new Date(ot.fecha_facturacion).toLocaleDateString('es-CO') : ''],
      ['Nota Proceso', ot.nota_proceso || ''],
      ['Nota Figuras', ot.nota_figuras || ''],
    ];

    if (activeLotes.length > 0) {
      rows.push([]);
      rows.push(['Detalle de Lotes', 'Lote', 'Material', 'Valor / ct', 'Quilates Entregados', 'Subtotal']);
      activeLotes.forEach((l, idx) => {
        rows.push([
          `Lote ${idx + 1}`,
          l.id,
          `${l.tipo_piedra || ''} (${(l.calidad || '').replace('_', ' ')})`,
          l.valor_por_quilate ?? '',
          l.quilates_entregados ?? 0,
          l.total_facturar ?? '',
        ]);
      });
    }

    const csv = '\uFEFF' + rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Reporte_Facturacion_${ot.id}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (loading) return <div className="text-center text-gray-400 p-8">Cargando orden de trabajo...</div>;
  if (errorMsg) {
    return (
      <div className="w-full max-w-4xl mx-auto bg-card rounded-2xl border border-border p-8 text-center">
        <h3 className="text-xl font-bold text-red-400 mb-2">Error</h3>
        <p className="text-gray-300 mb-4">{errorMsg}</p>
        <button onClick={() => navigate('/ordenes')} className="bg-border px-4 py-2 rounded cursor-pointer">Volver a Órdenes</button>
      </div>
    );
  }

  return (
    <div className="w-full max-w-6xl mx-auto bg-card rounded-2xl border border-border shadow-2xl p-6 flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4 print:hidden">
        <div className="flex items-center gap-3">
          <button onClick={() => navigate('/ordenes')} className="text-sm px-3 py-1 bg-border rounded hover:bg-gray-700 cursor-pointer">
            Volver
          </button>
          <h2 className="text-2xl font-bold text-primary">
            Orden de Trabajo <span className="text-emerald-400 font-mono">{ot.id}</span>
          </h2>
          <span className={`px-2.5 py-1 rounded text-xs font-bold ${
            ot.estado === 'Entregada' ? 'bg-emerald-900/50 text-emerald-400' :
            ot.estado === 'Anulada' ? 'bg-red-900/50 text-red-400' :
            'bg-yellow-900/50 text-yellow-400'
          }`}>{ot.estado}</span>
        </div>

        <div className="flex flex-wrap gap-2">
          {ot.lote_id ? (
            <button
              onClick={() => navigate(`/lotes/${ot.lote_id}`)}
              className="bg-blue-600 hover:bg-blue-700 text-white font-bold px-4 py-2 rounded-lg text-sm cursor-pointer"
            >
              Ir a Trazabilidad ({ot.lote_id})
            </button>
          ) : null}
          {ot.estado === 'Abierta' && canManageDesk && (
            <button
              onClick={() => navigate(`/recepcion?orden_id=${ot.id}`)}
              className="bg-amber-600 hover:bg-amber-700 text-white font-bold px-4 py-2 rounded-lg text-sm cursor-pointer"
            >
              + Agregar Lote a esta OT
            </button>
          )}
          {isAdmin && (
            <>
              <button onClick={handlePrintAccounting} className="bg-gray-700 hover:bg-gray-600 text-white font-bold px-4 py-2 rounded-lg text-sm cursor-pointer">
                Imprimir / PDF Contable
              </button>
              <button onClick={handleExportCSV} className="bg-emerald-700 hover:bg-emerald-600 text-white font-bold px-4 py-2 rounded-lg text-sm cursor-pointer">
                Exportar CSV Contabilidad
              </button>
            </>
          )}
        </div>
      </div>

      {/* Tabla de Lotes Vinculados (1:N) */}
      {ot.lotes && ot.lotes.length > 0 && (
        <div className="border border-gray-700 rounded-xl p-4 bg-gray-900/30 print:hidden space-y-3">
          <h3 className="text-sm font-bold text-gray-300">Lotes Asociados ({ot.lotes.length})</h3>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-gray-800/80 text-gray-300 border-b border-gray-700">
                  <th className="p-2.5 font-semibold">Lote</th>
                  <th className="p-2.5 font-semibold">Material / Calidad</th>
                  <th className="p-2.5 font-semibold">Estado</th>
                  <th className="p-2.5 font-semibold">Piedras (Entreg./Total)</th>
                  <th className="p-2.5 font-semibold">Quilates (Entreg./Total)</th>
                  <th className="p-2.5 font-semibold">Portador</th>
                  {isAdmin && (
                    <>
                      <th className="p-2.5 font-semibold text-right">Valor / ct</th>
                      <th className="p-2.5 font-semibold text-right">Total Lote</th>
                    </>
                  )}
                  <th className="p-2.5 font-semibold">Última Nota</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-700">
                {ot.lotes.map((l) => (
                  <tr key={l.id} className={l.is_active === 0 ? 'opacity-60 bg-red-950/20' : 'hover:bg-gray-800/30'}>
                    <td className="p-2.5 font-mono">
                      <button
                        type="button"
                        onClick={() => navigate(`/lotes/${l.id}`)}
                        className="text-blue-400 hover:underline font-bold cursor-pointer"
                      >
                        {l.id}
                      </button>
                      {l.is_active === 0 && <span className="ml-1 text-red-400">[Anulado]</span>}
                    </td>
                    <td className="p-2.5">{l.tipo_piedra} ({(l.calidad || '').replace('_', ' ')})</td>
                    <td className="p-2.5">
                      <span className={`px-2 py-0.5 rounded font-semibold ${
                        l.estado_granel === 'Entregado' ? 'bg-emerald-900/50 text-emerald-300' :
                        l.estado_granel === 'EnProceso' ? 'bg-blue-900/50 text-blue-300' :
                        'bg-yellow-900/50 text-yellow-300'
                      }`}>
                        {l.estado_granel || 'Recibido'}
                      </span>
                    </td>
                    <td className="p-2.5 font-mono">
                      {l.piedras_entregadas ?? 0} / {l.modo_conteo === 'Estimado' ? `~${l.cantidad_piedras}` : l.cantidad_piedras}
                      {l.modo_conteo === 'Estimado' && <span className="ml-1 text-xs text-emerald-400">(Est.)</span>}
                      {l.aprovechamiento_recortes && (
                        <span className="ml-1.5 px-1.5 py-0.5 rounded bg-purple-900/50 text-purple-300 border border-purple-500/40 text-[10px] font-semibold">
                          +Recortes
                        </span>
                      )}
                    </td>
                    <td className="p-2.5 font-mono">{l.quilates_entregados ?? 0} / {l.peso_total_ct} ct</td>
                    <td className="p-2.5">
                      {l.portador_nombre ? `${l.portador_nombre} (${l.portador_cedula || 'S/C'})` : '-'}
                    </td>
                    {isAdmin && (
                      <>
                        <td className="p-2.5 text-right font-mono">{formatCOP(l.valor_por_quilate)}</td>
                        <td className="p-2.5 text-right font-mono font-bold text-emerald-400">{formatCOP(l.total_facturar)}</td>
                      </>
                    )}
                    <td className="p-2.5 text-gray-300 max-w-xs truncate" title={l.ultima_nota || ''}>
                      {l.ultima_nota || '-'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Códigos QR de Lotes */}
      {ot.lotes && ot.lotes.some((l) => l.is_active !== 0) && (() => {
        const appBaseUrl = (import.meta.env.VITE_APP_URL && !import.meta.env.VITE_APP_URL.includes('localhost'))
          ? import.meta.env.VITE_APP_URL
          : window.location.origin;
        const activeLotes = ot.lotes.filter((l) => l.is_active !== 0);
        return (
          <div
            data-testid="qr-lotes-section"
            className={`border border-gray-700 print:border-black rounded-xl p-4 bg-gray-900/30 print:bg-white print:text-black space-y-3 ${printMode === 'qrs' ? '' : 'print:hidden'}`}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-gray-300 print:text-black">Códigos QR de Lotes ({activeLotes.length})</h3>
              <button
                type="button"
                onClick={handlePrintQRs}
                className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold rounded-lg cursor-pointer print:hidden"
              >
                Reimprimir QRs
              </button>
            </div>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              {activeLotes.map((l) => (
                <div key={l.id} className="border border-gray-700 print:border-gray-400 rounded-lg p-3 flex flex-col items-center gap-2 bg-gray-800/40 print:bg-white">
                  <span className="font-mono text-xs font-bold text-blue-300 print:text-black">{l.id}</span>
                  <div className="p-2 bg-white rounded">
                    <QRCodeSVG
                      value={`${appBaseUrl}/lotes/${l.id}${l.qr_token ? `?token=${l.qr_token}` : ''}`}
                      size={90}
                    />
                  </div>
                  <span className="text-[11px] text-gray-400 print:text-gray-700">{l.estado_granel || 'Recibido'} · {l.tipo_piedra}</span>
                </div>
              ))}
            </div>
          </div>
        );
      })()}

      {/* Reporte Contable ("Detalles Facturación") */}
      {(() => {
        const {
          activeLotes,
          isSingleLot,
          hasEstimatedLot,
          quilatesEntregados: quilatesEntregadosMostrar,
          piedrasEntregadas: piedrasEntregadasMostrar,
          totalFacturar: totalMostrar,
          valorPorQuilateOrden,
          esValorPorQuilateAproximado,
        } = computeOrdenSummary(ot);

        return (
          <div
            data-testid="documento-contable"
            className={`border border-gray-700 print:border-black rounded-xl overflow-hidden bg-background/40 print:bg-white print:text-black ${printMode === 'qrs' ? 'print:hidden' : ''}`}
          >
            {/* 1. Encabezado del Comprobante */}
            <div className="bg-gray-800 print:bg-gray-200 px-5 py-3 border-b border-gray-700 print:border-black flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-[11px] uppercase tracking-wider text-gray-400 print:text-gray-700 font-semibold">
                  Documento Contable · Liquidación de Servicio
                </p>
                <h3 className="text-base font-bold text-white print:text-black">
                  Detalles Facturación · <span className="font-mono">{ot.id}</span>
                  {ot.lote_id ? <span className="text-sm font-normal text-gray-300 print:text-gray-800"> ({ot.lote_id})</span> : null}
                </h3>
              </div>
              <div className="text-right text-xs">
                <p className="font-semibold text-gray-200 print:text-black">Estado: {ot.estado}</p>
                {isAdmin && (
                  <p className="text-gray-400 print:text-gray-700">
                    Fecha facturación: {ot.fecha_facturacion ? new Date(ot.fecha_facturacion).toLocaleDateString('es-CO') : '-'}
                  </p>
                )}
              </div>
            </div>

            <div className="p-5 space-y-5 text-sm">
              {/* 2. Identificación Fiscal y Cumplimiento */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 break-inside-avoid">
                <div className="border border-gray-700 print:border-black rounded-lg overflow-hidden">
                  <div className="bg-gray-800/70 print:bg-gray-100 px-3 py-1.5 text-xs font-bold uppercase tracking-wider border-b border-gray-700 print:border-black">
                    Datos del Cliente (Facturación)
                  </div>
                  <table className="w-full text-xs">
                    <tbody className="divide-y divide-gray-700/70 print:divide-gray-300">
                      <tr><td className="p-2 font-semibold text-gray-300 print:text-black">Cliente / Razón Social</td><td className="p-2 text-right font-semibold">{ot.cliente_nombre || '-'}</td></tr>
                      <tr><td className="p-2 font-semibold text-gray-300 print:text-black">Nit / CC</td><td className="p-2 text-right font-mono">{ot.cliente_tipo_documento ? `${ot.cliente_tipo_documento} ` : ''}{ot.cliente_cedula || '-'}</td></tr>
                      {isAdmin && (
                        <tr><td className="p-2 font-semibold text-gray-300 print:text-black">Correo electrónico</td><td className="p-2 text-right">{ot.cliente_email || '-'}</td></tr>
                      )}
                    </tbody>
                  </table>
                </div>

                <div className="border border-gray-700 print:border-black rounded-lg overflow-hidden">
                  <div className="bg-gray-800/70 print:bg-gray-100 px-3 py-1.5 text-xs font-bold uppercase tracking-wider border-b border-gray-700 print:border-black">
                    Cumplimiento y Fechas
                  </div>
                  <table className="w-full text-xs">
                    <tbody className="divide-y divide-gray-700/70 print:divide-gray-300">
                      <tr><td className="p-2 font-semibold text-gray-300 print:text-black">RUCOM</td><td className="p-2 text-right font-mono">{ot.rucom || '-'}</td></tr>
                      <tr><td className="p-2 font-semibold text-gray-300 print:text-black">Responsable Entrega (CC)</td><td className="p-2 text-right">{ot.responsable_entrega_nombre ? `${ot.responsable_entrega_nombre} - ${ot.responsable_entrega_cedula || 'S/C'}` : '-'}</td></tr>
                      <tr><td className="p-2 font-semibold text-gray-300 print:text-black">Fecha recepción / entrega</td><td className="p-2 text-right font-mono">{ot.fecha_recepcion ? new Date(ot.fecha_recepcion).toLocaleDateString('es-CO') : '-'} / {ot.fecha_entrega ? new Date(ot.fecha_entrega).toLocaleDateString('es-CO') : '-'}</td></tr>
                    </tbody>
                  </table>
                </div>
              </div>

              {/* 3. Balance de Material y Liquidación */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 break-inside-avoid">
                <div className="border border-gray-700 print:border-black rounded-lg overflow-hidden">
                  <div className="bg-gray-800/70 print:bg-gray-100 px-3 py-1.5 text-xs font-bold uppercase tracking-wider border-b border-gray-700 print:border-black">
                    Resumen de Material
                  </div>
                  <table className="w-full text-xs">
                    <tbody className="divide-y divide-gray-700/70 print:divide-gray-300">
                      <tr><td className="p-2 font-semibold text-gray-300 print:text-black">Tipo de piedra / Calidad</td><td className="p-2 text-right">{ot.tipo_piedra || 'Esmeralda'} ({(ot.calidad || 'Fina').replace('_', ' ')})</td></tr>
                      <tr><td className="p-2 font-semibold text-gray-300 print:text-black">Total en quilates recibidos</td><td className="p-2 text-right font-mono">{ot.quilates_recibidos}</td></tr>
                      <tr><td className="p-2 font-semibold text-gray-300 print:text-black">Total en piedras recibidos</td><td className="p-2 text-right font-mono">{hasEstimatedLot ? `~${ot.piedras_recibidas}` : ot.piedras_recibidas}</td></tr>
                      <tr><td className="p-2 font-semibold text-emerald-400 print:text-black">Total en quilates entregados</td><td className="p-2 text-right font-mono font-bold">{quilatesEntregadosMostrar ?? '-'}</td></tr>
                      <tr><td className="p-2 font-semibold text-emerald-400 print:text-black">Total en piedras entregados</td><td className="p-2 text-right font-mono font-bold">{piedrasEntregadasMostrar ?? '-'}</td></tr>
                    </tbody>
                  </table>
                </div>

                {isAdmin && (
                  <div className="border border-gray-700 print:border-black rounded-lg overflow-hidden flex flex-col justify-between">
                    <div>
                      <div className="bg-gray-800/70 print:bg-gray-100 px-3 py-1.5 text-xs font-bold uppercase tracking-wider border-b border-gray-700 print:border-black">
                        Liquidación Contable
                      </div>
                      <table className="w-full text-xs">
                        <tbody className="divide-y divide-gray-700/70 print:divide-gray-300">
                          <tr>
                            <td className="p-2 font-semibold text-gray-300 print:text-black">Lotes facturados</td>
                            <td className="p-2 text-right font-mono">{activeLotes.length}</td>
                          </tr>
                          {valorPorQuilateOrden != null && (
                            <tr>
                              <td className="p-2 font-semibold text-gray-300 print:text-black">
                                Valor por quilate{esValorPorQuilateAproximado ? ' (aprox.)' : ''}
                              </td>
                              <td className="p-2 text-right font-mono">
                                {esValorPorQuilateAproximado
                                  ? `~${formatCOP(valorPorQuilateOrden)}`
                                  : formatCOP(valorPorQuilateOrden)}
                              </td>
                            </tr>
                          )}
                          <tr className="bg-emerald-950/20 print:bg-gray-100">
                            <td className="p-3 font-bold text-emerald-400 print:text-black text-sm">Total a Facturar</td>
                            <td className="p-3 text-right font-mono font-bold text-base text-emerald-400 print:text-black">{formatCOP(totalMostrar)}</td>
                          </tr>
                        </tbody>
                      </table>
                    </div>
                    {(esValorPorQuilateAproximado || (!isSingleLot && activeLotes.length > 1)) && (
                      <p className="px-3 py-2 text-[11px] text-gray-400 print:text-gray-700 border-t border-gray-700/60 print:border-gray-300">
                        {esValorPorQuilateAproximado
                          ? 'Nota: Valor por quilate aproximado (calculado a partir del total a facturar entre los quilates entregados; no es exacto). Las tarifas individuales por lote se detallan al final del documento.'
                          : 'Orden multilote: las tarifas individuales por quilate se detallan al final del documento.'}
                      </p>
                    )}
                  </div>
                )}
              </div>

              {/* 4. Desglose por Tratamiento Gemológico */}
              <div className="border border-gray-700 print:border-black rounded-lg overflow-hidden break-inside-avoid">
                <div className="bg-gray-800/70 print:bg-gray-100 px-3 py-1.5 text-xs font-bold uppercase tracking-wider border-b border-gray-700 print:border-black">
                  Desglose por Tratamiento Gemológico
                </div>
                <table className="w-full text-xs border-collapse">
                  <thead>
                    <tr className="bg-gray-800/40 print:bg-gray-50 border-b border-gray-700 print:border-black">
                      <th className="p-2 text-left">Categoría de Tratamiento</th>
                      <th className="p-2 text-right">Piedras</th>
                      <th className="p-2 text-right">Quilates (ct)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-700/70 print:divide-gray-300">
                    <tr>
                      <td className="p-2">Aceite / Resina no endurecida</td>
                      <td className="p-2 text-right font-mono">{ot.piedras_aceite_resina_no_endurecida ?? '-'}</td>
                      <td className="p-2 text-right font-mono">{ot.quilates_aceite_resina_no_endurecida ?? '-'}</td>
                    </tr>
                    <tr>
                      <td className="p-2">Resina endurecida</td>
                      <td className="p-2 text-right font-mono">{ot.piedras_resina_endurecida ?? '-'}</td>
                      <td className="p-2 text-right font-mono">{ot.quilates_resina_endurecida ?? '-'}</td>
                    </tr>
                    <tr>
                      <td className="p-2">Sin especificar</td>
                      <td className="p-2 text-right font-mono">{ot.piedras_sin_especificar ?? '-'}</td>
                      <td className="p-2 text-right font-mono">{ot.quilates_sin_especificar ?? '-'}</td>
                    </tr>
                    <tr>
                      <td className="p-2">Sin tratamiento</td>
                      <td className="p-2 text-right font-mono">{ot.piedras_sin_tratamiento ?? '-'}</td>
                      <td className="p-2 text-right font-mono">{ot.quilates_sin_tratamiento ?? '-'}</td>
                    </tr>
                  </tbody>
                </table>
              </div>

              {/* 4b. Desglose por Figuras (si existe) */}
              {Array.isArray(ot.desglose_figuras) && ot.desglose_figuras.length > 0 && (
                <div className="border border-gray-700 print:border-black rounded-lg overflow-hidden break-inside-avoid">
                  <div className="bg-gray-800/70 print:bg-gray-100 px-3 py-1.5 text-xs font-bold uppercase tracking-wider border-b border-gray-700 print:border-black">
                    Desglose por Figuras / Tipo de Talla
                  </div>
                  <table className="w-full text-xs text-left">
                    <thead className="bg-gray-900/60 print:bg-gray-50 border-b border-gray-700 print:border-black">
                      <tr>
                        <th className="p-2">Figura</th>
                        <th className="p-2 text-right">Piedras</th>
                        <th className="p-2 text-right">Quilates (ct)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-800 print:divide-gray-300">
                      {ot.desglose_figuras.map((item, idx) => (
                        <tr key={`${item.figura}-${idx}`}>
                          <td className="p-2">{item.figura}</td>
                          <td className="p-2 text-right font-mono">{item.cantidad_piedras}</td>
                          <td className="p-2 text-right font-mono">{item.quilates}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {/* 5. Notas Contables y de Proceso */}
              {(ot.nota_proceso || ot.nota_figuras) && (
                <div className="border border-gray-700 print:border-black rounded-lg p-3 space-y-2 text-xs break-inside-avoid">
                  <p className="font-bold uppercase tracking-wider text-gray-300 print:text-black">Observaciones</p>
                  {ot.nota_proceso && <p className="whitespace-pre-line">{ot.nota_proceso}</p>}
                  {ot.nota_figuras && <p className="whitespace-pre-line">{ot.nota_figuras}</p>}
                </div>
              )}

              {/* 6. Detalle de Lotes al Final (Ítems de Facturación) */}
              {isAdmin && activeLotes.length > 0 && (
                <div className="border border-gray-700 print:border-black rounded-lg overflow-hidden break-inside-avoid">
                  <div className="bg-gray-800/70 print:bg-gray-100 px-3 py-1.5 text-xs font-bold uppercase tracking-wider border-b border-gray-700 print:border-black">
                    Detalle de Lotes (Desglose de Facturación por Lote)
                  </div>
                  <table className="w-full text-xs border-collapse">
                    <thead>
                      <tr className="bg-gray-800/40 print:bg-gray-200 border-b border-gray-700 print:border-black">
                        <th className="p-2 text-left">Ítem</th>
                        <th className="p-2 text-left">Lote</th>
                        <th className="p-2 text-left">Material / Calidad</th>
                        <th className="p-2 text-right">Piedras Entreg.</th>
                        <th className="p-2 text-right">Valor / ct</th>
                        <th className="p-2 text-right">Quilates Entregados</th>
                        <th className="p-2 text-right">Subtotal Lote</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-700 print:divide-gray-300">
                      {activeLotes.map((l, idx) => (
                        <tr key={l.id}>
                          <td className="p-2 font-semibold">Lote {idx + 1}</td>
                          <td className="p-2 font-mono">{l.id}</td>
                          <td className="p-2">{l.tipo_piedra} ({(l.calidad || '').replace('_', ' ')})</td>
                          <td className="p-2 text-right font-mono">{l.piedras_entregadas ?? 0}</td>
                          <td className="p-2 text-right font-mono">{formatCOP(l.valor_por_quilate)}</td>
                          <td className="p-2 text-right font-mono">{l.quilates_entregados ?? 0} ct</td>
                          <td className="p-2 text-right font-mono font-bold">{formatCOP(l.total_facturar)}</td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr className="border-t-2 border-gray-600 print:border-black bg-gray-800/40 print:bg-gray-100">
                        <td colSpan="6" className="p-2 text-right font-bold uppercase">Total OT</td>
                        <td className="p-2 text-right font-mono font-bold text-sm text-emerald-400 print:text-black">
                          {formatCOP(totalMostrar)}
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              )}
            </div>
          </div>
        );
      })()}

      {/* Formulario de Cierre / Entrega (si Abierta y Admin/Operador) */}
      {ot.estado === 'Abierta' && canManageDesk && (() => {
        const activeLotes = (ot.lotes || []).filter((l) => l.is_active !== 0);
        const pendingLotes = activeLotes.filter((l) => l.estado_granel !== 'Entregado');
        const canCloseOt = activeLotes.length > 0 && pendingLotes.length === 0;
        const derivedPiedras = activeLotes.reduce((acc, l) => acc + (Number(l.piedras_entregadas) || 0), 0);
        const derivedQuilates = activeLotes.reduce((acc, l) => acc + (Number(l.quilates_entregados) || 0), 0);

        return (
          <form onSubmit={handleCerrarOrden} className="space-y-6 border border-gray-700 rounded-xl p-6 bg-gray-900/40 print:hidden">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-lg font-bold text-white">Cerrar Orden de Trabajo</h3>
              <button type="button" onClick={generarNotasSugeridas} className="text-xs bg-gray-700 hover:bg-gray-600 px-3 py-1.5 rounded text-emerald-300 cursor-pointer">
                Autocompletar Notas de Facturación
              </button>
            </div>

            {!canCloseOt && (
              <div className="p-3 rounded-lg bg-red-900/30 border border-red-500/50 text-sm text-red-300">
                {activeLotes.length === 0
                  ? 'No se puede cerrar la Orden de Trabajo: no hay lotes activos asociados.'
                  : `No se puede cerrar la Orden de Trabajo: hay ${pendingLotes.length} lote(s) activo(s) que aún no están en estado Entregado (${pendingLotes.map((l) => l.id).join(', ')}).`}
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
              <div className="p-3 bg-gray-800/40 border border-gray-700 rounded">
                <span className="text-xs text-gray-400 block">Quilates Entregados (Derivado de Lotes)</span>
                <span className="text-base font-bold font-mono text-emerald-400">{derivedQuilates.toFixed(2)} ct</span>
              </div>
              <div className="p-3 bg-gray-800/40 border border-gray-700 rounded">
                <span className="text-xs text-gray-400 block">Piedras Entregadas (Derivado de Lotes)</span>
                <span className="text-base font-bold font-mono text-emerald-400">{derivedPiedras}</span>
              </div>
              <div>
                <label htmlFor="ot-cierre-rucom" className="text-xs font-semibold text-gray-300">RUCOM (Opcional)</label>
                <RucomInput
                  id="ot-cierre-rucom"
                  value={form.rucom}
                  onChange={(val) => handleField('rucom', val)}
                  className="mt-1"
                  inputClassName="p-2 bg-input text-foreground"
                />
              </div>
              <div>
                {isAdmin ? (
                  <DynamicActorSelect label="Autorizado que Retira (Portador CC)" role="Portador" value={form.responsable_entrega_id} onSelect={(v) => handleField('responsable_entrega_id', v)} />
                ) : (
                  <div>
                    <label className="text-xs font-semibold text-gray-300">Autorizado que Retira (Opcional si ya se entregó por lote)</label>
                    <select
                      value={form.responsable_entrega_id}
                      onChange={(e) => handleField('responsable_entrega_id', e.target.value)}
                      className="w-full mt-1 p-2.5 bg-input border border-border rounded text-foreground text-sm"
                    >
                      <option value="">-- Seleccionar Portador Autorizado --</option>
                      {Array.from(
                        new Map(
                          (ot.lotes || [])
                            .filter((l) => l.is_active !== 0 && l.portador_id)
                            .map((l) => [l.portador_id, { id: l.portador_id, nombre: l.portador_nombre, cedula: l.portador_cedula }])
                        ).values()
                      ).map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.nombre} (CC: {p.cedula || 'S/C'})
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>
            </div>

            <div className="border-t border-gray-800 pt-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-semibold text-gray-300">Desglose por Figuras / Tipo de Talla (Flexible)</p>
                <button
                  type="button"
                  onClick={() =>
                    handleField('desglose_figuras', [
                      ...form.desglose_figuras,
                      { figura: '', cantidad_piedras: '', quilates: '' },
                    ])
                  }
                  className="px-2.5 py-1 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded cursor-pointer"
                >
                  + Agregar Figura
                </button>
              </div>
              <datalist id="ot-figuras-list">
                {procesosFiguras.map((p) => (
                  <option key={p.id} value={p.nombre} />
                ))}
              </datalist>
              {form.desglose_figuras.map((row, idx) => (
                <div key={idx} className="grid grid-cols-12 gap-2 items-center text-xs">
                  <input
                    type="text"
                    list="ot-figuras-list"
                    placeholder="Figura (ej. Esmeralda, Oval...)"
                    value={row.figura}
                    onChange={(e) => {
                      const next = [...form.desglose_figuras];
                      next[idx] = { ...next[idx], figura: e.target.value };
                      handleField('desglose_figuras', next);
                    }}
                    className="col-span-5 p-2 bg-input border border-border rounded"
                  />
                  <input
                    type="number"
                    min="0"
                    placeholder="Piedras"
                    value={row.cantidad_piedras}
                    onChange={(e) => {
                      const next = [...form.desglose_figuras];
                      next[idx] = { ...next[idx], cantidad_piedras: e.target.value };
                      handleField('desglose_figuras', next);
                    }}
                    className="col-span-3 p-2 bg-input border border-border rounded"
                  />
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    placeholder="Quilates (ct)"
                    value={row.quilates}
                    onChange={(e) => {
                      const next = [...form.desglose_figuras];
                      next[idx] = { ...next[idx], quilates: e.target.value };
                      handleField('desglose_figuras', next);
                    }}
                    className="col-span-3 p-2 bg-input border border-border rounded"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      handleField(
                        'desglose_figuras',
                        form.desglose_figuras.filter((_, i) => i !== idx)
                      )
                    }
                    className="col-span-1 p-2 text-red-400 hover:text-red-300 font-bold cursor-pointer"
                    aria-label="Eliminar figura"
                  >
                    ✕
                  </button>
                </div>
              ))}
            </div>

            <div className="border-t border-gray-800 pt-4">
              <p className="text-sm font-semibold text-gray-300 mb-3">Desglose por Tratamiento (Opcional al finalizar)</p>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
                <div><label>Piedras Aceite/Resina No End.</label><input type="number" min="0" value={form.piedras_aceite_resina_no_endurecida} onChange={(e) => handleField('piedras_aceite_resina_no_endurecida', e.target.value)} className="w-full mt-1 p-2 bg-input border border-border rounded" /></div>
                <div><label>Quilates Aceite/Resina No End.</label><input type="number" step="0.01" min="0" value={form.quilates_aceite_resina_no_endurecida} onChange={(e) => handleField('quilates_aceite_resina_no_endurecida', e.target.value)} className="w-full mt-1 p-2 bg-input border border-border rounded" /></div>
                <div><label>Piedras Resina Endurecida</label><input type="number" min="0" value={form.piedras_resina_endurecida} onChange={(e) => handleField('piedras_resina_endurecida', e.target.value)} className="w-full mt-1 p-2 bg-input border border-border rounded" /></div>
                <div><label>Quilates Resina Endurecida</label><input type="number" step="0.01" min="0" value={form.quilates_resina_endurecida} onChange={(e) => handleField('quilates_resina_endurecida', e.target.value)} className="w-full mt-1 p-2 bg-input border border-border rounded" /></div>
                <div><label>Piedras Sin Especificar</label><input type="number" min="0" value={form.piedras_sin_especificar} onChange={(e) => handleField('piedras_sin_especificar', e.target.value)} className="w-full mt-1 p-2 bg-input border border-border rounded" /></div>
                <div><label>Quilates Sin Especificar</label><input type="number" step="0.01" min="0" value={form.quilates_sin_especificar} onChange={(e) => handleField('quilates_sin_especificar', e.target.value)} className="w-full mt-1 p-2 bg-input border border-border rounded" /></div>
                <div><label>Piedras Sin Tratamiento</label><input type="number" min="0" value={form.piedras_sin_tratamiento} onChange={(e) => handleField('piedras_sin_tratamiento', e.target.value)} className="w-full mt-1 p-2 bg-input border border-border rounded" /></div>
                <div><label>Quilates Sin Tratamiento</label><input type="number" step="0.01" min="0" value={form.quilates_sin_tratamiento} onChange={(e) => handleField('quilates_sin_tratamiento', e.target.value)} className="w-full mt-1 p-2 bg-input border border-border rounded" /></div>
              </div>
            </div>

            {isAdmin && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 border-t border-gray-800 pt-4">
                <div>
                  <label htmlFor="ot-cierre-valor-ct" className="text-xs font-semibold text-gray-300">Valor por Quilate (COP)</label>
                  <CurrencyInput
                    id="ot-cierre-valor-ct"
                    value={form.valor_por_quilate}
                    onChange={(val) => handleField('valor_por_quilate', val)}
                    className="w-full mt-1 p-2 bg-input border border-border rounded"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-gray-300">Fecha Facturación (Opcional)</label>
                  <input type="date" value={form.fecha_facturacion} onChange={(e) => handleField('fecha_facturacion', e.target.value)} className="w-full mt-1 p-2 bg-input border border-border rounded" />
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="text-xs font-semibold text-gray-300">Nota 1 (Aprovechamiento y Tratamientos)</label>
                <textarea rows="3" value={form.nota_proceso} onChange={(e) => handleField('nota_proceso', e.target.value)} className="w-full mt-1 p-2 bg-input border border-border rounded resize-none" />
              </div>
              <div>
                <label className="text-xs font-semibold text-gray-300">Nota 2 (Figuras Talladas y Criterio)</label>
                <textarea rows="3" value={form.nota_figuras} onChange={(e) => handleField('nota_figuras', e.target.value)} className="w-full mt-1 p-2 bg-input border border-border rounded resize-none" />
              </div>
            </div>

            <label className="flex items-center gap-3 p-3 rounded-lg bg-amber-900/20 border border-amber-500/40 text-sm text-amber-200 cursor-pointer">
              <input
                type="checkbox"
                checked={identidadVerificada}
                onChange={(e) => setIdentidadVerificada(e.target.checked)}
                className="w-4 h-4 accent-emerald-500"
              />
              <span>Confirmo que verifiqué la Cédula (CC) física del Portador autorizado antes de cerrar la orden.</span>
            </label>

            <button
              type="submit"
              disabled={isSaving || !canCloseOt}
              className="w-full py-3 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed text-white font-bold rounded-lg cursor-pointer"
            >
              {isSaving ? 'Guardando...' : 'Cerrar Orden de Trabajo'}
            </button>
          </form>
        );
      })()}

      {/* Edición contable posterior al cierre (solo Admin) */}
      {ot.estado === 'Entregada' && isAdmin && (
        <div className="border border-gray-700 rounded-xl p-4 bg-gray-900/30 space-y-3 print:hidden">
          <h4 className="text-sm font-bold text-gray-200">Actualizar Datos Contables / Facturación (Administrador)</h4>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
            <div>
              <label htmlFor="ot-contable-rucom">RUCOM</label>
              <RucomInput
                id="ot-contable-rucom"
                value={form.rucom}
                onChange={(val) => handleField('rucom', val)}
                className="mt-1"
                inputClassName="p-2 bg-input text-foreground"
              />
            </div>
            <div>
              <label htmlFor="ot-contable-valor-ct">Valor por Quilate (COP)</label>
              <CurrencyInput
                id="ot-contable-valor-ct"
                value={form.valor_por_quilate}
                onChange={(val) => handleField('valor_por_quilate', val)}
                className="w-full mt-1 p-2 bg-input border border-border rounded"
              />
            </div>
            <div><label>Fecha Facturación</label><input type="date" value={form.fecha_facturacion} onChange={(e) => handleField('fecha_facturacion', e.target.value)} className="w-full mt-1 p-2 bg-input border border-border rounded" /></div>
          </div>
          <button type="button" onClick={handleUpdateFacturacion} disabled={isSaving} className="bg-blue-600 hover:bg-blue-700 text-white font-bold px-4 py-2 rounded text-sm cursor-pointer">
            Guardar Datos Contables
          </button>
        </div>
      )}
    </div>
  );
}

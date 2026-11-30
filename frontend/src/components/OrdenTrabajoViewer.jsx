import React, { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { fetchAuth } from '../utils/api';
import { useAuthStore } from '../store/useAuthStore';
import DynamicActorSelect from './DynamicActorSelect';

const formatCOP = (val) => {
  if (val == null || Number.isNaN(Number(val))) return '-';
  return new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', minimumFractionDigits: 2 }).format(Number(val));
};

const toIntOrNull = (v) => (v === '' || v == null ? null : parseInt(v, 10));
const toFloatOrNull = (v) => (v === '' || v == null ? null : parseFloat(v));

export default function OrdenTrabajoViewer() {
  const { id: ordenId } = useParams();
  const navigate = useNavigate();
  const isAdmin = useAuthStore((state) => state.isAdmin);

  const [ot, setOt] = useState(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState(null);
  const [isSaving, setIsSaving] = useState(false);
  const [identidadVerificada, setIdentidadVerificada] = useState(false);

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
  });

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
        });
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
    setIsSaving(true);
    try {
      const payload = {
        responsable_entrega_id: toIntOrNull(form.responsable_entrega_id),
        identidad_verificada: identidadVerificada,
        rucom: form.rucom.trim() || null,
        quilates_entregados: parseFloat(form.quilates_entregados),
        piedras_entregadas: parseInt(form.piedras_entregadas, 10),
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
        alert(typeof err.detail === 'string' ? err.detail : JSON.stringify(err.detail));
      }
    } catch (err) {
      console.error(err);
      alert('Error de conexión al cerrar la orden');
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
        alert(err.detail || 'Error al actualizar datos de facturación');
      }
    } catch (err) {
      console.error(err);
    } finally {
      setIsSaving(false);
    }
  };

  const handleExportCSV = () => {
    if (!ot) return;
    const rows = [
      ['Campo', 'Valor'],
      ['Orden de Trabajo', ot.id],
      ['Lote', ot.lote_id],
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
      ['Total en quilates entregados', ot.quilates_entregados ?? ''],
      ['Total en piedras entregados', ot.piedras_entregadas ?? ''],
      ['Total piedras con Aceite/Resina no endurecida', ot.piedras_aceite_resina_no_endurecida ?? ''],
      ['Total quilates con Aceite/Resina no endurecida', ot.quilates_aceite_resina_no_endurecida ?? ''],
      ['Total piedras con Resina endurecida', ot.piedras_resina_endurecida ?? ''],
      ['Total quilates con Resina endurecida', ot.quilates_resina_endurecida ?? ''],
      ['Total piedras Sin Especificar', ot.piedras_sin_especificar ?? ''],
      ['Total quilates Sin Especificar', ot.quilates_sin_especificar ?? ''],
      ['Total piedras Sin Tratamiento', ot.piedras_sin_tratamiento ?? ''],
      ['Total quilates Sin Tratamiento', ot.quilates_sin_tratamiento ?? ''],
      ['Valor por quilate', ot.valor_por_quilate ?? ''],
      ['Total a facturar', ot.total_facturar ?? ''],
      ['Fecha recepción', ot.fecha_recepcion ? new Date(ot.fecha_recepcion).toLocaleDateString('es-CO') : ''],
      ['Fecha entrega', ot.fecha_entrega ? new Date(ot.fecha_entrega).toLocaleDateString('es-CO') : ''],
      ['Fecha facturación', ot.fecha_facturacion ? new Date(ot.fecha_facturacion).toLocaleDateString('es-CO') : ''],
      ['Nota Proceso', ot.nota_proceso || ''],
      ['Nota Figuras', ot.nota_figuras || ''],
    ];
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
          {ot.estado === 'Abierta' && (
            <button
              onClick={() => navigate(`/recepcion?orden_id=${ot.id}`)}
              className="bg-amber-600 hover:bg-amber-700 text-white font-bold px-4 py-2 rounded-lg text-sm cursor-pointer"
            >
              + Agregar Lote a esta OT
            </button>
          )}
          {isAdmin && (
            <>
              <button onClick={() => window.print()} className="bg-gray-700 hover:bg-gray-600 text-white font-bold px-4 py-2 rounded-lg text-sm cursor-pointer">
                Imprimir / PDF Contable
              </button>
              <button onClick={handleExportCSV} className="bg-emerald-700 hover:bg-emerald-600 text-white font-bold px-4 py-2 rounded-lg text-sm cursor-pointer">
                Exportar CSV Contabilidad
              </button>
            </>
          )}
        </div>
      </div>

      {/* Lotes vinculados a esta Orden de Trabajo (1:N) y Portadores Autorizados */}
      {ot.lotes && ot.lotes.length > 0 && (
        <div className="border border-gray-700 rounded-xl p-4 bg-gray-900/30 print:hidden space-y-2">
          <h3 className="text-sm font-bold text-gray-300">Lotes Vinculados ({ot.lotes.length}) y Autorizados para Retiro</h3>
          <div className="flex flex-wrap gap-2">
            {ot.lotes.map((l) => (
              <button
                key={l.id}
                onClick={() => navigate(`/lotes/${l.id}`)}
                className={`px-3 py-1.5 rounded-lg text-xs font-mono border cursor-pointer transition ${
                  l.is_active === 0
                    ? 'border-red-500/40 text-red-400 bg-red-900/20'
                    : 'border-blue-500/40 text-blue-300 bg-blue-900/20 hover:bg-blue-900/40'
                }`}
              >
                {l.id} · {l.tipo_piedra} ({l.calidad.replace('_', ' ')}) · {l.peso_total_ct} ct
                {l.portador_nombre ? ` · Autorizado: ${l.portador_nombre} (${l.portador_cedula || 'S/C'})` : ''}
                {l.is_active === 0 ? ' [Anulado]' : ''}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Reporte Contable ("Detalles Facturación") */}
      <div className="border border-gray-700 print:border-black rounded-xl overflow-hidden bg-background/40 print:bg-white print:text-black">
        <div className="bg-gray-800 print:bg-gray-200 text-center font-bold py-2 border-b border-gray-700 print:border-black">
          Detalles Facturación · {ot.id} ({ot.lote_id})
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-gray-700 print:divide-black text-sm">
          <table className="w-full">
            <tbody className="divide-y divide-gray-700 print:divide-black">
              <tr><td className="p-2 font-semibold">Total en quilates recibidos</td><td className="p-2 text-right font-mono">{ot.quilates_recibidos}</td></tr>
              <tr><td className="p-2 font-semibold">Total en piedras recibidos</td><td className="p-2 text-right font-mono">{ot.piedras_recibidas}</td></tr>
              <tr><td className="p-2 font-semibold text-emerald-400 print:text-black">Total en quilates entregados</td><td className="p-2 text-right font-mono font-bold">{ot.quilates_entregados ?? '-'}</td></tr>
              <tr><td className="p-2 font-semibold text-emerald-400 print:text-black">Total en piedras entregados</td><td className="p-2 text-right font-mono font-bold">{ot.piedras_entregadas ?? '-'}</td></tr>
              <tr><td className="p-2">Total piedras con Aceite/Resina no endurecida</td><td className="p-2 text-right font-mono">{ot.piedras_aceite_resina_no_endurecida ?? '-'}</td></tr>
              <tr><td className="p-2">Total quilates con Aceite/Resina no endurecida</td><td className="p-2 text-right font-mono">{ot.quilates_aceite_resina_no_endurecida ?? '-'}</td></tr>
              <tr><td className="p-2">Total piedras con Resina endurecida</td><td className="p-2 text-right font-mono">{ot.piedras_resina_endurecida ?? '-'}</td></tr>
              <tr><td className="p-2">Total quilates con Resina endurecida</td><td className="p-2 text-right font-mono">{ot.quilates_resina_endurecida ?? '-'}</td></tr>
              <tr><td className="p-2">Total piedras Sin Especificar</td><td className="p-2 text-right font-mono">{ot.piedras_sin_especificar ?? '-'}</td></tr>
              <tr><td className="p-2">Total quilates Sin Especificar</td><td className="p-2 text-right font-mono">{ot.quilates_sin_especificar ?? '-'}</td></tr>
              <tr><td className="p-2">Total piedras Sin Tratamiento</td><td className="p-2 text-right font-mono">{ot.piedras_sin_tratamiento ?? '-'}</td></tr>
              <tr><td className="p-2">Total quilates Sin Tratamiento</td><td className="p-2 text-right font-mono">{ot.quilates_sin_tratamiento ?? '-'}</td></tr>
            </tbody>
          </table>

          <table className="w-full">
            <tbody className="divide-y divide-gray-700 print:divide-black">
              <tr><td className="p-2 font-semibold">Cliente</td><td className="p-2 text-right">{ot.cliente_nombre || '-'}</td></tr>
              <tr><td className="p-2 font-semibold">Nit/CC</td><td className="p-2 text-right font-mono">{ot.cliente_tipo_documento ? `${ot.cliente_tipo_documento} ` : ''}{ot.cliente_cedula || '-'}</td></tr>
              <tr><td className="p-2 font-semibold">Tipo de piedra</td><td className="p-2 text-right">{ot.tipo_piedra || 'Esmeralda'} ({(ot.calidad || 'Fina').replace('_', ' ')})</td></tr>
              <tr><td className="p-2 font-semibold">Responsable Entrega (CC)</td><td className="p-2 text-right">{ot.responsable_entrega_nombre ? `${ot.responsable_entrega_nombre} - ${ot.responsable_entrega_cedula || 'S/C'}` : '-'}</td></tr>
              <tr><td className="p-2 font-semibold">RUCOM</td><td className="p-2 text-right font-mono">{ot.rucom || '-'}</td></tr>
              {isAdmin && (
                <>
                  <tr><td className="p-2 font-semibold">Valor por quilate</td><td className="p-2 text-right font-mono">{formatCOP(ot.valor_por_quilate)}</td></tr>
                  <tr><td className="p-2 font-semibold">Correo</td><td className="p-2 text-right">{ot.cliente_email || '-'}</td></tr>
                  <tr><td className="p-2 font-bold text-emerald-400 print:text-black">Total</td><td className="p-2 text-right font-mono font-bold text-base">{formatCOP(ot.total_facturar)}</td></tr>
                </>
              )}
              <tr><td className="p-2 font-semibold">Fecha recepción</td><td className="p-2 text-right">{ot.fecha_recepcion ? new Date(ot.fecha_recepcion).toLocaleDateString('es-CO') : '-'}</td></tr>
              <tr><td className="p-2 font-semibold">Fecha entrega</td><td className="p-2 text-right">{ot.fecha_entrega ? new Date(ot.fecha_entrega).toLocaleDateString('es-CO') : '-'}</td></tr>
              {isAdmin && (
                <tr><td className="p-2 font-semibold">Fecha facturación</td><td className="p-2 text-right">{ot.fecha_facturacion ? new Date(ot.fecha_facturacion).toLocaleDateString('es-CO') : '-'}</td></tr>
              )}
            </tbody>
          </table>
        </div>

        {(ot.nota_proceso || ot.nota_figuras) && (
          <div className="border-t border-gray-700 print:border-black p-4 space-y-3 text-sm">
            {ot.nota_proceso && <p className="whitespace-pre-line">{ot.nota_proceso}</p>}
            {ot.nota_figuras && <p className="whitespace-pre-line">{ot.nota_figuras}</p>}
          </div>
        )}
      </div>

      {/* Formulario de Cierre / Entrega (si Abierta) */}
      {ot.estado === 'Abierta' && (
        <form onSubmit={handleCerrarOrden} className="space-y-6 border border-gray-700 rounded-xl p-6 bg-gray-900/40 print:hidden">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-lg font-bold text-white">Registrar Salida / Cierre de Orden de Trabajo</h3>
            <button type="button" onClick={generarNotasSugeridas} className="text-xs bg-gray-700 hover:bg-gray-600 px-3 py-1.5 rounded text-emerald-300 cursor-pointer">
              Autocompletar Notas de Facturación
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <div>
              <label className="text-xs font-semibold text-gray-300">Quilates Entregados (Máx {ot.quilates_recibidos} ct) *</label>
              <input type="number" step="0.01" min="0" max={ot.quilates_recibidos} required value={form.quilates_entregados} onChange={(e) => handleField('quilates_entregados', e.target.value)} className="w-full mt-1 p-2 bg-input border border-border rounded text-foreground" />
            </div>
            <div>
              <label className="text-xs font-semibold text-gray-300">Piedras Entregadas (Máx {ot.piedras_recibidas}) *</label>
              <input type="number" min="0" max={ot.piedras_recibidas} required value={form.piedras_entregadas} onChange={(e) => handleField('piedras_entregadas', e.target.value)} className="w-full mt-1 p-2 bg-input border border-border rounded text-foreground" />
            </div>
            <div>
              <label className="text-xs font-semibold text-gray-300">RUCOM (Opcional)</label>
              <input type="text" value={form.rucom} onChange={(e) => handleField('rucom', e.target.value)} className="w-full mt-1 p-2 bg-input border border-border rounded text-foreground" />
            </div>
            <div>
              {isAdmin ? (
                <DynamicActorSelect label="Autorizado que Retira (Portador CC)" role="Portador" value={form.responsable_entrega_id} onSelect={(v) => handleField('responsable_entrega_id', v)} />
              ) : (
                <div>
                  <label className="text-xs font-semibold text-gray-300">Autorizado que Retira (Solo Portadores de esta OT) *</label>
                  <select
                    required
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
                <label className="text-xs font-semibold text-gray-300">Valor por Quilate (COP)</label>
                <input type="number" step="100" min="0" value={form.valor_por_quilate} onChange={(e) => handleField('valor_por_quilate', e.target.value)} className="w-full mt-1 p-2 bg-input border border-border rounded" />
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
              required
              checked={identidadVerificada}
              onChange={(e) => setIdentidadVerificada(e.target.checked)}
              className="w-4 h-4 accent-emerald-500"
            />
            <span>Confirmo que verifiqué la Cédula (CC) física del Portador autorizado antes de entregar la mercancía.</span>
          </label>

          <button type="submit" disabled={isSaving || !identidadVerificada} className="w-full py-3 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-bold rounded-lg cursor-pointer">
            {isSaving ? 'Guardando...' : 'Cerrar y Registrar Entrega de Orden de Trabajo'}
          </button>
        </form>
      )}

      {/* Edición contable posterior al cierre (solo Admin) */}
      {ot.estado === 'Entregada' && isAdmin && (
        <div className="border border-gray-700 rounded-xl p-4 bg-gray-900/30 space-y-3 print:hidden">
          <h4 className="text-sm font-bold text-gray-200">Actualizar Datos Contables / Facturación (Administrador)</h4>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
            <div><label>RUCOM</label><input type="text" value={form.rucom} onChange={(e) => handleField('rucom', e.target.value)} className="w-full mt-1 p-2 bg-input border border-border rounded" /></div>
            <div><label>Valor por Quilate (COP)</label><input type="number" step="100" min="0" value={form.valor_por_quilate} onChange={(e) => handleField('valor_por_quilate', e.target.value)} className="w-full mt-1 p-2 bg-input border border-border rounded" /></div>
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

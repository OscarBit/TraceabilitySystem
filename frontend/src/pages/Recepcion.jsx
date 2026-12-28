import React, { useState, useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { QRCodeSVG } from 'qrcode.react';
import DynamicActorSelect from '../components/DynamicActorSelect';
import CurrencyInput from '../components/CurrencyInput';
import RucomInput from '../components/RucomInput';
import PhotoCaptureInput from '../components/PhotoCaptureInput';
import { formatCOP } from '../utils/currency';
import { fetchAuth } from '../utils/api';
import { useAuthStore } from '../store/useAuthStore';
import { useToastStore } from '../store/useToastStore';

export default function Recepcion() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const ordenIdParam = searchParams.get('orden_id');
  const isAdmin = useAuthStore((state) => state.isAdmin);

  const [ordenActiva, setOrdenActiva] = useState(null);
  const [ordenesAbiertas, setOrdenesAbiertas] = useState([]);

  // Paso 1: Datos de la Orden de Trabajo (solo cliente_id obligatorio)
  const [clienteId, setClienteId] = useState('');
  const [rucom, setRucom] = useState('');
  const [notasRecepcion, setNotasRecepcion] = useState('');
  const [isCreatingCliente, setIsCreatingCliente] = useState(false);

  // Paso 2: Datos del Lote dentro de la OT
  const [responsableId, setResponsableId] = useState('');
  const [portadorId, setPortadorId] = useState('');
  const [valorPorQuilate, setValorPorQuilate] = useState('');
  const [fotoUrl, setFotoUrl] = useState('');
  const [isUploadingFoto, setIsUploadingFoto] = useState(false);
  const [isCreatingOperador, setIsCreatingOperador] = useState(false);
  const [isCreatingPortador, setIsCreatingPortador] = useState(false);
  const [cantidadPiedras, setCantidadPiedras] = useState(1);
  const [pesoTotal, setPesoTotal] = useState('');
  const [tipoPiedra, setTipoPiedra] = useState('Esmeralda');
  const [calidad, setCalidad] = useState('Fina');
  const [trazabilidadPorPieza, setTrazabilidadPorPieza] = useState(false);
  const [modoConteo, setModoConteo] = useState('Especifico');
  const [pesoPiedraMuestra, setPesoPiedraMuestra] = useState('');
  const [loteGenerado, setLoteGenerado] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showConfirmModal, setShowConfirmModal] = useState(false);

  useEffect(() => {
    if (!showConfirmModal) return;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') setShowConfirmModal(false);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [showConfirmModal]);

  const isCreatingActors = isCreatingCliente || isCreatingOperador || isCreatingPortador;

  useEffect(() => {
    const loadOpenOrders = async () => {
      try {
        const res = await fetchAuth('/ordenes/?estado=Abierta');
        if (res.ok) {
          const list = await res.json();
          setOrdenesAbiertas(list);
          if (ordenIdParam) {
            const match = list.find((o) => o.id === ordenIdParam);
            if (match) {
              setOrdenActiva(match);
              setClienteId(String(match.cliente_id || ''));
              setResponsableId(String(match.responsable_recepcion_id || ''));
              if (match.responsable_entrega_id) setPortadorId(String(match.responsable_entrega_id));
            }
          }
        }
      } catch (e) {
        console.error(e);
      }
    };
    loadOpenOrders();
  }, [ordenIdParam]);

  const handleCrearOrden = async () => {
    const addToast = useToastStore.getState().addToast;
    if (!clienteId) {
      addToast({
        type: 'warning',
        title: 'Datos obligatorios',
        message: 'Error al abrir OT: Falta seleccionar el Cliente (Dueño)',
      });
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await fetchAuth('/ordenes/', {
        method: 'POST',
        body: JSON.stringify({
          cliente_id: parseInt(clienteId, 10),
          rucom: rucom.trim() || null,
          notas_recepcion: notasRecepcion.trim() || null,
        }),
      });
      if (res.ok) {
        const ot = await res.json();
        setOrdenActiva(ot);
      } else {
        const err = await res.json().catch(() => ({}));
        addToast({
          type: 'error',
          title: 'Error al abrir OT',
          message: err.detail || 'Error al abrir la Orden de Trabajo',
        });
      }
    } catch (e) {
      console.error(e);
      addToast({
        type: 'error',
        title: 'Error de conexión',
        message: 'Error de conexión con el backend',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const esTrazablePorPieza = calidad === 'Fina' || trazabilidadPorPieza;
  const esGranelEstimado = !esTrazablePorPieza && modoConteo === 'Estimado';
  const pesoTotalNum = parseFloat(pesoTotal);
  const pesoMuestraNum = parseFloat(pesoPiedraMuestra);
  const cantidadEstimada =
    esGranelEstimado && pesoTotalNum > 0 && pesoMuestraNum > 0 && pesoMuestraNum <= pesoTotalNum
      ? Math.max(1, Math.floor(pesoTotalNum / pesoMuestraNum))
      : null;

  const handleRegistrarLote = () => {
    const missingFields = [];
    if (!responsableId) missingFields.push('Operador que Recibe');
    if (!portadorId) missingFields.push('Portador que Entrega (con CC)');
    if (!pesoTotal || pesoTotalNum <= 0) missingFields.push('Peso Total Estimado (> 0)');
    if (esGranelEstimado) {
      if (!pesoPiedraMuestra || Number.isNaN(pesoMuestraNum) || pesoMuestraNum <= 0) {
        missingFields.push('Peso de Piedra Muestra válido (> 0 ct)');
      } else if (pesoTotalNum > 0 && pesoMuestraNum > pesoTotalNum) {
        missingFields.push('Peso de Piedra Muestra no puede superar el Peso Total');
      }
    } else if (cantidadPiedras < 1) {
      missingFields.push('Cantidad de Piedras válida');
    }
    if (missingFields.length > 0) {
      useToastStore.getState().addToast({
        type: 'warning',
        title: 'Campos requeridos',
        message: `Error al generar lote: ${missingFields.join(', ')}`,
      });
      return;
    }
    setShowConfirmModal(true);
  };

  const confirmRegistrarLote = async () => {
    setShowConfirmModal(false);
    setIsSubmitting(true);
    try {
      const payload = {
        orden_trabajo_id: ordenActiva.id,
        cliente_id: ordenActiva.cliente_id || parseInt(clienteId, 10),
        responsable_id: parseInt(responsableId, 10),
        portador_id: parseInt(portadorId, 10),
        peso_total_ct: parseFloat(pesoTotal),
        tipo_piedra: tipoPiedra.trim() || 'Esmeralda',
        calidad,
        trazabilidad_por_pieza: esTrazablePorPieza,
        modo_conteo: esGranelEstimado ? 'Estimado' : 'Especifico',
      };
      if (esGranelEstimado) {
        payload.peso_piedra_muestra_ct = parseFloat(pesoPiedraMuestra);
      } else {
        payload.cantidad_piedras = parseInt(cantidadPiedras, 10);
      }
      if (isAdmin && valorPorQuilate !== '' && valorPorQuilate != null) {
        payload.valor_por_quilate = parseFloat(valorPorQuilate);
      }
      if (fotoUrl) {
        payload.foto_url = fotoUrl;
      }

      const res = await fetchAuth('/lotes/', {
        method: 'POST',
        body: JSON.stringify(payload),
      });

      if (res.ok) {
        const data = await res.json();
        setLoteGenerado(data);
      } else {
        const err = await res.json();
        useToastStore.getState().addToast({
          type: 'error',
          title: 'Error al crear lote',
          message: err.detail || 'Error al crear el lote',
        });
      }
    } catch (e) {
      console.error(e);
      useToastStore.getState().addToast({
        type: 'error',
        title: 'Error de conexión',
        message: 'Error de conexión con el backend',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleAgregarOtroLote = () => {
    setLoteGenerado(null);
    setCantidadPiedras(1);
    setPesoTotal('');
    setModoConteo('Especifico');
    setPesoPiedraMuestra('');
    setValorPorQuilate('');
    setFotoUrl('');
  };

  if (loteGenerado) {
    const appBaseUrl = (import.meta.env.VITE_APP_URL && !import.meta.env.VITE_APP_URL.includes('localhost'))
      ? import.meta.env.VITE_APP_URL
      : window.location.origin;

    return (
      <div className="w-full max-w-4xl bg-card rounded-2xl border border-border p-8 shadow-2xl">
        <div className="flex flex-wrap justify-between items-center gap-3 mb-6 print:hidden">
          <h2 className="text-2xl font-bold text-primary">Lote Agregado a {loteGenerado.orden_trabajo_id}</h2>
          <div className="flex flex-wrap gap-2">
            <button onClick={() => window.print()} className="bg-blue-600 hover:bg-blue-700 text-white font-bold px-4 py-2 rounded-lg cursor-pointer">
              🖨️ Imprimir QRs
            </button>
            <button onClick={handleAgregarOtroLote} className="bg-amber-600 hover:bg-amber-700 text-white font-bold px-4 py-2 rounded-lg cursor-pointer">
              + Agregar Otro Lote a esta OT
            </button>
            <button onClick={() => navigate(`/ordenes/${loteGenerado.orden_trabajo_id}`)} className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-4 py-2 rounded-lg cursor-pointer">
              Ir a Orden de Trabajo
            </button>
          </div>
        </div>

        <div className="print-area">
          <div className="mb-8 border-b border-gray-700 pb-4">
            <h3 className="text-xl font-bold text-white print:text-black">Lote Principal: {loteGenerado.id}</h3>
            <p className="text-sm text-emerald-400 print:text-black font-semibold">
              Orden de Trabajo: {loteGenerado.orden_trabajo_id} · {loteGenerado.tipo_piedra} ({loteGenerado.calidad?.replace('_', ' ')})
            </p>
            <p className="text-gray-400 print:text-gray-600 text-sm mt-1">
              {loteGenerado.calidad === 'Fina' || loteGenerado.trazabilidad_por_pieza
                ? 'Este QR identifica el lote completo. Cada piedra tiene su QR individual.'
                : loteGenerado.modo_conteo === 'Estimado'
                  ? `Lote a granel por conteo estimado (~${loteGenerado.cantidad_piedras} piedras · muestra ${loteGenerado.peso_piedra_muestra_ct} ct): trazabilidad agrupada por código de lote.`
                  : 'Lote a granel comercial: trazabilidad agrupada únicamente por código de lote.'}
            </p>
            <div className="mt-4 p-4 bg-white inline-block rounded-lg">
              <QRCodeSVG value={`${appBaseUrl}/lotes/${loteGenerado.id}${loteGenerado.qr_token ? `?token=${loteGenerado.qr_token}` : ''}`} size={128} />
            </div>
          </div>

          {loteGenerado.piedras_generadas?.length > 0 && (
            <>
              <h3 className="text-lg font-bold text-white print:text-black mb-4">Códigos Individuales ({loteGenerado.piedras_generadas.length} piedras)</h3>
              <div className="grid grid-cols-2 md:grid-cols-3 gap-6">
                {loteGenerado.piedras_generadas.map((piedra) => (
                  <div key={piedra.id} className="border border-gray-700 print:border-gray-300 p-4 rounded-xl flex flex-col items-center gap-2">
                    <p className="font-mono text-sm text-gray-300 print:text-black">{piedra.id}</p>
                    <div className="p-2 bg-white rounded-lg">
                      <QRCodeSVG value={`${appBaseUrl}/trazabilidad/${piedra.id}${piedra.qr_token ? `?token=${piedra.qr_token}` : ''}`} size={100} />
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="w-full max-w-2xl bg-card rounded-2xl border border-border p-8 shadow-2xl print:hidden">
      <h2 className="text-2xl font-bold text-primary mb-2 flex justify-between items-center">
        {ordenActiva ? `Paso 2: Registrar Lote en ${ordenActiva.id}` : 'Paso 1: Abrir Orden de Trabajo'}
        <button onClick={() => navigate('/')} className="text-sm bg-border px-3 py-1 rounded hover:bg-gray-700 cursor-pointer">Volver</button>
      </h2>
      <p className="text-sm text-gray-400 mb-6">
        {ordenActiva
          ? `Cliente: ${ordenActiva.cliente_nombre || ordenActiva.cliente_id} · Puedes agregar uno o varios lotes a esta Orden de Trabajo.`
          : 'Toda recepción inicia abriendo una Orden de Trabajo (OT) o seleccionando una OT abierta.'}
      </p>

      {!ordenActiva ? (
        <div className="space-y-5">
          {ordenesAbiertas.length > 0 && (
            <div className="p-4 rounded-xl bg-gray-800/40 border border-gray-700">
              <label className="text-xs font-semibold text-amber-400 uppercase tracking-wider block mb-2">
                ¿Continuar con una Orden de Trabajo abierta?
              </label>
              <select
                defaultValue=""
                onChange={(e) => {
                  const found = ordenesAbiertas.find((o) => o.id === e.target.value);
                  if (found) setOrdenActiva(found);
                }}
                className="w-full p-2.5 bg-input border border-border rounded-lg text-foreground text-sm outline-none"
              >
                <option value="" disabled>-- Seleccionar OT abierta ({ordenesAbiertas.length}) --</option>
                {ordenesAbiertas.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.id} · {o.cliente_nombre || `Cliente #${o.cliente_id}`} ({o.lotes?.length || 0} lotes)
                  </option>
                ))}
              </select>
            </div>
          )}

          <DynamicActorSelect
            label="Cliente (Dueño)"
            role="Cliente"
            value={clienteId}
            onSelect={setClienteId}
            onIsCreatingChange={setIsCreatingCliente}
          />

          <div>
            <label htmlFor="recepcion-rucom" className="text-sm font-semibold text-gray-300">RUCOM (Opcional · Propio de esta OT)</label>
            <RucomInput
              id="recepcion-rucom"
              value={rucom}
              onChange={setRucom}
              className="mt-1"
              inputClassName="p-2.5 bg-input text-foreground"
            />
          </div>

          <div>
            <label className="text-sm font-semibold text-gray-300">Notas de Recepción / Instrucciones OT (Opcional)</label>
            <textarea rows="2" placeholder="Observaciones iniciales del material o trabajo solicitado..." value={notasRecepcion} onChange={(e) => setNotasRecepcion(e.target.value)} className="w-full mt-1 p-2.5 bg-input border border-border rounded-lg text-foreground outline-none focus:border-blue-500 resize-none" />
          </div>

          <button
            onClick={handleCrearOrden}
            disabled={isSubmitting || isCreatingActors}
            className="w-full py-3 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-bold rounded-lg transition cursor-pointer"
          >
            {isSubmitting ? 'Abriendo Orden...' : 'Abrir Orden de Trabajo y Continuar →'}
          </button>
        </div>
      ) : (
        <div className="space-y-6">
          <DynamicActorSelect
            label="Operador que Recibe (Equipo)"
            role="Operador"
            value={responsableId}
            onSelect={setResponsableId}
            onIsCreatingChange={setIsCreatingOperador}
          />
          <DynamicActorSelect
            label="Portador que Entrega este Lote (Autorizado para Retiro)"
            role="Portador"
            value={portadorId}
            onSelect={setPortadorId}
            onIsCreatingChange={setIsCreatingPortador}
          />
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="text-sm font-semibold text-gray-300">Tipo de Piedra</label>
              <select value={tipoPiedra} onChange={(e) => setTipoPiedra(e.target.value)} className="w-full mt-1 p-2.5 bg-input border border-border rounded-lg text-foreground outline-none focus:border-blue-500">
                <option value="Esmeralda">Esmeralda</option>
                <option value="Rubí">Rubí</option>
                <option value="Zafiro">Zafiro</option>
                <option value="Otra">Otra</option>
              </select>
            </div>
            <div>
              <label className="text-sm font-semibold text-gray-300">Calidad del Lote</label>
              <select
                value={calidad}
                onChange={(e) => {
                  const nextCalidad = e.target.value;
                  setCalidad(nextCalidad);
                  if (nextCalidad === 'Fina') {
                    setTrazabilidadPorPieza(true);
                    setModoConteo('Especifico');
                    setPesoPiedraMuestra('');
                  } else {
                    setTrazabilidadPorPieza(false);
                  }
                }}
                className="w-full mt-1 p-2.5 bg-input border border-border rounded-lg text-foreground outline-none focus:border-blue-500"
              >
                <option value="Fina">Fina (Alto valor · Trazabilidad por piedra)</option>
                <option value="Comercial_A">Comercial A (Granel o por pieza)</option>
                <option value="Comercial_B">Comercial B (Granel o por pieza)</option>
                <option value="Comercial_C">Comercial C (Granel o por pieza)</option>
              </select>
            </div>
          </div>

          {calidad !== 'Fina' && (
            <div className="p-4 rounded-xl bg-blue-950/30 border border-blue-500/30 space-y-3">
              <div>
                <label className="text-xs font-semibold text-blue-300 uppercase tracking-wider block mb-2">
                  Tipo de Trazabilidad del Lote
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className={`flex items-center gap-2 p-3 rounded-lg border cursor-pointer text-sm ${!trazabilidadPorPieza ? 'border-blue-500 bg-blue-900/30 text-white' : 'border-gray-700 bg-gray-900/40 text-gray-300'}`}>
                    <input
                      type="radio"
                      name="trazabilidadTipo"
                      checked={!trazabilidadPorPieza}
                      onChange={() => setTrazabilidadPorPieza(false)}
                    />
                    <span>A granel (solo QR de lote)</span>
                  </label>
                  <label className={`flex items-center gap-2 p-3 rounded-lg border cursor-pointer text-sm ${trazabilidadPorPieza ? 'border-emerald-500 bg-emerald-900/30 text-white' : 'border-gray-700 bg-gray-900/40 text-gray-300'}`}>
                    <input
                      type="radio"
                      name="trazabilidadTipo"
                      checked={trazabilidadPorPieza}
                      onChange={() => {
                        setTrazabilidadPorPieza(true);
                        setModoConteo('Especifico');
                        setPesoPiedraMuestra('');
                      }}
                    />
                    <span>Por pieza (QR individual por piedra)</span>
                  </label>
                </div>
              </div>

              {!trazabilidadPorPieza && (
              <>
              <label className="text-xs font-semibold text-blue-300 uppercase tracking-wider block">
                Modo de Conteo del Lote a Granel
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className={`flex items-center gap-2 p-3 rounded-lg border cursor-pointer text-sm ${modoConteo === 'Especifico' ? 'border-blue-500 bg-blue-900/30 text-white' : 'border-gray-700 bg-gray-900/40 text-gray-300'}`}>
                  <input
                    type="radio"
                    name="modoConteo"
                    value="Especifico"
                    checked={modoConteo === 'Especifico'}
                    onChange={() => setModoConteo('Especifico')}
                  />
                  <span>Número específico (piedras contadas)</span>
                </label>
                <label className={`flex items-center gap-2 p-3 rounded-lg border cursor-pointer text-sm ${modoConteo === 'Estimado' ? 'border-emerald-500 bg-emerald-900/30 text-white' : 'border-gray-700 bg-gray-900/40 text-gray-300'}`}>
                  <input
                    type="radio"
                    name="modoConteo"
                    value="Estimado"
                    checked={modoConteo === 'Estimado'}
                    onChange={() => setModoConteo('Estimado')}
                  />
                  <span>Número estimado (por piedra promedio)</span>
                </label>
              </div>
              </>
              )}
            </div>
          )}

          <div className="grid grid-cols-2 gap-4">
            {esGranelEstimado ? (
              <div>
                <label className="text-sm font-semibold text-gray-300">Peso de 1 Piedra Muestra (ct)</label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  placeholder="Ej: 4.7"
                  value={pesoPiedraMuestra}
                  onChange={(e) => setPesoPiedraMuestra(e.target.value)}
                  className="w-full mt-1 p-2.5 bg-input border border-emerald-500/60 rounded-lg text-foreground outline-none focus:border-emerald-400"
                />
                {cantidadEstimada !== null && (
                  <p className="text-xs text-emerald-400 mt-1 font-semibold">
                    Estimación: ~{cantidadEstimada} piedras (no exige motivo de discrepancia al cerrar)
                  </p>
                )}
              </div>
            ) : (
              <div>
                <label className="text-sm font-semibold text-gray-300">Cantidad de Piedras</label>
                <input type="number" min="1" value={cantidadPiedras} onChange={(e) => setCantidadPiedras(e.target.value)} className="w-full mt-1 p-2.5 bg-input border border-border rounded-lg text-foreground outline-none focus:border-blue-500" />
              </div>
            )}
            <div>
              <label className="text-sm font-semibold text-gray-300">Peso Total Estimado (ct)</label>
              <input type="number" step="0.01" min="0" value={pesoTotal} onChange={(e) => setPesoTotal(e.target.value)} className="w-full mt-1 p-2.5 bg-input border border-border rounded-lg text-foreground outline-none focus:border-blue-500" />
            </div>
          </div>

          {isAdmin && (
            <div>
              <label htmlFor="valor-por-quilate" className="text-sm font-semibold text-gray-300">Valor por Quilate COP (Opcional · Solo Admin)</label>
              <CurrencyInput
                id="valor-por-quilate"
                value={valorPorQuilate}
                onChange={setValorPorQuilate}
                className="w-full mt-1 p-2.5 bg-input border border-border rounded-lg text-foreground outline-none focus:border-blue-500"
              />
              {pesoTotalNum > 0 && valorPorQuilate !== '' && !Number.isNaN(Number(valorPorQuilate)) && (
                <p className="text-xs text-emerald-400 mt-1 font-semibold">
                  {`Estimado lote: ${formatCOP(pesoTotalNum * Number(valorPorQuilate))}`}
                </p>
              )}
            </div>
          )}

          <div>
            <label className="text-sm font-semibold text-gray-300 block mb-2">Fotografía del Lote (Opcional · WebP)</label>
            <PhotoCaptureInput
              value={fotoUrl}
              onChange={setFotoUrl}
              previewAlt="Vista previa del lote"
              uploadLabel="Subir Fotografía"
              changeLabel="Cambiar Fotografía"
            />
          </div>

          <div className="flex gap-3">
            <button
              type="button"
              onClick={() => setOrdenActiva(null)}
              className="px-4 py-3 bg-gray-700 hover:bg-gray-600 text-white font-bold rounded-lg cursor-pointer"
            >
              Cambiar OT
            </button>
            <button
              onClick={handleRegistrarLote}
              disabled={isSubmitting || isCreatingActors || isUploadingFoto}
              className="flex-1 py-3 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-bold rounded-lg transition shadow-lg shadow-blue-500/20 cursor-pointer"
            >
              {isSubmitting ? 'Registrando...' : 'Registrar Lote y Generar QRs'}
            </button>
          </div>
        </div>
      )}

      {showConfirmModal && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 bg-black/80 flex items-center justify-center z-50 print:hidden"
        >
          <div className="bg-card border border-border p-8 rounded-2xl shadow-2xl max-w-md w-full relative">
            <h3 className="text-2xl font-bold text-white mb-4">Confirmar Lote en {ordenActiva?.id}</h3>
            <div className="bg-background border border-border rounded-xl p-4 mb-6 space-y-2 text-sm">
              <div className="flex justify-between"><span className="text-gray-400">Orden de Trabajo:</span><span className="font-bold text-emerald-400">{ordenActiva?.id}</span></div>
              <div className="flex justify-between"><span className="text-gray-400">Material / Calidad:</span><span className="font-bold text-white">{tipoPiedra} · {calidad.replace('_', ' ')}</span></div>
              <div className="flex justify-between">
                <span className="text-gray-400">Cantidad Piedras:</span>
                <span className="font-bold text-emerald-400">
                  {esGranelEstimado ? `~${cantidadEstimada} (Estimado · muestra ${pesoPiedraMuestra} ct)` : cantidadPiedras}
                </span>
              </div>
              <div className="flex justify-between"><span className="text-gray-400">Peso Total (ct):</span><span className="font-bold text-blue-400">{pesoTotal} ct</span></div>
            </div>
            <div className="flex gap-4">
              <button onClick={() => setShowConfirmModal(false)} className="flex-1 py-3 bg-gray-700 hover:bg-gray-600 text-white font-bold rounded-lg">Cancelar</button>
              <button onClick={confirmRegistrarLote} className="flex-1 py-3 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-lg">Confirmar y Crear</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

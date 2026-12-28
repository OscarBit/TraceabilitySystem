import React, { useState, useEffect } from 'react';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import { QRCodeSVG } from 'qrcode.react';
import { useStoneStore } from '../store/useStoneStore';
import { useAuthStore } from '../store/useAuthStore';
import DynamicActorSelect from './DynamicActorSelect';
import PhotoCaptureInput from './PhotoCaptureInput';
import { fetchAuth } from '../utils/api';
import { useToastStore } from '../store/useToastStore';

const ESTADOS = ['Ingreso', 'Tratamiento', 'Desbaste', 'Tallado', 'Entregado'];
const TRATAMIENTO_TIPOS = [
  'Aceite/Resina no endurecida',
  'Resina endurecida',
  'Aceite natural',
  'Resina sintética',
  'Otro',
];

const normalizeUrlList = (arr) => (Array.isArray(arr) ? Array.from(new Set(arr.filter(Boolean))) : []);

const extractFotosUrls = (rec) => {
  if (!rec) return [];
  if (Array.isArray(rec.fotos_urls)) {
    return Array.from(new Set(rec.fotos_urls.filter(Boolean)));
  }
  if (rec.foto_url) {
    return [rec.foto_url];
  }
  return [];
};

const resolveImgUrl = (url) => {
  if (!url) return '';
  if (url.startsWith('http://') || url.startsWith('https://') || url.startsWith('data:') || url.startsWith('blob:')) {
    return url;
  }
  return `${import.meta.env.VITE_API_URL || ''}${url}`;
};

export default function StoneViewer() {
  const { id: piedraId } = useParams();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const qrToken = searchParams.get('token');

  const [activeTab, setActiveTab] = useState('Ingreso');
  const [formData, setFormData] = useState({});
  const [isReadOnly, setIsReadOnly] = useState(false);
  const [errorMsg, setErrorMsg] = useState(null);
  const [isSaving, setIsSaving] = useState(false);
  const [isAdminEditing, setIsAdminEditing] = useState(false);
  const [isReverting, setIsReverting] = useState(false);
  const [procesos, setProcesos] = useState([]);
  const [tratamientosCatalogo, setTratamientosCatalogo] = useState([]);
  const [newTratamientoNombre, setNewTratamientoNombre] = useState('');
  const [ubicaciones, setUbicaciones] = useState([]);
  const [showNewProcesoModal, setShowNewProcesoModal] = useState(false);
  const [newProceso, setNewProceso] = useState({ nombre: '', descripcion: '' });
  const [detalle, setDetalle] = useState(null);

  // Split / Recortes modal
  const [showSplitModal, setShowSplitModal] = useState(false);
  const [splitPostCorteCt, setSplitPostCorteCt] = useState('');
  const [splitRecortes, setSplitRecortes] = useState([{ peso_ct: '', plan_corte: '' }]);
  const [splitNota, setSplitNota] = useState('');
  const [splitFotoUrl, setSplitFotoUrl] = useState('');
  const [isSplitting, setIsSplitting] = useState(false);
  const [recortesGenerados, setRecortesGenerados] = useState([]);

  useEffect(() => {
    if (!showNewProcesoModal && !showSplitModal) return;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        setShowNewProcesoModal(false);
        setShowSplitModal(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [showNewProcesoModal, showSplitModal]);
  const { estadosHistorial, setEstadosHistorial, updatePiedraState } = useStoneStore();
  const isAdmin = useAuthStore((state) => state.isAdmin);
  const user = useAuthStore((state) => state.user);
  const canWorkshop = isAdmin || ['Administrador', 'Operador', 'Tallador'].includes(user?.rol);

  useEffect(() => {
    setRecortesGenerados([]);
    fetchDetalle();
    fetchHistory();
    fetchProcesos();
    fetchUbicaciones();
  }, [piedraId, qrToken]);

  const fetchDetalle = async () => {
    try {
      const url = qrToken
        ? `/piedras/${piedraId}/detalle?token=${encodeURIComponent(qrToken)}`
        : `/piedras/${piedraId}/detalle`;
      const res = await fetchAuth(url);
      if (res.ok) {
        const data = await res.json();
        if (data && data.id) {
          setDetalle(data);
        }
      }
    } catch (e) {
      console.error(e);
    }
  };

  const fetchProcesos = async () => {
    try {
      const [resProc, resTrat] = await Promise.all([
        fetchAuth('/procesos/'),
        fetchAuth('/tratamientos/'),
      ]);
      if (resProc.ok) {
        setProcesos(await resProc.json());
      }
      if (resTrat.ok) {
        const tData = await resTrat.json();
        setTratamientosCatalogo(Array.isArray(tData) ? tData : []);
      }
    } catch (e) {
      console.error(e);
    }
  };

  const fetchUbicaciones = async () => {
    try {
      const res = await fetchAuth('/ubicaciones/');
      if (res.ok) {
        setUbicaciones(await res.json());
      }
    } catch (e) {
      console.error(e);
    }
  };

  const handleCrearProceso = async () => {
    if (!newProceso.nombre) return;
    try {
      const res = await fetchAuth('/procesos/', {
        method: 'POST',
        body: JSON.stringify(newProceso)
      });
      if (res.ok) {
        setShowNewProcesoModal(false);
        setNewProceso({ nombre: '', descripcion: '' });
        fetchProcesos(); // Refresh list
      } else {
        const err = await res.json();
        useToastStore.getState().addToast({
          type: 'error',
          title: 'Error al crear proceso',
          message: err.detail || 'Error al crear proceso',
        });
      }
    } catch (e) {
      console.error(e);
      useToastStore.getState().addToast({
        type: 'error',
        title: 'Error de conexión',
        message: 'Error de conexión',
      });
    }
  };

  const fetchHistory = async () => {
    try {
      setErrorMsg(null);
      const url = qrToken 
        ? `/piedras/${piedraId}/historial?token=${encodeURIComponent(qrToken)}`
        : `/piedras/${piedraId}/historial`;
      const res = await fetchAuth(url);
      if (res.ok) {
        const data = await res.json();
        setEstadosHistorial(data);
        // Find latest state to set active tab
        if (data.length > 0) {
          const latestState = data[data.length - 1].estado_registrado;
          setActiveTab(latestState);
          loadFormDataForState(latestState, data);
        } else {
          // If no history, it's just 'Ingreso'
          setActiveTab('Ingreso');
          loadFormDataForState('Ingreso', []);
        }
      } else {
        const err = await res.json();
        setErrorMsg(err.detail || "Error al cargar la información");
      }
    } catch (e) {
      console.error(e);
      setErrorMsg("Error de conexión con el servidor");
    }
  };

  const loadFormDataForState = (estadoName, historyArray = estadosHistorial) => {
    const record = [...historyArray].reverse().find(h => h.estado_registrado === estadoName);
    
    // Check if the state being viewed is older than the current actual state
    const currentActualState = historyArray.length > 0 ? historyArray[historyArray.length - 1].estado_registrado : 'Ingreso';
    const isPast = ESTADOS.indexOf(estadoName) < ESTADOS.indexOf(currentActualState);
    const isCompleted = record !== undefined;
    
    setIsReadOnly(isPast || isCompleted);
    setIsAdminEditing(false);
    
    if (record) {
      const fotosUrls = extractFotosUrls(record);
      setFormData({
        ...record,
        fotos_urls: fotosUrls,
        foto_url: fotosUrls[0] || record.foto_url || '',
        requiere_tratamiento: Boolean(record.requiere_tratamiento),
        tipos_tratamiento: normalizeUrlList(record.tipos_tratamiento),
        peso_post_tratamiento_ct: record.peso_post_tratamiento_ct ?? '',
        notas_tratamiento: record.notas_tratamiento || '',
        fotos_tratamiento_urls: normalizeUrlList(record.fotos_tratamiento_urls),
      });
    } else {
      // Inherit metadata (not stage photos) if moving to a new state
      const previousStateRecord = historyArray.length > 0 ? historyArray[historyArray.length - 1] : {};
      setFormData({
        peso_ct: previousStateRecord.peso_ct || '',
        longitud_mm: previousStateRecord.longitud_mm || '',
        ancho_mm: previousStateRecord.ancho_mm || '',
        profundo_mm: previousStateRecord.profundo_mm || '',
        proceso_id: previousStateRecord.proceso_id || '',
        ubicacion_id: previousStateRecord.ubicacion_id || '',
        plan_corte: previousStateRecord.plan_corte || '',
        foto_url: '',
        fotos_urls: [],
        notas: '',
        requiere_tratamiento: estadoName === 'Tratamiento'
          ? true
          : (previousStateRecord ? Boolean(previousStateRecord.requiere_tratamiento) : false),
        tipos_tratamiento: normalizeUrlList(previousStateRecord.tipos_tratamiento),
        peso_post_tratamiento_ct: previousStateRecord.peso_post_tratamiento_ct ?? '',
        notas_tratamiento: previousStateRecord.notas_tratamiento || '',
        fotos_tratamiento_urls: normalizeUrlList(previousStateRecord.fotos_tratamiento_urls),
      });
    }
  };

  const handleTabClick = (estado) => {
    const currentActualState = estadosHistorial.length > 0
      ? estadosHistorial[estadosHistorial.length - 1].estado_registrado
      : (detalle?.estado_actual || 'Ingreso');
    if (currentActualState === 'Entregado' && estado !== 'Entregado' && !estadosHistorial.some((h) => h.estado_registrado === estado)) {
      return;
    }
    setActiveTab(estado);
    loadFormDataForState(estado);
  };

  const handleChange = (e) => {
    const { name, value } = e.target;
    if (name === 'proceso_id') {
      const selectedProceso = procesos.find((p) => String(p.id) === String(value));
      setFormData(prev => ({
        ...prev,
        proceso_id: value,
        plan_corte: selectedProceso ? selectedProceso.nombre : prev.plan_corte,
      }));
      return;
    }
    setFormData(prev => ({ ...prev, [name]: value }));
  };

  const handleRevertToState = async () => {
    if (isReverting) return;
    const addToast = useToastStore.getState().addToast;
    setIsReverting(true);
    try {
      const res = await fetchAuth(`/piedras/${piedraId}/revertir`, {
        method: 'POST',
        body: JSON.stringify({ estado_destino: activeTab }),
      });
      if (res.ok) {
        await fetchDetalle();
        await fetchHistory();
        updatePiedraState(piedraId, activeTab);
        setIsAdminEditing(true);
        addToast({
          type: 'success',
          title: 'Estado revertido',
          message: `La piedra volvió a ${activeTab}. Edición habilitada.`,
        });
      } else {
        const err = await res.json();
        addToast({
          type: 'error',
          title: 'Error al revertir estado',
          message: err.detail || 'No se pudo revertir el estado',
        });
      }
    } catch (e) {
      console.error(e);
      addToast({
        type: 'error',
        title: 'Error de conexión',
        message: 'Error de conexión al revertir el estado',
      });
    } finally {
      setIsReverting(false);
    }
  };

  const handleAddPhoto = (url) => {
    if (!url) return;
    setFormData((prev) => {
      const current = extractFotosUrls(prev);
      if (current.includes(url)) {
        return prev;
      }
      const nextFotos = [...current, url];
      return {
        ...prev,
        fotos_urls: nextFotos,
        foto_url: nextFotos[0] || '',
      };
    });
  };

  const handleDiscardPhoto = (urlToRemove) => {
    setFormData((prev) => {
      const current = extractFotosUrls(prev);
      const nextFotos = current.filter((u) => u !== urlToRemove);
      return {
        ...prev,
        fotos_urls: nextFotos,
        foto_url: nextFotos[0] || '',
      };
    });
  };

  const handleToggleTratamientoTipo = (tipo) => {
    setFormData((prev) => {
      const current = normalizeUrlList(prev.tipos_tratamiento);
      const exists = current.includes(tipo);
      return {
        ...prev,
        tipos_tratamiento: exists ? current.filter((t) => t !== tipo) : [...current, tipo],
      };
    });
  };

  const handleAddTratamientoPhoto = (url) => {
    if (!url) return;
    setFormData((prev) => {
      const current = normalizeUrlList(prev.fotos_tratamiento_urls);
      if (current.includes(url)) return prev;
      return { ...prev, fotos_tratamiento_urls: [...current, url] };
    });
  };

  const handleDiscardTratamientoPhoto = (urlToRemove) => {
    setFormData((prev) => ({
      ...prev,
      fotos_tratamiento_urls: normalizeUrlList(prev.fotos_tratamiento_urls).filter((u) => u !== urlToRemove),
    }));
  };

  const handleSave = async () => {
    if (isSaving) return;
    const addToast = useToastStore.getState().addToast;
    setIsSaving(true);
    try {
      const toNumOrNull = (v) => (v === '' || v === null || v === undefined ? null : Number(v));
      const fotosUrls = extractFotosUrls(formData);
      const reqTratamiento = Boolean(formData.requiere_tratamiento);
      const payload = {
        estado: activeTab,
        peso_ct: toNumOrNull(formData.peso_ct),
        longitud_mm: toNumOrNull(formData.longitud_mm),
        ancho_mm: toNumOrNull(formData.ancho_mm),
        profundo_mm: toNumOrNull(formData.profundo_mm),
        plan_corte: formData.plan_corte || null,
        proceso_id: toNumOrNull(formData.proceso_id),
        ubicacion_id: toNumOrNull(formData.ubicacion_id),
        tallador_id: toNumOrNull(formData.tallador_id),
        foto_url: fotosUrls[0] || null,
        fotos_urls: fotosUrls,
        notas: formData.notas ?? null,
        requiere_tratamiento: reqTratamiento,
        tipos_tratamiento: reqTratamiento ? normalizeUrlList(formData.tipos_tratamiento) : [],
        peso_post_tratamiento_ct: reqTratamiento ? toNumOrNull(formData.peso_post_tratamiento_ct) : null,
        notas_tratamiento: reqTratamiento ? (formData.notas_tratamiento?.trim() || null) : null,
        fotos_tratamiento_urls: reqTratamiento ? normalizeUrlList(formData.fotos_tratamiento_urls) : [],
        qr_token: qrToken || undefined,
      };
      const res = await fetchAuth(`/piedras/${piedraId}/estado`, {
        method: isAdminEditing ? 'PUT' : 'POST',
        body: JSON.stringify(payload),
      });

      if (res.ok) {
        const updatedRecord = await res.json();
        if (isAdminEditing) {
          await fetchDetalle();
          await fetchHistory();
          setIsAdminEditing(false);
          addToast({
            type: 'success',
            title: 'Corrección guardada',
            message: `Valores de ${activeTab} actualizados correctamente.`,
          });
        } else {
          setEstadosHistorial([...estadosHistorial, updatedRecord]);
          setDetalle((prev) => (prev ? { ...prev, estado_actual: activeTab } : prev));
          updatePiedraState(piedraId, activeTab);
          setIsReadOnly(true);
          addToast({
            type: 'success',
            title: 'Estado guardado',
            message: `Estado ${activeTab} registrado correctamente.`,
          });
        }
      } else {
        const error = await res.json();
        addToast({
          type: 'error',
          title: 'Error al guardar estado',
          message: error.detail || 'Error al guardar el estado',
        });
      }
    } catch (e) {
      console.error(e);
      addToast({
        type: 'error',
        title: 'Error de conexión',
        message: 'Error de conexión al guardar el estado',
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleConfirmSplit = async (e) => {
    e.preventDefault();
    const addToast = useToastStore.getState().addToast;
    const postCorteNum = parseFloat(splitPostCorteCt);
    const recortesPayload = splitRecortes.map((r) => ({
      peso_ct: parseFloat(r.peso_ct),
      plan_corte: r.plan_corte?.trim() || undefined,
    }));

    if (Number.isNaN(postCorteNum) || postCorteNum <= 0) {
      addToast({ type: 'warning', title: 'Validación', message: 'El peso post-corte debe ser mayor a 0 ct' });
      return;
    }
    if (recortesPayload.some((r) => Number.isNaN(r.peso_ct) || r.peso_ct <= 0)) {
      addToast({ type: 'warning', title: 'Validación', message: 'Cada recorte debe tener un peso mayor a 0 ct' });
      return;
    }
    if (!splitNota.trim()) {
      addToast({ type: 'warning', title: 'Nota requerida', message: 'La nota justificativa es obligatoria' });
      return;
    }

    setIsSplitting(true);
    try {
      const res = await fetchAuth(`/piedras/${piedraId}/split`, {
        method: 'POST',
        body: JSON.stringify({
          peso_madre_post_corte_ct: postCorteNum,
          recortes: recortesPayload,
          notas: splitNota.trim(),
          foto_url: splitFotoUrl || null,
          qr_token: qrToken || undefined,
        }),
      });
      if (res.ok) {
        const result = await res.json();
        setRecortesGenerados(result.recortes_generados || []);
        setShowSplitModal(false);
        setSplitPostCorteCt('');
        setSplitRecortes([{ peso_ct: '', plan_corte: '' }]);
        setSplitNota('');
        setSplitFotoUrl('');
        await fetchDetalle();
        await fetchHistory();
        addToast({
          type: 'success',
          title: 'División registrada',
          message: `Se generaron ${(result.recortes_generados || []).length} recorte(s) vinculados a ${piedraId}.`,
        });
      } else {
        const err = await res.json();
        addToast({
          type: 'error',
          title: 'Error al dividir piedra',
          message: typeof err.detail === 'string' ? err.detail : JSON.stringify(err.detail),
        });
      }
    } catch (err) {
      console.error(err);
      addToast({ type: 'error', title: 'Error de conexión', message: 'Error de conexión al dividir la piedra' });
    } finally {
      setIsSplitting(false);
    }
  };

  const latestConPeso = [...estadosHistorial].reverse().find((h) => h.peso_ct != null && h.peso_ct > 0);
  const pesoPreCorte = detalle?.peso_ct ?? latestConPeso?.peso_ct ?? null;
  const estadoActualPiedra = detalle?.estado_actual || (estadosHistorial.length > 0 ? estadosHistorial[estadosHistorial.length - 1].estado_registrado : 'Ingreso');
  const effectiveReadOnly = isReadOnly && !isAdminEditing;
  const currentFotos = extractFotosUrls(formData);
  const hasTalladoOrEntregado =
    estadoActualPiedra === 'Tallado' ||
    estadoActualPiedra === 'Entregado' ||
    estadosHistorial.some((h) => h.estado_registrado === 'Tallado' || h.estado_registrado === 'Entregado');
  const isPastState = activeTab !== estadoActualPiedra && estadosHistorial.some((h) => h.estado_registrado === activeTab) && activeTab === 'Ingreso' && estadoActualPiedra !== 'Ingreso';
  const hasRecordForActiveTab = estadosHistorial.some((h) => h.estado_registrado === activeTab);
  const canAdminEditStone = Boolean(
    isAdmin &&
    !errorMsg &&
    estadoActualPiedra !== 'Entregado' &&
    detalle?.lote_estado !== 'Entregado' &&
    detalle?.lote_is_active !== 0
  );
  const canSplitStone = Boolean(
    canWorkshop &&
    !errorMsg &&
    estadoActualPiedra !== 'Entregado' &&
    detalle?.lote_estado !== 'Entregado' &&
    detalle?.lote_is_active !== 0 &&
    pesoPreCorte > 0
  );
  const sumRecortesCt = splitRecortes.reduce((acc, r) => acc + (parseFloat(r.peso_ct) || 0), 0);
  const postCorteNum = parseFloat(splitPostCorteCt) || 0;
  const splitTotalCt = Number((postCorteNum + sumRecortesCt).toFixed(4));
  const splitWeightExceeded = pesoPreCorte != null && splitTotalCt > Number(pesoPreCorte.toFixed(4));
  const splitFormInvalid =
    postCorteNum <= 0 ||
    splitRecortes.some((r) => !(parseFloat(r.peso_ct) > 0)) ||
    !splitNota.trim() ||
    splitWeightExceeded;

  const appBaseUrl = (import.meta.env.VITE_APP_URL && !import.meta.env.VITE_APP_URL.includes('localhost'))
    ? import.meta.env.VITE_APP_URL
    : window.location.origin;

  return (
    <div className="w-full max-w-4xl mx-auto bg-card rounded-2xl border border-border shadow-2xl p-6 flex flex-col gap-6">
      
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <h2 className="text-2xl font-bold text-primary flex items-center gap-3">
          <button onClick={() => navigate(-1)} className="text-sm px-3 py-1 bg-border rounded hover:bg-gray-700 transition cursor-pointer">Volver</button>
          {errorMsg ? 'Error de Búsqueda' : (
            <>Trazabilidad Piedra: <span className="text-blue-400">{piedraId}</span></>
          )}
        </h2>
        <div className="flex flex-wrap items-center gap-2">
          {detalle?.lote_id && (
            <button
              type="button"
              onClick={() => navigate(`/lotes/${detalle.lote_id}`)}
              className="text-sm px-3 py-1.5 bg-gray-700 hover:bg-gray-600 text-white font-semibold rounded-lg cursor-pointer"
            >
              Ver Lote ({detalle.lote_id})
            </button>
          )}
          {isAdmin && hasTalladoOrEntregado && (
            <button
              type="button"
              onClick={() => navigate(`/trazabilidad/${piedraId}/dossier`)}
              className="text-sm px-3 py-1.5 bg-amber-600 hover:bg-amber-700 text-white font-bold rounded-lg cursor-pointer"
            >
              Generar Dossier de Trazabilidad
            </button>
          )}
          {canSplitStone && (
            <button
              type="button"
              onClick={() => {
                setSplitPostCorteCt('');
                setSplitRecortes([{ peso_ct: '', plan_corte: '' }]);
                setSplitNota('');
                setSplitFotoUrl('');
                setShowSplitModal(true);
              }}
              className="text-sm px-3 py-1.5 bg-purple-600 hover:bg-purple-700 text-white font-bold rounded-lg cursor-pointer"
            >
              Dividir / Registrar Recorte
            </button>
          )}
        </div>
      </div>

      {detalle?.piedra_padre_id && (
        <div className="p-3 bg-purple-900/20 border border-purple-500/40 rounded-lg flex flex-wrap items-center justify-between gap-2 text-sm print:hidden">
          <span className="text-purple-200">
            Recorte originado de la piedra madre <strong className="font-mono text-white">{detalle.piedra_padre_id}</strong>
          </span>
          <button
            type="button"
            onClick={() => navigate(`/trazabilidad/${detalle.piedra_padre_id}`)}
            className="text-xs px-3 py-1 bg-purple-700 hover:bg-purple-600 text-white font-bold rounded cursor-pointer"
          >
            Ver Piedra Madre
          </button>
        </div>
      )}

      {recortesGenerados.length > 0 && (
        <div className="p-4 bg-emerald-950/30 border border-emerald-500/40 rounded-xl space-y-3" data-testid="recortes-qr-banner">
          <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
            <h3 className="text-sm font-bold text-emerald-300">
              Recortes Generados ({recortesGenerados.length}) — Etiquetas QR
            </h3>
            <button
              type="button"
              onClick={() => window.print()}
              className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold rounded-lg cursor-pointer"
            >
              Imprimir QRs de Recortes
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
            {recortesGenerados.map((rec) => {
              const targetUrl = `${appBaseUrl}/trazabilidad/${rec.id}${rec.qr_token ? `?token=${rec.qr_token}` : ''}`;
              return (
                <div key={rec.id} className="border border-gray-700 print:border-black rounded-lg p-3 flex flex-col items-center gap-2 bg-gray-900/40 print:bg-white">
                  <span className="font-mono text-xs font-bold text-blue-300 print:text-black">{rec.id}</span>
                  <div className="p-2 bg-white rounded">
                    <QRCodeSVG value={targetUrl} size={96} />
                  </div>
                  <button
                    type="button"
                    onClick={() => navigate(`/trazabilidad/${rec.id}${rec.qr_token ? `?token=${encodeURIComponent(rec.qr_token)}` : ''}`)}
                    className="text-xs text-emerald-400 hover:underline font-semibold print:hidden cursor-pointer"
                  >
                    Abrir {rec.id}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {errorMsg ? (
        <div className="p-6 bg-red-900/20 border border-red-500/50 rounded-lg text-center">
          <h3 className="text-xl font-bold text-red-400 mb-2">Piedra no encontrada</h3>
          <p className="text-gray-300">El ID <strong className="text-white">{piedraId}</strong> no pertenece a ninguna piedra registrada en el sistema. Asegúrate de estar escaneando el código QR de una piedra y no el de un lote.</p>
        </div>
      ) : (
        <>
          {/* Timeline Tabs */}
      <div className="flex w-full border-b border-border mb-4">
        {ESTADOS.map((estado, idx) => {
          const isActive = activeTab === estado;
          const isCompleted = estadosHistorial.some(h => h.estado_registrado === estado);
          const isAvailable = estadoActualPiedra !== 'Entregado' || isCompleted || estado === 'Entregado';

          return (
            <button
              key={estado}
              onClick={() => handleTabClick(estado)}
              disabled={!isAvailable}
              className={`flex-1 py-3 text-sm font-semibold transition-all border-b-2 
                ${isActive ? 'border-blue-500 text-blue-400' : 'border-transparent text-gray-500 hover:text-gray-300'}
                ${!isAvailable ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}
              `}
            >
              <div className="flex items-center justify-center gap-2">
                <span className={`w-6 h-6 flex items-center justify-center rounded-full text-xs
                  ${isCompleted ? 'bg-emerald-500/20 text-emerald-400' : 'bg-gray-800 text-gray-400'}
                `}>
                  {idx + 1}
                </span>
                {estado}
              </div>
            </button>
          );
        })}
      </div>

      {/* Admin Revert / Edit Banner */}
      {canAdminEditStone && isPastState && (
        <div className="p-3 bg-amber-950/30 border border-amber-500/40 rounded-lg flex flex-wrap items-center justify-between gap-2 text-sm print:hidden">
          <span className="text-amber-200">
            Estado anterior (<strong className="text-white">{activeTab}</strong>). Como Administrador puedes devolver la piedra a este estado para corregir sus valores.
          </span>
          <button
            type="button"
            onClick={handleRevertToState}
            disabled={isReverting}
            className="text-xs px-3 py-1.5 bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white font-bold rounded-lg cursor-pointer"
          >
            {isReverting ? 'Revirtiendo...' : `Volver a ${activeTab} y habilitar edición`}
          </button>
        </div>
      )}

      {/* Dynamic Form */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        
        {/* Dimensions Group */}
        <div className="col-span-1 md:col-span-2 grid grid-cols-2 sm:grid-cols-4 gap-4">
            <div>
              <label className="text-sm font-semibold text-gray-300">Peso (ct)</label>
              <input type="number" name="peso_ct" value={formData.peso_ct || ''} onChange={handleChange} disabled={effectiveReadOnly || (activeTab === 'Entregado' && !effectiveReadOnly)} className="w-full p-2.5 bg-input border border-border rounded-lg text-foreground disabled:opacity-50" />
            </div>
            <div>
              <label className="text-sm font-semibold text-gray-300">Largo (mm)</label>
              <input type="number" name="longitud_mm" value={formData.longitud_mm || ''} onChange={handleChange} disabled={effectiveReadOnly || (activeTab === 'Entregado' && !effectiveReadOnly)} className="w-full p-2.5 bg-input border border-border rounded-lg text-foreground disabled:opacity-50" />
            </div>
            <div>
              <label className="text-sm font-semibold text-gray-300">Ancho (mm)</label>
              <input type="number" name="ancho_mm" value={formData.ancho_mm || ''} onChange={handleChange} disabled={effectiveReadOnly || (activeTab === 'Entregado' && !effectiveReadOnly)} className="w-full p-2.5 bg-input border border-border rounded-lg text-foreground disabled:opacity-50" />
            </div>
            <div>
              <label className="text-sm font-semibold text-gray-300">Alto (mm)</label>
              <input type="number" name="profundo_mm" value={formData.profundo_mm || ''} onChange={handleChange} disabled={effectiveReadOnly || (activeTab === 'Entregado' && !effectiveReadOnly)} className="w-full p-2.5 bg-input border border-border rounded-lg text-foreground disabled:opacity-50" />
            </div>
        </div>

        {/* Plan Corte / Proceso (Forma de la Talla) */}
        <div className="col-span-1 md:col-span-2">
          <div className="flex justify-between items-center mb-1">
            <label className="text-sm font-semibold text-gray-300">Forma de la Talla / Proceso (Plan de Corte)</label>
            {isAdmin && !effectiveReadOnly && (activeTab === 'Ingreso' || activeTab === 'Desbaste') && (
              <button 
                onClick={() => setShowNewProcesoModal(true)}
                className="text-xs bg-emerald-600 hover:bg-emerald-700 text-white px-2 py-1 rounded transition"
              >
                + Nuevo Proceso
              </button>
            )}
          </div>
          <select 
             name="proceso_id" 
             aria-label="Forma de la Talla / Proceso (Plan de Corte)"
             value={formData.proceso_id || ''} 
             onChange={handleChange} 
             disabled={effectiveReadOnly || (activeTab !== 'Ingreso' && activeTab !== 'Desbaste')} 
             className="w-full p-2.5 bg-input border border-border rounded-lg text-foreground disabled:opacity-50 outline-none focus:border-blue-500"
          >
             <option value="" disabled>Seleccione un proceso...</option>
             {procesos.map(p => (
               <option key={p.id} value={p.id}>{p.nombre}</option>
             ))}
          </select>
          {formData.plan_corte && !formData.proceso_id && (
            <p className="text-xs text-gray-400 mt-1">Antiguo plan: {formData.plan_corte}</p>
          )}
        </div>

        {/* Ubicación / Custodia */}
        <div className="col-span-1 md:col-span-2">
          <label className="text-sm font-semibold text-gray-300 block mb-1">
            Ubicación / Área de Custodia
          </label>
          <select 
             name="ubicacion_id" 
             value={formData.ubicacion_id || ''} 
             onChange={handleChange} 
             disabled={effectiveReadOnly} 
             className="w-full p-2.5 bg-input border border-border rounded-lg text-foreground disabled:opacity-50 outline-none focus:border-blue-500"
          >
             <option value="">Seleccione el área o estado de custodia...</option>
             {ubicaciones.map(u => (
               <option key={u.id} value={u.id}>
                 {u.nombre} {u.descripcion ? `— ${u.descripcion}` : ''}
               </option>
             ))}
          </select>
          {effectiveReadOnly && formData.ubicacion && (
            <p className="text-xs text-blue-400 mt-1">Área registrada: {formData.ubicacion.nombre}</p>
          )}
        </div>

        {/* Tallador - Only active from Desbaste onwards */}
        {ESTADOS.indexOf(activeTab) >= 1 && (
          <div className="col-span-1 md:col-span-2">
            {effectiveReadOnly ? (
               <div>
                  <label className="text-sm font-semibold text-gray-300">Tallador Asignado (ID)</label>
                  <input type="text" value={formData.tallador_id || 'N/A'} disabled className="w-full p-2.5 bg-input border border-border rounded-lg text-foreground opacity-50" />
               </div>
            ) : (
               <DynamicActorSelect 
                 label="Tallador" 
                 role="Tallador" 
                 value={formData.tallador_id} 
                 onSelect={(val) => setFormData({...formData, tallador_id: val})} 
               />
            )}
          </div>
        )}

        {/* Foto */}
        <div className="col-span-1 md:col-span-2">
          <label className="text-sm font-semibold text-gray-300 mb-2 block">Fotografías del Estado</label>
          <div className="flex flex-wrap items-center gap-4">
            {currentFotos.map((url, idx) => (
              <div key={url} className="relative">
                <img
                  src={resolveImgUrl(url)}
                  alt={`Piedra ${activeTab} ${idx + 1}`}
                  className="w-28 h-28 object-cover rounded-lg border border-border bg-black"
                />
                {!effectiveReadOnly && (
                  <button
                    type="button"
                    onClick={() => handleDiscardPhoto(url)}
                    aria-label={`Descartar fotografía ${idx + 1}`}
                    title="Descartar fotografía"
                    className="absolute -top-2 -right-2 w-6 h-6 rounded-full bg-red-600 hover:bg-red-500 text-white text-xs font-bold flex items-center justify-center shadow cursor-pointer"
                  >
                    ×
                  </button>
                )}
              </div>
            ))}

            {!effectiveReadOnly && (
              <PhotoCaptureInput
                multiple
                value=""
                onChange={handleAddPhoto}
                showPreview={false}
                allowRemove={false}
                uploadLabel="Subir Fotos"
              />
            )}
          </div>
        </div>

        {/* Notas */}
        <div className="col-span-1 md:col-span-2">
          <label className="text-sm font-semibold text-gray-300">Notas Adicionales</label>
          <textarea name="notas" value={formData.notas || ''} onChange={handleChange} disabled={effectiveReadOnly} className="w-full p-2.5 bg-input border border-border rounded-lg text-foreground h-24 resize-none disabled:opacity-50" />
        </div>

        {/* Tratamiento (Desbaste, Tallado, Entregado) */}
        {ESTADOS.indexOf(activeTab) >= 1 && (
          <div className="col-span-1 md:col-span-2 border border-emerald-700/40 bg-emerald-950/20 rounded-xl p-4 space-y-4">
            <label htmlFor="requiere-tratamiento-checkbox" className="flex items-center gap-2.5 text-sm font-semibold text-emerald-300 cursor-pointer select-none">
              <input
                id="requiere-tratamiento-checkbox"
                type="checkbox"
                checked={Boolean(formData.requiere_tratamiento)}
                onChange={(e) => setFormData((prev) => ({ ...prev, requiere_tratamiento: e.target.checked }))}
                disabled={effectiveReadOnly}
                className="w-4 h-4 accent-emerald-500"
              />
              <span>¿Requiere tratamiento?</span>
            </label>

            {Boolean(formData.requiere_tratamiento) && (
              <div className="space-y-4 pt-2 border-t border-emerald-800/40">
                <div>
                  <span className="text-xs font-semibold text-gray-300 block mb-2">Tipos de tratamiento (selección múltiple)</span>
                  <div className="flex flex-wrap gap-3">
                    {Array.from(new Set([...TRATAMIENTO_TIPOS, ...tratamientosCatalogo.map((t) => t.nombre)])).map((tipo) => {
                      const checked = normalizeUrlList(formData.tipos_tratamiento).includes(tipo);
                      return (
                        <label
                          key={tipo}
                          className="flex items-center gap-2 text-xs text-gray-200 bg-gray-900/60 border border-gray-700 rounded-lg px-3 py-1.5 cursor-pointer"
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => handleToggleTratamientoTipo(tipo)}
                            disabled={effectiveReadOnly}
                            className="accent-emerald-500"
                          />
                          <span>{tipo}</span>
                        </label>
                      );
                    })}
                  </div>
                  {!effectiveReadOnly && (
                    <div className="flex gap-2 mt-2">
                      <input
                        type="text"
                        value={newTratamientoNombre}
                        onChange={(e) => setNewTratamientoNombre(e.target.value)}
                        placeholder="Nuevo tipo de tratamiento..."
                        className="flex-1 bg-input border border-border rounded-lg px-2.5 py-1.5 text-xs text-foreground"
                      />
                      <button
                        type="button"
                        onClick={async () => {
                          const nombre = newTratamientoNombre.trim();
                          if (!nombre) return;
                          try {
                            const res = await fetchAuth('/tratamientos/', {
                              method: 'POST',
                              headers: { 'Content-Type': 'application/json' },
                              body: JSON.stringify({ nombre }),
                            });
                            if (res.ok) {
                              const created = await res.json();
                              setTratamientosCatalogo((prev) =>
                                prev.some((t) => t.nombre === created.nombre) ? prev : [...prev, created]
                              );
                              handleToggleTratamientoTipo(created.nombre);
                              setNewTratamientoNombre('');
                            }
                          } catch (err) {
                            console.error(err);
                          }
                        }}
                        className="px-3 py-1.5 bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-semibold rounded-lg cursor-pointer"
                      >
                        + Crear / Usar
                      </button>
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="peso-post-tratamiento" className="text-xs font-semibold text-gray-300 block mb-1">
                      Peso posterior al tratamiento (ct)
                    </label>
                    <input
                      id="peso-post-tratamiento"
                      type="number"
                      step="0.01"
                      name="peso_post_tratamiento_ct"
                      value={formData.peso_post_tratamiento_ct ?? ''}
                      onChange={handleChange}
                      disabled={effectiveReadOnly}
                      placeholder="Opcional"
                      className="w-full p-2 bg-input border border-border rounded-lg text-foreground text-sm disabled:opacity-50"
                    />
                  </div>
                  <div>
                    <label htmlFor="notas-tratamiento" className="text-xs font-semibold text-gray-300 block mb-1">
                      Notas de tratamiento
                    </label>
                    <textarea
                      id="notas-tratamiento"
                      name="notas_tratamiento"
                      value={formData.notas_tratamiento || ''}
                      onChange={handleChange}
                      disabled={effectiveReadOnly}
                      placeholder="Detalles opcionales del tratamiento..."
                      className="w-full p-2 bg-input border border-border rounded-lg text-foreground text-sm h-16 resize-none disabled:opacity-50"
                    />
                  </div>
                </div>

                <div>
                  <span className="text-xs font-semibold text-gray-300 block mb-2">Fotos de tratamiento (opcional)</span>
                  <div className="flex flex-wrap items-center gap-3">
                    {normalizeUrlList(formData.fotos_tratamiento_urls).map((url, idx) => (
                      <div key={url} className="relative">
                        <img
                          src={resolveImgUrl(url)}
                          alt={`Tratamiento ${activeTab} ${idx + 1}`}
                          className="w-24 h-24 object-cover rounded-lg border border-emerald-600/50 bg-black"
                        />
                        {!effectiveReadOnly && (
                          <button
                            type="button"
                            onClick={() => handleDiscardTratamientoPhoto(url)}
                            aria-label={`Descartar foto tratamiento ${idx + 1}`}
                            className="absolute -top-2 -right-2 w-5 h-5 rounded-full bg-red-600 hover:bg-red-500 text-white text-xs font-bold flex items-center justify-center shadow cursor-pointer"
                          >
                            ×
                          </button>
                        )}
                      </div>
                    ))}
                    {!effectiveReadOnly && (
                      <PhotoCaptureInput
                        multiple
                        value=""
                        onChange={handleAddTratamientoPhoto}
                        showPreview={false}
                        allowRemove={false}
                        compact
                        uploadLabel="Subir Fotos de Tratamiento"
                      />
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

      </div>

      {/* Footer / Actions */}
      {canAdminEditStone && !isPastState && hasRecordForActiveTab && !isAdminEditing && (
        <div className="flex justify-end mt-4 print:hidden">
          <button
            type="button"
            onClick={() => setIsAdminEditing(true)}
            className="px-5 py-2 bg-amber-600 hover:bg-amber-700 text-white font-bold rounded-lg transition-colors cursor-pointer"
          >
            Habilitar edición (Admin)
          </button>
        </div>
      )}

      {!effectiveReadOnly && (
        <div className="flex justify-end gap-3 mt-4 print:hidden">
          {isAdminEditing && (
            <button
              type="button"
              onClick={() => {
                setIsAdminEditing(false);
                loadFormDataForState(activeTab);
              }}
              className="px-4 py-2.5 bg-gray-700 hover:bg-gray-600 text-white font-semibold rounded-lg transition-colors cursor-pointer"
            >
              Cancelar edición
            </button>
          )}
          <button 
            onClick={handleSave}
            disabled={isSaving}
            className="px-6 py-2.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-bold rounded-lg transition-colors shadow-lg shadow-blue-500/20 cursor-pointer"
          >
            {isSaving ? 'Guardando...' : isAdminEditing ? `Guardar Corrección: ${activeTab}` : `Guardar Estado: ${activeTab}`}
          </button>
        </div>
      )}

      {/* Recortes derivados de esta piedra */}
      {detalle?.recortes?.length > 0 && (
        <div className="border border-purple-500/40 rounded-xl p-4 bg-purple-950/20 space-y-3 print:hidden">
          <h3 className="text-sm font-bold text-purple-300">Recortes Derivados ({detalle.recortes.length})</h3>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-gray-800/70 text-gray-300 border-b border-gray-700">
                  <th className="p-2">Código</th>
                  <th className="p-2">Estado</th>
                  <th className="p-2">Peso (ct)</th>
                  <th className="p-2">Forma / Plan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-700">
                {detalle.recortes.map((rec) => {
                  const genMatch = recortesGenerados.find((g) => g.id === rec.id);
                  const navTarget = `/trazabilidad/${rec.id}${genMatch?.qr_token ? `?token=${encodeURIComponent(genMatch.qr_token)}` : ''}`;
                  return (
                    <tr key={rec.id} className="hover:bg-gray-800/40">
                      <td className="p-2 font-mono">
                        <button
                          type="button"
                          onClick={() => navigate(navTarget)}
                          className="text-blue-400 hover:underline font-bold cursor-pointer"
                        >
                          {rec.id}
                        </button>
                      </td>
                      <td className="p-2">{rec.estado_actual}</td>
                      <td className="p-2 font-mono">{rec.peso_ct ?? '-'}</td>
                      <td className="p-2">{rec.plan_corte || '-'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Historial cronológico de eventos (incluye splits en la misma fase) */}
      {estadosHistorial.length > 0 && (
        <div className="border border-gray-700 rounded-xl p-4 bg-gray-900/30 space-y-2 print:hidden">
          <h3 className="text-sm font-bold text-gray-300">Historial Interno de Eventos</h3>
          <div className="space-y-2">
            {estadosHistorial.map((h, i) => {
              const itemFotos = extractFotosUrls(h);
              return (
                <div key={h.id || i} className="p-2.5 bg-gray-800/40 border border-gray-700 rounded text-xs flex flex-wrap justify-between gap-2">
                  <div>
                    <span className="font-bold text-blue-300">{h.estado_registrado}</span>
                    {h.peso_ct != null && <span className="ml-2 font-mono text-white">{h.peso_ct} ct</span>}
                    {h.requiere_tratamiento && (
                      <span className="ml-2 px-1.5 py-0.5 rounded bg-emerald-900/60 border border-emerald-500/40 text-emerald-300 text-[10px] font-semibold">
                        Tratamiento{Array.isArray(h.tipos_tratamiento) && h.tipos_tratamiento.length > 0 ? `: ${h.tipos_tratamiento.join(', ')}` : ''}
                        {h.peso_post_tratamiento_ct != null ? ` · Post: ${h.peso_post_tratamiento_ct} ct` : ''}
                      </span>
                    )}
                    {h.notas && <p className="text-gray-300 mt-1">{h.notas}</p>}
                    {h.requiere_tratamiento && h.notas_tratamiento && (
                      <p className="text-emerald-200/90 mt-1">Tratamiento: {h.notas_tratamiento}</p>
                    )}
                    {Array.isArray(h.fotos_tratamiento_urls) && h.fotos_tratamiento_urls.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 mt-2">
                        {h.fotos_tratamiento_urls.map((imgUrl, imgIdx) => (
                          <img
                            key={`trat-${imgUrl}-${imgIdx}`}
                            src={resolveImgUrl(imgUrl)}
                            alt={`Historial Tratamiento ${h.estado_registrado} ${imgIdx + 1}`}
                            className="w-10 h-10 object-cover rounded border border-emerald-500/50 bg-black"
                          />
                        ))}
                      </div>
                    )}
                    {itemFotos.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 mt-2">
                        {itemFotos.map((imgUrl, imgIdx) => (
                          <img
                            key={`${imgUrl}-${imgIdx}`}
                            src={resolveImgUrl(imgUrl)}
                            alt={`Historial ${h.estado_registrado} ${imgIdx + 1}`}
                            className="w-10 h-10 object-cover rounded border border-gray-600 bg-black"
                          />
                        ))}
                      </div>
                    )}
                  </div>
                  <span className="text-gray-400">
                    {h.fecha_actualizacion ? new Date(h.fecha_actualizacion).toLocaleString('es-CO') : ''}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}
        </>
      )}

      {/* Modal Dividir Piedra / Registrar Recorte (Fina) */}
      {showSplitModal && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 bg-black/80 flex items-center justify-center z-50 p-4 overflow-y-auto"
        >
          <form onSubmit={handleConfirmSplit} className="bg-card border border-purple-500/50 p-6 rounded-2xl shadow-2xl max-w-xl w-full space-y-4">
            <div className="flex justify-between items-center">
              <h3 className="text-xl font-bold text-purple-300">Dividir Piedra ({piedraId})</h3>
              <span className="text-xs font-mono bg-gray-800 px-2.5 py-1 rounded text-gray-200">
                Peso pre-corte: {pesoPreCorte} ct
              </span>
            </div>

            <div>
              <label htmlFor="split-madre-post-corte" className="text-xs font-semibold text-gray-300 block mb-1">
                Peso Post-Corte de la Piedra Madre (ct) *
              </label>
              <input
                id="split-madre-post-corte"
                type="number"
                step="0.01"
                min="0.01"
                required
                value={splitPostCorteCt}
                onChange={(e) => setSplitPostCorteCt(e.target.value)}
                className="w-full p-2 bg-input border border-border rounded text-foreground text-sm"
              />
            </div>

            <div className="space-y-2">
              <div className="flex justify-between items-center">
                <span className="text-xs font-semibold text-gray-300">Recortes Generados (Sin guion antes de R)</span>
                <button
                  type="button"
                  onClick={() => setSplitRecortes((prev) => [...prev, { peso_ct: '', plan_corte: '' }])}
                  className="text-xs px-2.5 py-1 bg-purple-700 hover:bg-purple-600 text-white font-bold rounded cursor-pointer"
                >
                  + Agregar Recorte
                </button>
              </div>
              {splitRecortes.map((rec, idx) => {
                const nextNum = (detalle?.recortes?.length || 0) + idx + 1;
                return (
                  <div key={idx} className="grid grid-cols-12 gap-2 items-end p-2 bg-gray-800/40 rounded border border-gray-700">
                    <div className="col-span-5">
                      <label htmlFor={`recorte-peso-${idx}`} className="text-[11px] text-gray-300 block mb-1">
                        Peso Recorte {idx + 1} ({piedraId}R{nextNum}) *
                      </label>
                      <input
                        id={`recorte-peso-${idx}`}
                        type="number"
                        step="0.01"
                        min="0.01"
                        required
                        value={rec.peso_ct}
                        onChange={(e) =>
                          setSplitRecortes((prev) =>
                            prev.map((item, i) => (i === idx ? { ...item, peso_ct: e.target.value } : item))
                          )
                        }
                        className="w-full p-2 bg-input border border-border rounded text-foreground text-xs"
                      />
                    </div>
                    <div className="col-span-5">
                      <label htmlFor={`recorte-plan-${idx}`} className="text-[11px] text-gray-300 block mb-1">
                        Forma / Plan (Opcional)
                      </label>
                      <input
                        id={`recorte-plan-${idx}`}
                        type="text"
                        value={rec.plan_corte}
                        onChange={(e) =>
                          setSplitRecortes((prev) =>
                            prev.map((item, i) => (i === idx ? { ...item, plan_corte: e.target.value } : item))
                          )
                        }
                        className="w-full p-2 bg-input border border-border rounded text-foreground text-xs"
                      />
                    </div>
                    <div className="col-span-2 flex justify-end">
                      {splitRecortes.length > 1 && (
                        <button
                          type="button"
                          onClick={() => setSplitRecortes((prev) => prev.filter((_, i) => i !== idx))}
                          className="text-xs px-2 py-1.5 bg-red-700 hover:bg-red-600 text-white rounded cursor-pointer"
                        >
                          Quitar
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            <div className={`p-2.5 rounded border text-xs font-mono ${splitWeightExceeded ? 'bg-red-950/40 border-red-500 text-red-300' : 'bg-emerald-950/30 border-emerald-500/40 text-emerald-300'}`}>
              Post-Corte ({postCorteNum} ct) + Recortes ({Number(sumRecortesCt.toFixed(4))} ct) = {splitTotalCt} ct / Máx {pesoPreCorte} ct
              {splitWeightExceeded && ' — Supera el peso previo de la piedra'}
            </div>

            <div>
              <label htmlFor="split-nota-interna" className="text-xs font-semibold text-gray-300 block mb-1">
                Nota Interna Obligatoria (Control interno, no visible en Acta del cliente) *
              </label>
              <textarea
                id="split-nota-interna"
                rows="2"
                required
                value={splitNota}
                onChange={(e) => setSplitNota(e.target.value)}
                placeholder="Explica el motivo de la partición o fractura..."
                className="w-full p-2 bg-input border border-border rounded text-foreground text-sm resize-none"
              />
            </div>

            <div>
              <label className="text-xs font-semibold text-gray-300 block mb-1">Evidencia Fotográfica (Opcional · WebP)</label>
              <PhotoCaptureInput
                value={splitFotoUrl}
                onChange={setSplitFotoUrl}
                previewAlt="Evidencia división"
                uploadLabel="Subir Foto"
                changeLabel="Cambiar Foto"
                compact
              />
            </div>

            <div className="flex gap-3 pt-2">
              <button
                type="button"
                onClick={() => setShowSplitModal(false)}
                className="flex-1 py-2.5 bg-gray-700 hover:bg-gray-600 text-white font-bold rounded-lg cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={isSplitting || splitFormInvalid}
                className="flex-1 py-2.5 bg-purple-600 hover:bg-purple-700 disabled:opacity-50 text-white font-bold rounded-lg cursor-pointer"
              >
                {isSplitting ? 'Guardando...' : 'Confirmar División'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal Nuevo Proceso */}
      {showNewProcesoModal && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 bg-black/80 flex items-center justify-center z-50"
        >
          <div className="bg-card border border-border p-6 rounded-2xl shadow-2xl max-w-sm w-full">
            <h3 className="text-xl font-bold text-white mb-4">Crear Nuevo Proceso</h3>
            
            <div className="space-y-4 mb-6">
              <div>
                <label className="text-sm font-semibold text-gray-300 block mb-1">Nombre</label>
                <input 
                  type="text" 
                  value={newProceso.nombre}
                  onChange={(e) => setNewProceso({...newProceso, nombre: e.target.value})}
                  className="w-full bg-input border border-border rounded-lg p-2 text-foreground focus:border-emerald-500 outline-none"
                  placeholder="Ej: Brillo, Pulido Extra"
                />
              </div>
              <div>
                <label className="text-sm font-semibold text-gray-300 block mb-1">Descripción</label>
                <textarea 
                  value={newProceso.descripcion}
                  onChange={(e) => setNewProceso({...newProceso, descripcion: e.target.value})}
                  className="w-full bg-input border border-border rounded-lg p-2 text-foreground focus:border-emerald-500 outline-none h-20 resize-none"
                  placeholder="Opcional"
                />
              </div>
            </div>

            <div className="flex gap-4">
              <button 
                onClick={() => setShowNewProcesoModal(false)}
                className="flex-1 py-2 bg-gray-700 hover:bg-gray-600 text-white rounded-lg transition"
              >
                Cancelar
              </button>
              <button 
                onClick={handleCrearProceso}
                disabled={!newProceso.nombre}
                className="flex-1 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-bold rounded-lg transition"
              >
                Crear
              </button>
            </div>
          </div>
        </div>
      )}


    </div>
  );
}

import React, { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { QRCodeSVG } from 'qrcode.react';
import { fetchAuth } from '../utils/api';
import { useAuthStore } from '../store/useAuthStore';
import DynamicActorSelect from './DynamicActorSelect';
import PhotoCaptureInput from './PhotoCaptureInput';
import FormatoLoteFinaPrint from './FormatoLoteFinaPrint';
import { useToastStore } from '../store/useToastStore';

const ESTADO_BADGE = {
  Recibido: 'bg-yellow-900/50 text-yellow-300 border-yellow-500/40',
  EnProceso: 'bg-blue-900/50 text-blue-300 border-blue-500/40',
  Entregado: 'bg-emerald-900/50 text-emerald-300 border-emerald-500/40',
};

export default function LoteViewer() {
  const { id: loteId } = useParams();
  const navigate = useNavigate();
  const isAdmin = useAuthStore((state) => state.isAdmin);
  const user = useAuthStore((state) => state.user);
  const canManageDesk = isAdmin || ['Administrador', 'Operador'].includes(user?.rol);
  const canWorkshop = isAdmin || ['Administrador', 'Operador', 'Tallador'].includes(user?.rol);

  const [lote, setLote] = useState(null);
  const [errorMsg, setErrorMsg] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [showAnularModal, setShowAnularModal] = useState(false);
  const [motivoAnulacion, setMotivoAnulacion] = useState('');
  const [isAnulando, setIsAnulando] = useState(false);

  // Modal Comercial: Registrar recorte en lote (EnProceso / Recibido)
  const [showRecorteModal, setShowRecorteModal] = useState(false);
  const [recorteCantidad, setRecorteCantidad] = useState('');
  const [recortePesoCt, setRecortePesoCt] = useState('');
  const [recorteNota, setRecorteNota] = useState('');
  const [recorteFotoUrl, setRecorteFotoUrl] = useState('');
  const [isUploadingRecorteFoto, setIsUploadingRecorteFoto] = useState(false);
  const [isSavingRecorte, setIsSavingRecorte] = useState(false);

  // Reimpresión QRs individuales (Admin y Operador)
  const [piedrasQrList, setPiedrasQrList] = useState(null);
  const [showFormatoFina, setShowFormatoFina] = useState(false);
  const [formatoFinaQrs, setFormatoFinaQrs] = useState([]);

  useEffect(() => {
    if (!showAnularModal && !showRecorteModal) return;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        setShowAnularModal(false);
        setShowRecorteModal(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [showAnularModal, showRecorteModal]);

  // Estado & Foto del Lote
  const [isUpdatingEstado, setIsUpdatingEstado] = useState(false);
  const [isUploadingLoteFoto, setIsUploadingLoteFoto] = useState(false);

  // Notas del Lote
  const [nuevaNota, setNuevaNota] = useState('');
  const [isSavingNota, setIsSavingNota] = useState(false);
  const [editingNotaId, setEditingNotaId] = useState(null);
  const [editingNotaText, setEditingNotaText] = useState('');

  // Entregas del Lote
  const [piedrasEntregadas, setPiedrasEntregadas] = useState('');
  const [quilatesEntregados, setQuilatesEntregados] = useState('');
  const [entregaPortadorId, setEntregaPortadorId] = useState('');
  const [identidadVerificada, setIdentidadVerificada] = useState(false);
  const [entregaFotoUrl, setEntregaFotoUrl] = useState('');
  const [isUploadingEntregaFoto, setIsUploadingEntregaFoto] = useState(false);
  const [entregaNota, setEntregaNota] = useState('');
  const [cerrarLote, setCerrarLote] = useState(false);
  const [motivoDiscrepancia, setMotivoDiscrepancia] = useState('');
  const [selectedPiedraIds, setSelectedPiedraIds] = useState([]);
  const [isSavingEntrega, setIsSavingEntrega] = useState(false);

  // Aprovechamiento de recortes dentro de Entrega (Comercial)
  const [entregaAprovechamiento, setEntregaAprovechamiento] = useState(false);
  const [entregaAprovCantidad, setEntregaAprovCantidad] = useState('');
  const [entregaAprovPesoCt, setEntregaAprovPesoCt] = useState('');
  const [entregaAprovNota, setEntregaAprovNota] = useState('');
  const [entregaAprovFotoUrl, setEntregaAprovFotoUrl] = useState('');
  const [isUploadingAprovFoto, setIsUploadingAprovFoto] = useState(false);

  // Acta "Recibido a Satisfacción"
  const [actaEntrega, setActaEntrega] = useState(null);

  useEffect(() => {
    fetchLote();
  }, [loteId]);

  const fetchLote = async () => {
    setIsLoading(true);
    try {
      setErrorMsg(null);
      const res = await fetchAuth(`/lotes/${loteId}`);
      if (res.ok) {
        const data = await res.json();
        setLote(data);
        if (data.portador_id) {
          setEntregaPortadorId((prev) => prev || String(data.portador_id));
        }
      } else {
        const err = await res.json();
        setErrorMsg(err.detail || 'Error al cargar la información del lote');
      }
    } catch (e) {
      console.error(e);
      setErrorMsg('Error de conexión con el servidor');
    } finally {
      setIsLoading(false);
    }
  };

  const uploadWebpImage = async (file) => {
    const formPayload = new FormData();
    formPayload.append('file', file);
    const res = await fetchAuth('/upload/image', {
      method: 'POST',
      body: formPayload,
    });
    if (!res.ok) {
      throw new Error('Error al subir la fotografía');
    }
    const data = await res.json();
    return data.url;
  };

  const handlePasarEnProceso = async () => {
    setIsUpdatingEstado(true);
    try {
      const res = await fetchAuth(`/lotes/${loteId}/estado`, {
        method: 'PATCH',
        body: JSON.stringify({ estado_granel: 'EnProceso' }),
      });
      if (res.ok) {
        await fetchLote();
      } else {
        const err = await res.json();
        useToastStore.getState().addToast({
          type: 'error',
          title: 'Error de estado',
          message: err.detail || 'Error al actualizar el estado del lote',
        });
      }
    } catch (e) {
      console.error(e);
      useToastStore.getState().addToast({
        type: 'error',
        title: 'Error de conexión',
        message: 'Error de conexión al actualizar estado',
      });
    } finally {
      setIsUpdatingEstado(false);
    }
  };

  const handleLoteFotoSaved = async (url) => {
    if (!url) return;
    const res = await fetchAuth(`/lotes/${loteId}/estado`, {
      method: 'PATCH',
      body: JSON.stringify({ foto_url: url }),
    });
    if (res.ok) {
      await fetchLote();
    } else {
      const err = await res.json().catch(() => ({}));
      useToastStore.getState().addToast({
        type: 'error',
        title: 'Error de carga',
        message: err.detail || 'Error al guardar la fotografía del lote',
      });
    }
  };

  const handleAgregarNota = async (e) => {
    e.preventDefault();
    if (!nuevaNota.trim()) return;
    setIsSavingNota(true);
    try {
      const res = await fetchAuth(`/lotes/${loteId}/notas`, {
        method: 'POST',
        body: JSON.stringify({ contenido: nuevaNota.trim() }),
      });
      if (res.ok) {
        setNuevaNota('');
        await fetchLote();
      } else {
        const err = await res.json();
        useToastStore.getState().addToast({
          type: 'error',
          title: 'Error al agregar nota',
          message: err.detail || 'Error al agregar nota',
        });
      }
    } catch (err) {
      console.error(err);
      useToastStore.getState().addToast({
        type: 'error',
        title: 'Error de conexión',
        message: 'Error de conexión al agregar nota',
      });
    } finally {
      setIsSavingNota(false);
    }
  };

  const handleGuardarEdicionNota = async (notaId) => {
    if (!editingNotaText.trim()) return;
    setIsSavingNota(true);
    try {
      const res = await fetchAuth(`/lotes/${loteId}/notas/${notaId}`, {
        method: 'PUT',
        body: JSON.stringify({ contenido: editingNotaText.trim() }),
      });
      if (res.ok) {
        setEditingNotaId(null);
        setEditingNotaText('');
        await fetchLote();
      } else {
        const err = await res.json();
        useToastStore.getState().addToast({
          type: 'error',
          title: 'Error al editar nota',
          message: err.detail || 'Error al editar nota',
        });
      }
    } catch (err) {
      console.error(err);
      useToastStore.getState().addToast({
        type: 'error',
        title: 'Error de conexión',
        message: 'Error de conexión al editar nota',
      });
    } finally {
      setIsSavingNota(false);
    }
  };

  const handleEntregaFotoUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsUploadingEntregaFoto(true);
    try {
      const url = await uploadWebpImage(file);
      setEntregaFotoUrl(url);
    } catch (err) {
      console.error(err);
      useToastStore.getState().addToast({
        type: 'error',
        title: 'Error de conexión',
        message: err.message || 'Error de conexión al subir la fotografía',
      });
    } finally {
      setIsUploadingEntregaFoto(false);
    }
  };

  const togglePiedraSelection = (piedraId) => {
    setSelectedPiedraIds((prev) =>
      prev.includes(piedraId) ? prev.filter((id) => id !== piedraId) : [...prev, piedraId]
    );
  };

  const handleRecorteFotoUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsUploadingRecorteFoto(true);
    try {
      const url = await uploadWebpImage(file);
      setRecorteFotoUrl(url);
    } catch (err) {
      console.error(err);
      useToastStore.getState().addToast({ type: 'error', title: 'Error de conexión', message: err.message || 'Error al subir la fotografía' });
    } finally {
      setIsUploadingRecorteFoto(false);
    }
  };

  const handleAprovFotoUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsUploadingAprovFoto(true);
    try {
      const url = await uploadWebpImage(file);
      setEntregaAprovFotoUrl(url);
    } catch (err) {
      console.error(err);
      useToastStore.getState().addToast({ type: 'error', title: 'Error de conexión', message: err.message || 'Error al subir la fotografía' });
    } finally {
      setIsUploadingAprovFoto(false);
    }
  };

  const handleRegistrarRecorteLote = async (e) => {
    e.preventDefault();
    const addToast = useToastStore.getState().addToast;
    if (!recorteNota.trim()) {
      addToast({ type: 'warning', title: 'Nota requerida', message: 'La nota justificativa es obligatoria' });
      return;
    }
    setIsSavingRecorte(true);
    try {
      const payload = {
        nota: recorteNota.trim(),
        foto_url: recorteFotoUrl || null,
      };
      if (recorteCantidad !== '') payload.cantidad_recortes = parseInt(recorteCantidad, 10);
      if (recortePesoCt !== '') payload.peso_recortes_ct = parseFloat(recortePesoCt);

      const res = await fetchAuth(`/lotes/${loteId}/recortes`, {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      if (res.ok) {
        setShowRecorteModal(false);
        setRecorteCantidad('');
        setRecortePesoCt('');
        setRecorteNota('');
        setRecorteFotoUrl('');
        await fetchLote();
        addToast({ type: 'success', title: 'Recorte registrado', message: 'El aprovechamiento de recortes quedó registrado en el historial interno.' });
      } else {
        const err = await res.json();
        addToast({ type: 'error', title: 'Error al registrar recorte', message: typeof err.detail === 'string' ? err.detail : JSON.stringify(err.detail) });
      }
    } catch (err) {
      console.error(err);
      addToast({ type: 'error', title: 'Error de conexión', message: 'Error de conexión al registrar recorte' });
    } finally {
      setIsSavingRecorte(false);
    }
  };

  const handleLoadPiedrasQR = async () => {
    try {
      const res = await fetchAuth(`/lotes/${loteId}/piedras-qr`);
      if (res.ok) {
        setShowFormatoFina(false);
        setActaEntrega(null);
        setPiedrasQrList(await res.json());
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleOpenFormatoFina = async () => {
    setActaEntrega(null);
    setPiedrasQrList(null);
    setShowFormatoFina(true);
    try {
      const res = await fetchAuth(`/lotes/${loteId}/piedras-qr`);
      if (res.ok) {
        setFormatoFinaQrs(await res.json());
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleSaveProgramacionDesbaste = async (payload) => {
    const addToast = useToastStore.getState().addToast;
    try {
      const res = await fetchAuth(`/lotes/${loteId}/programacion-desbaste`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });
      if (res.ok) {
        const updated = await res.json();
        setLote(updated);
        addToast({
          type: 'success',
          title: 'Programación guardada',
          message: 'Fechas y aprobación registradas correctamente.',
        });
      } else {
        const err = await res.json();
        addToast({
          type: 'error',
          title: 'Error al guardar fechas',
          message: typeof err.detail === 'string' ? err.detail : 'No se pudo guardar la programación',
        });
      }
    } catch (err) {
      console.error(err);
      addToast({
        type: 'error',
        title: 'Error de conexión',
        message: 'Error de conexión al guardar programación',
      });
    }
  };

  const handleRegistrarEntrega = async (e) => {
    e.preventDefault();
    const piedrasNum = parseInt(piedrasEntregadas, 10);
    const quilatesNum = parseFloat(quilatesEntregados);

    const addToast = useToastStore.getState().addToast;
    if (Number.isNaN(piedrasNum) || piedrasNum < 0) {
      addToast({ type: 'warning', title: 'Validación', message: 'Ingresa una cantidad válida de piedras entregadas' });
      return;
    }
    if (Number.isNaN(quilatesNum) || quilatesNum <= 0) {
      addToast({ type: 'warning', title: 'Validación', message: 'Ingresa un peso válido en quilates entregados (> 0)' });
      return;
    }
    if (!entregaPortadorId) {
      addToast({ type: 'warning', title: 'Validación', message: 'Debes seleccionar el portador que retira' });
      return;
    }
    if (!identidadVerificada) {
      addToast({ type: 'warning', title: 'Validación', message: 'Debes confirmar la verificación de Cédula (CC) física del portador' });
      return;
    }

    const isFinaLote = lote?.calidad === 'Fina';
    const esEstimado = lote?.modo_conteo === 'Estimado';
    const totalEsperado = isFinaLote
      ? ((lote?.piedras && lote.piedras.length > 0) ? lote.piedras.length : (lote?.cantidad_piedras || 0))
      : (lote?.cantidad_piedras || 0);
    const totalAcumuladoPiedras = (lote.piedras_entregadas || 0) + piedrasNum;
    const requiereDiscrepancia = !esEstimado && cerrarLote && totalAcumuladoPiedras < totalEsperado;
    if (requiereDiscrepancia && !motivoDiscrepancia.trim()) {
      addToast({
        type: 'warning',
        title: 'Motivo requerido',
        message: 'Debes ingresar el motivo de discrepancia al cerrar el lote con menos piedras de las recibidas',
      });
      return;
    }

    const quiereRegistrarAprov = !isFinaLote && (entregaAprovechamiento || Boolean(entregaAprovFotoUrl) || Boolean(entregaAprovNota.trim()));
    if (quiereRegistrarAprov && !entregaAprovNota.trim()) {
      addToast({
        type: 'warning',
        title: 'Nota interna requerida',
        message: 'Debes ingresar la nota interna de aprovechamiento al habilitar entregas extra por recortes',
      });
      return;
    }

    setIsSavingEntrega(true);
    try {
      const payload = {
        piedras_entregadas: piedrasNum,
        quilates_entregados: quilatesNum,
        portador_id: parseInt(entregaPortadorId, 10),
        identidad_verificada: identidadVerificada,
        foto_url: entregaFotoUrl || null,
        notas: entregaNota.trim() || null,
        cerrar_lote: cerrarLote,
        motivo_discrepancia: requiereDiscrepancia ? motivoDiscrepancia.trim() : null,
      };
      if (quiereRegistrarAprov) {
        payload.aprovechamiento_recortes = true;
        payload.nota_aprovechamiento = entregaAprovNota.trim();
        payload.foto_aprovechamiento_url = entregaAprovFotoUrl || null;
        if (entregaAprovCantidad !== '') payload.cantidad_recortes = parseInt(entregaAprovCantidad, 10);
        if (entregaAprovPesoCt !== '') payload.peso_recortes_ct = parseFloat(entregaAprovPesoCt);
      }
      if (lote.calidad === 'Fina' && selectedPiedraIds.length > 0) {
        payload.piedra_ids = selectedPiedraIds;
      }

      const res = await fetchAuth(`/lotes/${loteId}/entregas`, {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      if (res.ok) {
        setPiedrasEntregadas('');
        setQuilatesEntregados('');
        setIdentidadVerificada(false);
        setEntregaFotoUrl('');
        setEntregaNota('');
        setCerrarLote(false);
        setMotivoDiscrepancia('');
        setSelectedPiedraIds([]);
        setEntregaAprovechamiento(false);
        setEntregaAprovCantidad('');
        setEntregaAprovPesoCt('');
        setEntregaAprovNota('');
        setEntregaAprovFotoUrl('');
        await fetchLote();
      } else {
        const err = await res.json();
        addToast({
          type: 'error',
          title: 'Error al registrar entrega',
          message: typeof err.detail === 'string' ? err.detail : JSON.stringify(err.detail),
        });
      }
    } catch (err) {
      console.error(err);
      addToast({
        type: 'error',
        title: 'Error de conexión',
        message: 'Error de conexión al registrar entrega',
      });
    } finally {
      setIsSavingEntrega(false);
    }
  };

  const handleImprimirActa = (entrega) => {
    setShowFormatoFina(false);
    setPiedrasQrList(null);
    setActaEntrega(entrega);
    setTimeout(() => {
      window.print();
    }, 50);
  };

  const handleAnularLote = async () => {
    const addToast = useToastStore.getState().addToast;
    if (!motivoAnulacion.trim()) {
      addToast({ type: 'warning', title: 'Motivo requerido', message: 'Debes escribir un motivo para anular el lote' });
      return;
    }

    setIsAnulando(true);
    try {
      const res = await fetchAuth(`/lotes/${loteId}/anular`, {
        method: 'POST',
        body: JSON.stringify({ nota: motivoAnulacion }),
      });
      if (res.ok) {
        setShowAnularModal(false);
        fetchLote();
      } else {
        const err = await res.json();
        addToast({
          type: 'error',
          title: 'Error al anular lote',
          message: err.detail || 'Error al anular el lote',
        });
      }
    } catch (e) {
      console.error(e);
      addToast({
        type: 'error',
        title: 'Error de conexión',
        message: 'Error de conexión al anular el lote',
      });
    } finally {
      setIsAnulando(false);
    }
  };

  if (isLoading) {
    return <div className="text-center text-gray-400 p-8">Cargando lote...</div>;
  }

  const estadoActual = lote?.estado_granel || 'Recibido';
  const isFina = lote?.calidad === 'Fina';
  const esEstimado = lote?.modo_conteo === 'Estimado';
  const esAprovechamiento = Boolean(lote?.aprovechamiento_recortes || entregaAprovechamiento);
  const esEditable = lote && lote.is_active !== 0 && estadoActual !== 'Entregado';
  const totalPiedrasEsperadas = isFina
    ? ((lote?.piedras && lote.piedras.length > 0) ? lote.piedras.length : (lote?.cantidad_piedras || 0))
    : (lote?.cantidad_piedras || 0);
  const piedrasRestantes = lote ? Math.max(0, totalPiedrasEsperadas - (lote.piedras_entregadas || 0)) : 0;
  const quilatesRestantes = lote ? Math.max(0, Number(((lote.peso_total_ct || 0) - (lote.quilates_entregados || 0)).toFixed(2))) : 0;
  const totalAcumuladoTrasEntrega = (lote?.piedras_entregadas || 0) + (parseInt(piedrasEntregadas || 0, 10) || 0);
  const mostrarMotivoDiscrepancia = Boolean(!esEstimado && cerrarLote && lote && totalAcumuladoTrasEntrega < totalPiedrasEsperadas);

  const appBaseUrl = (import.meta.env.VITE_APP_URL && !import.meta.env.VITE_APP_URL.includes('localhost'))
    ? import.meta.env.VITE_APP_URL
    : window.location.origin;

  return (
    <div className="w-full max-w-6xl mx-auto flex flex-col gap-6">
      {/* Vista Imprimible: Acta "Recibido a Satisfacción" (SIN valores financieros) */}
      {actaEntrega && lote && (
        <div className="bg-white text-black p-8 rounded-2xl border-2 border-black shadow-2xl space-y-6" data-testid="acta-recibido-satisfaccion">
          <div className="flex justify-between items-center border-b-2 border-black pb-4 print:hidden">
            <span className="text-sm font-semibold text-gray-700">Vista previa de Acta &ldquo;Recibido a Satisfacción&rdquo;</span>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => window.print()}
                className="px-4 py-2 bg-blue-600 text-white font-bold rounded-lg cursor-pointer"
              >
                Imprimir Acta
              </button>
              <button
                type="button"
                onClick={() => setActaEntrega(null)}
                className="px-4 py-2 bg-gray-700 text-white font-bold rounded-lg cursor-pointer"
              >
                Cerrar Vista
              </button>
            </div>
          </div>

          <div className="flex justify-between items-start gap-6 border-b border-gray-400 pb-4">
            <div>
              <h2 className="text-2xl font-bold uppercase tracking-wide">Acta de Entrega — Recibido a Satisfacción</h2>
              <p className="text-sm text-gray-700 mt-1">
                Orden de Trabajo: <strong>{lote.orden_trabajo_id || '-'}</strong> · Lote: <strong className="font-mono">{lote.id}</strong>
              </p>
              <p className="text-sm text-gray-700">
                Material: <strong>{lote.tipo_piedra || 'Esmeralda'}</strong> ({(lote.calidad || 'Fina').replace('_', ' ')})
              </p>
            </div>
            <div className="p-2 border border-gray-400 rounded bg-white">
              <QRCodeSVG
                value={`${appBaseUrl}/lotes/${lote.id}${lote.qr_token ? `?token=${lote.qr_token}` : ''}`}
                size={96}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4 text-sm">
            <div className="p-3 border border-gray-300 rounded">
              <p className="font-bold text-gray-700 uppercase text-xs mb-1">Cliente (Titular)</p>
              <p className="font-semibold">{lote.cliente_nombre || `Cliente #${lote.cliente_id}`}</p>
            </div>
            <div className="p-3 border border-gray-300 rounded">
              <p className="font-bold text-gray-700 uppercase text-xs mb-1">Portador / Receptor Autorizado</p>
              <p className="font-semibold">{actaEntrega.portador_nombre || lote.portador_nombre || `Portador #${actaEntrega.portador_id}`}</p>
              <p className="text-xs text-gray-700">
                Cédula (CC): <strong>{actaEntrega.portador_cedula || lote.portador_cedula || 'S/C'}</strong> ·{' '}
                <span>{actaEntrega.identidad_verificada ? 'Identidad Verificada: Sí' : 'Identidad Verificada: No'}</span>
              </p>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-4 text-sm border border-gray-300 rounded p-4">
            <div>
              <p className="text-xs text-gray-600 uppercase">Piedras Entregadas</p>
              <p className="text-xl font-bold font-mono">{actaEntrega.piedras_entregadas}</p>
            </div>
            <div>
              <p className="text-xs text-gray-600 uppercase">Quilates Entregados (ct)</p>
              <p className="text-xl font-bold font-mono">{actaEntrega.quilates_entregados} ct</p>
            </div>
            <div>
              <p className="text-xs text-gray-600 uppercase">Fecha de Entrega</p>
              <p className="text-base font-bold">
                {actaEntrega.fecha_entrega ? new Date(actaEntrega.fecha_entrega).toLocaleString('es-CO') : new Date().toLocaleDateString('es-CO')}
              </p>
            </div>
          </div>

          {(actaEntrega.notas || lote.ultima_nota) && (
            <div className="p-3 border border-gray-300 rounded text-sm">
              <p className="text-xs font-bold uppercase text-gray-600 mb-1">Última Nota / Observaciones</p>
              <p className="whitespace-pre-line">{actaEntrega.notas || lote.ultima_nota}</p>
            </div>
          )}

          <div className="p-4 bg-gray-100 border border-gray-400 rounded text-xs leading-relaxed text-gray-800">
            <strong>Cláusula de Deslinde de Responsabilidad:</strong> El portador autorizado arriba identificado declara haber recibido a entera satisfacción las piedras y quilates descritos en la presente acta, verificando físicamente su estado, talla y cantidad al momento de la entrega, eximiendo al taller de cualquier responsabilidad posterior por pérdida, daño o manipulación externa.
          </div>

          <div className="grid grid-cols-2 gap-8 pt-8 text-xs text-center">
            <div className="border-t border-black pt-2">Firma quien Entrega (Taller)</div>
            <div className="border-t border-black pt-2">Firma Portador (Recibido a Satisfacción) · CC</div>
          </div>
        </div>
      )}

      {/* Vista Imprimible: Formato Formal de Lote — Esmeralda Fina */}
      {showFormatoFina && lote && (
        <FormatoLoteFinaPrint
          lote={lote}
          piedrasQrList={formatoFinaQrs}
          appBaseUrl={appBaseUrl}
          canEditDates={canManageDesk}
          onSaveDates={handleSaveProgramacionDesbaste}
          onClose={() => setShowFormatoFina(false)}
        />
      )}

      {/* Contenido Principal del Lote */}
      <div className={`w-full bg-card rounded-2xl border border-border shadow-2xl p-6 flex flex-col gap-6 ${(actaEntrega || showFormatoFina || piedrasQrList) ? 'print:hidden' : ''}`}>
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-2xl font-bold text-primary flex items-center gap-3">
            <button onClick={() => navigate(-1)} className="text-sm px-3 py-1 bg-border rounded hover:bg-gray-700 transition cursor-pointer">Volver</button>
            {errorMsg ? 'Error de Búsqueda' : (
              <>
                Detalle del Lote: <span className="text-blue-400">{loteId}</span>
                {lote && (
                  <span className={`px-2.5 py-1 rounded text-xs font-bold border ${ESTADO_BADGE[estadoActual] || 'bg-gray-800 text-gray-300 border-gray-600'}`}>
                    {estadoActual}
                  </span>
                )}
              </>
            )}
          </h2>
          <div className="flex flex-wrap items-center gap-3">
            {lote && lote.is_active !== 0 && estadoActual === 'Recibido' && (
              <button
                type="button"
                onClick={handlePasarEnProceso}
                disabled={isUpdatingEstado}
                className="bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-bold px-4 py-2 rounded transition cursor-pointer"
              >
                {isUpdatingEstado ? 'Actualizando...' : 'Pasar a EnProceso'}
              </button>
            )}
            {canManageDesk && lote && lote.calidad === 'Fina' && lote.is_active !== 0 && !errorMsg && (
              <button
                type="button"
                onClick={handleOpenFormatoFina}
                className="bg-teal-700 hover:bg-teal-800 text-white font-bold px-4 py-2 rounded transition cursor-pointer"
              >
                Formato Esmeralda Fina
              </button>
            )}
            {lote && lote.orden_trabajo_id && (
              <button
                onClick={() => navigate(`/ordenes/${lote.orden_trabajo_id}`)}
                className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-4 py-2 rounded transition cursor-pointer"
              >
                Orden de Trabajo ({lote.orden_trabajo_id})
              </button>
            )}
            {isAdmin && lote && lote.is_active !== 0 && !errorMsg && (
              <button
                onClick={() => setShowAnularModal(true)}
                className="bg-red-600 hover:bg-red-700 text-white font-bold px-4 py-2 rounded transition cursor-pointer"
              >
                Anular Lote
              </button>
            )}
          </div>
        </div>

        {errorMsg ? (
          <div className="p-6 bg-red-900/20 border border-red-500/50 rounded-lg text-center">
            <h3 className="text-xl font-bold text-red-400 mb-2">Lote no encontrado</h3>
            <p className="text-gray-300">{errorMsg}</p>
          </div>
        ) : lote && (
          <>
            {lote.is_active === 0 && (
              <div className="bg-red-900/30 border border-red-500 text-red-400 p-4 rounded-lg">
                <h3 className="font-bold text-lg mb-1">Este lote está anulado</h3>
                <p>Motivo: {lote.motivo_anulacion}</p>
              </div>
            )}

            {/* Resumen del Lote */}
            <div className="grid grid-cols-2 md:grid-cols-6 gap-4 p-4 bg-gray-800/30 rounded-lg border border-gray-700">
              <div>
                <p className="text-xs text-gray-400 uppercase tracking-wider">Material / Calidad</p>
                <p className="text-base font-bold text-emerald-400">{lote.tipo_piedra || 'Esmeralda'} · {(lote.calidad || 'Fina').replace('_', ' ')}</p>
              </div>
              <div>
                <p className="text-xs text-gray-400 uppercase tracking-wider">Piedras (Entreg./Total)</p>
                <p className="text-lg font-bold text-white">
                  {lote.piedras_entregadas ?? 0} / {esEstimado ? `~${lote.cantidad_piedras}` : lote.cantidad_piedras}
                </p>
                {esEstimado && (
                  <p className="text-xs text-emerald-400">
                    Conteo estimado{lote.peso_piedra_muestra_ct ? ` (muestra ${lote.peso_piedra_muestra_ct} ct)` : ''}
                  </p>
                )}
              </div>
              <div>
                <p className="text-xs text-gray-400 uppercase tracking-wider">Quilates (Entreg./Total)</p>
                <p className="text-lg font-bold text-white">{lote.quilates_entregados ?? 0} / {lote.peso_total_ct}</p>
              </div>
              <div>
                <p className="text-xs text-gray-400 uppercase tracking-wider">Estado del Lote</p>
                <p className="text-lg font-bold text-blue-300">{estadoActual}</p>
              </div>
              <div>
                <p className="text-xs text-gray-400 uppercase tracking-wider">Portador Autorizado</p>
                <p className="text-sm font-bold text-amber-300">
                  {lote.portador_nombre
                    ? `${lote.portador_nombre} (CC: ${lote.portador_cedula || 'S/C'})`
                    : (lote.cliente_id != null ? `Cliente #${lote.cliente_id}` : 'Restringido')}
                </p>
              </div>
              <div>
                <p className="text-xs text-gray-400 uppercase tracking-wider">Fecha Registro</p>
                <p className="text-base font-bold text-white">{new Date(lote.fecha_registro).toLocaleDateString('es-CO')}</p>
              </div>
            </div>

            {lote.motivo_discrepancia && (
              <div className="p-3 bg-amber-900/20 border border-amber-500/40 rounded-lg text-sm text-amber-200">
                <strong>Motivo de Discrepancia al Cierre:</strong> {lote.motivo_discrepancia}
              </div>
            )}

            {/* Fotografía del Lote (WebP vía /upload/image en cualquier estado no anulado) */}
            {lote.is_active !== 0 && (
              <div className="p-4 bg-gray-800/30 border border-gray-700 rounded-xl flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-4">
                  {lote.foto_url ? (
                    <img src={lote.foto_url} alt={`Fotografía del lote ${lote.id}`} className="w-20 h-20 object-cover rounded-lg border border-gray-600" />
                  ) : (
                    <div className="w-20 h-20 rounded-lg border border-dashed border-gray-600 flex items-center justify-center text-xs text-gray-400 text-center p-1">
                      Sin foto
                    </div>
                  )}
                  <div>
                    <h3 className="text-sm font-bold text-white">Fotografía del Lote (WebP)</h3>
                    <p className="text-xs text-gray-400">Opcional · Puede cargarse o actualizarse en cualquier estado activo.</p>
                  </div>
                </div>
                <PhotoCaptureInput
                  value={lote.foto_url || ''}
                  onChange={handleLoteFotoSaved}
                  showPreview={false}
                  allowRemove={false}
                  uploadLabel="Subir Fotografía"
                  changeLabel="Actualizar Fotografía"
                />
              </div>
            )}

            {/* Piedras (Fina) o Banner Comercial */}
            {lote.calidad && lote.calidad !== 'Fina' ? (
              <div className="p-5 bg-blue-900/20 border border-blue-500/40 rounded-xl flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
                <div>
                  <h3 className="text-lg font-bold text-blue-300 flex flex-wrap items-center gap-2">
                    Lote Comercial a Granel ({lote.calidad.replace('_', ' ')})
                    {lote.aprovechamiento_recortes && (
                      <span className="px-2 py-0.5 rounded bg-purple-900/50 text-purple-200 border border-purple-500/40 text-xs font-semibold">
                        Con aprovechamiento de recortes
                      </span>
                    )}
                  </h3>
                  <p className="text-sm text-gray-300 mt-1">
                    Estado actual: <strong className="text-white">{estadoActual}</strong>. Registra notas de proceso y entregas parciales o totales directamente abajo.
                  </p>
                </div>
                {canWorkshop && esEditable && (
                  <button
                    type="button"
                    onClick={() => setShowRecorteModal(true)}
                    className="px-4 py-2 bg-purple-600 hover:bg-purple-700 text-white text-xs font-bold rounded-lg shrink-0 cursor-pointer"
                  >
                    Registrar recorte en lote
                  </button>
                )}
              </div>
            ) : (
              <div className="space-y-3">
                {canManageDesk && (lote.piedras || []).length > 0 && (
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={handleLoadPiedrasQR}
                      className="px-3 py-1.5 bg-gray-700 hover:bg-gray-600 text-white text-xs font-bold rounded-lg cursor-pointer"
                    >
                      Ver / Imprimir QRs de Piedras ({lote.piedras.length})
                    </button>
                  </div>
                )}
                <div className="overflow-x-auto border border-gray-700 rounded-xl">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-gray-800/80 text-gray-300 text-sm border-b border-gray-700">
                        <th className="p-4 font-semibold">Código (ID)</th>
                        <th className="p-4 font-semibold">Estado Actual</th>
                        <th className="p-4 font-semibold">Peso (ct)</th>
                        <th className="p-4 font-semibold">Tallador ID</th>
                        <th className="p-4 font-semibold w-1/4">Forma de la Talla</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-700">
                      {(lote.piedras || []).map((piedra) => (
                        <tr key={piedra.id} className="hover:bg-gray-800/30 transition-colors">
                          <td className="p-4">
                            <div className="flex flex-wrap items-center gap-2">
                              <button
                                onClick={() => navigate(`/trazabilidad/${piedra.id}`)}
                                className="text-blue-400 hover:text-blue-300 hover:underline font-mono cursor-pointer"
                              >
                                {piedra.id}
                              </button>
                              {piedra.piedra_padre_id && (
                                <span className="px-2 py-0.5 bg-purple-900/50 text-purple-300 border border-purple-500/40 rounded text-[11px]">
                                  Recorte de {piedra.piedra_padre_id}
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="p-4">
                            <span className={`px-2 py-1 rounded text-xs font-semibold
                              ${piedra.estado_actual === 'Ingreso' ? 'bg-gray-700 text-gray-300' :
                                piedra.estado_actual === 'Desbaste' ? 'bg-yellow-900/50 text-yellow-500' :
                                piedra.estado_actual === 'Tallado' ? 'bg-blue-900/50 text-blue-400' :
                                'bg-emerald-900/50 text-emerald-400'}`}
                            >
                              {piedra.estado_actual}
                            </span>
                          </td>
                          <td className="p-4 text-gray-300">{piedra.peso_ct !== null ? piedra.peso_ct : '-'}</td>
                          <td className="p-4 text-gray-300">{piedra.tallador_id !== null ? piedra.tallador_id : '-'}</td>
                          <td className="p-4 text-gray-300">
                            {piedra.plan_corte ? (
                              <span className="px-3 py-1 bg-gray-800 rounded-md border border-gray-700 text-sm">
                                {piedra.plan_corte}
                              </span>
                            ) : '-'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* Historial Interno de Aprovechamiento y Recortes (print:hidden, aislado del Acta) */}
            {(lote.registros_recortes || []).length > 0 && (
              <div
                data-testid="historial-interno-recortes"
                className="border border-purple-500/40 rounded-xl p-5 bg-purple-950/20 space-y-3 print:hidden"
              >
                <div className="flex flex-wrap justify-between items-center gap-2">
                  <h3 className="text-base font-bold text-purple-300">
                    Historial Interno de Aprovechamiento y Recortes ({lote.registros_recortes.length})
                  </h3>
                  <span className="text-[11px] text-purple-200/80">
                    Uso exclusivamente interno · Oculto del Acta del cliente
                  </span>
                </div>
                <div className="space-y-2">
                  {lote.registros_recortes.map((reg) => (
                    <div key={reg.id} className="p-3 bg-gray-900/50 border border-purple-500/30 rounded-lg text-xs flex flex-wrap justify-between items-start gap-3">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2 text-gray-300">
                          <span className="font-bold text-white">{reg.autor_nombre || `Usuario #${reg.autor_id}`}</span>
                          {reg.piedra_madre_id && (
                            <span className="px-1.5 py-0.5 bg-purple-900/60 rounded font-mono text-purple-200">
                              Madre: {reg.piedra_madre_id}
                            </span>
                          )}
                          {reg.cantidad_recortes > 0 && (
                            <span className="font-mono text-emerald-300">+{reg.cantidad_recortes} recorte(s)</span>
                          )}
                          {reg.peso_recortes_ct != null && (
                            <span className="font-mono text-blue-300">{reg.peso_recortes_ct} ct</span>
                          )}
                        </div>
                        <p className="text-gray-200 whitespace-pre-line">{reg.nota}</p>
                        <p className="text-[11px] text-gray-400">
                          {reg.fecha_registro ? new Date(reg.fecha_registro).toLocaleString('es-CO') : ''}
                        </p>
                      </div>
                      {reg.foto_url && (
                        <img src={reg.foto_url} alt="Evidencia interna de recorte" className="w-14 h-14 object-cover rounded border border-gray-600" />
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Sección: Notas del Lote */}
            <div className="border border-gray-700 rounded-xl p-5 bg-gray-900/30 space-y-4">
              <h3 className="text-lg font-bold text-white">Notas del Lote</h3>

              {lote.ultima_nota && (
                <div className="p-3 bg-emerald-900/20 border border-emerald-500/40 rounded-lg">
                  <p className="text-xs font-bold uppercase text-emerald-400 mb-1">Última Nota</p>
                  <p className="text-sm text-white whitespace-pre-line">{lote.ultima_nota}</p>
                </div>
              )}

              {esEditable && (
                <form onSubmit={handleAgregarNota} className="flex gap-2">
                  <input
                    type="text"
                    placeholder="Agregar nota de proceso..."
                    value={nuevaNota}
                    onChange={(e) => setNuevaNota(e.target.value)}
                    className="flex-1 p-2.5 bg-input border border-border rounded-lg text-foreground text-sm outline-none focus:border-blue-500"
                  />
                  <button
                    type="submit"
                    disabled={isSavingNota || !nuevaNota.trim()}
                    className="px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-bold rounded-lg text-sm cursor-pointer"
                  >
                    Agregar Nota
                  </button>
                </form>
              )}

              {(lote.notas || []).length > 0 ? (
                <div className="space-y-2">
                  {lote.notas.map((nota) => (
                    <div key={nota.id} className="p-3 bg-gray-800/40 border border-gray-700 rounded-lg text-sm space-y-2">
                      <div className="flex justify-between items-center text-xs text-gray-400">
                        <span>
                          {nota.autor_nombre || `Usuario #${nota.autor_id}`}
                          {nota.entrega_id ? ' · Nota de Entrega' : ' · Nota de Proceso'}
                        </span>
                        <span>{new Date(nota.fecha_creacion).toLocaleString('es-CO')}</span>
                      </div>

                      {editingNotaId === nota.id ? (
                        <div className="flex gap-2">
                          <input
                            type="text"
                            value={editingNotaText}
                            onChange={(e) => setEditingNotaText(e.target.value)}
                            className="flex-1 p-2 bg-input border border-border rounded text-foreground text-sm"
                          />
                          <button
                            type="button"
                            onClick={() => handleGuardarEdicionNota(nota.id)}
                            disabled={isSavingNota}
                            className="px-3 py-1 bg-emerald-600 text-white rounded text-xs font-bold cursor-pointer"
                          >
                            Guardar
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingNotaId(null)}
                            className="px-3 py-1 bg-gray-700 text-white rounded text-xs font-bold cursor-pointer"
                          >
                            Cancelar
                          </button>
                        </div>
                      ) : (
                        <div className="flex justify-between items-start gap-2">
                          <p className="text-gray-200 whitespace-pre-line">{nota.contenido}</p>
                          {esEditable && nota.entrega_id == null && (
                            <button
                              type="button"
                              onClick={() => {
                                setEditingNotaId(nota.id);
                                setEditingNotaText(nota.contenido);
                              }}
                              className="text-xs text-blue-400 hover:underline shrink-0 cursor-pointer"
                            >
                              Editar
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-gray-400">No hay notas registradas aún.</p>
              )}
            </div>

            {/* Sección: Entregas del Lote */}
            <div className="border border-gray-700 rounded-xl p-5 bg-gray-900/30 space-y-5">
              <div className="flex flex-wrap justify-between items-center gap-2">
                <h3 className="text-lg font-bold text-white">Entregas del Lote</h3>
                <span className="text-xs text-gray-400">
                  Pendiente por entregar: <strong className="text-white">{piedrasRestantes} piedras</strong> · <strong className="text-white">{quilatesRestantes} ct</strong>
                </span>
              </div>

              {esEditable && canManageDesk && (
                <form onSubmit={handleRegistrarEntrega} className="p-4 bg-gray-800/40 border border-gray-700 rounded-xl space-y-4">
                  <h4 className="text-sm font-bold text-emerald-400">Registrar Entrega Parcial o Total</h4>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div>
                      <label className="text-xs font-semibold text-gray-300">
                        {esEstimado
                          ? 'Piedras Entregadas (Conteo Estimado) *'
                          : esAprovechamiento && !isFina
                            ? 'Piedras Entregadas (Con Aprovechamiento de Recortes) *'
                            : `Piedras Entregadas (Máx ${piedrasRestantes}) *`}
                      </label>
                      <input
                        type="number"
                        min="0"
                        max={(esEstimado || (esAprovechamiento && !isFina)) ? undefined : piedrasRestantes}
                        required
                        value={piedrasEntregadas}
                        onChange={(e) => setPiedrasEntregadas(e.target.value)}
                        className="w-full mt-1 p-2 bg-input border border-border rounded text-foreground text-sm"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-semibold text-gray-300">Quilates Entregados (Máx {quilatesRestantes} ct) *</label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        max={quilatesRestantes}
                        required
                        value={quilatesEntregados}
                        onChange={(e) => setQuilatesEntregados(e.target.value)}
                        className="w-full mt-1 p-2 bg-input border border-border rounded text-foreground text-sm"
                      />
                    </div>
                    <div>
                      {isAdmin ? (
                        <DynamicActorSelect
                          label="Portador que Retira"
                          role="Portador"
                          value={entregaPortadorId}
                          onSelect={setEntregaPortadorId}
                        />
                      ) : (
                        <div>
                          <label className="text-xs font-semibold text-gray-300">Portador Autorizado *</label>
                          <select
                            required
                            value={entregaPortadorId}
                            onChange={(e) => setEntregaPortadorId(e.target.value)}
                            className="w-full mt-1 p-2.5 bg-input border border-border rounded text-foreground text-sm"
                          >
                            <option value="">-- Seleccionar Portador --</option>
                            {lote.portador_id && (
                              <option value={lote.portador_id}>
                                {lote.portador_nombre || `Portador #${lote.portador_id}`} (CC: {lote.portador_cedula || 'S/C'})
                              </option>
                            )}
                          </select>
                        </div>
                      )}
                    </div>
                  </div>

                  {lote.calidad === 'Fina' && (lote.piedras || []).some((p) => p.estado_actual !== 'Entregado') && (
                    <div>
                      <p className="text-xs font-semibold text-gray-300 mb-2">Seleccionar Piedras a Entregar (Opcional · Fina)</p>
                      <div className="flex flex-wrap gap-2">
                        {lote.piedras
                          .filter((p) => p.estado_actual !== 'Entregado')
                          .map((p) => (
                            <label key={p.id} className="flex items-center gap-1.5 px-2.5 py-1 bg-gray-900 border border-gray-700 rounded text-xs cursor-pointer">
                              <input
                                type="checkbox"
                                checked={selectedPiedraIds.includes(p.id)}
                                onChange={() => togglePiedraSelection(p.id)}
                              />
                              <span className="font-mono">{p.id}</span>
                              {p.peso_ct != null && <span className="text-gray-400">({p.peso_ct} ct)</span>}
                              {p.piedra_padre_id && <span className="text-purple-300">(Recorte)</span>}
                            </label>
                          ))}
                      </div>
                    </div>
                  )}

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className="text-xs font-semibold text-gray-300">Nota de Entrega (Opcional)</label>
                      <textarea
                        rows="2"
                        placeholder="Observaciones de esta entrega..."
                        value={entregaNota}
                        onChange={(e) => setEntregaNota(e.target.value)}
                        className="w-full mt-1 p-2 bg-input border border-border rounded text-foreground text-sm resize-none"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-semibold text-gray-300 block mb-1">Fotografía de Entrega (Opcional · WebP)</label>
                      <PhotoCaptureInput
                        value={entregaFotoUrl}
                        onChange={setEntregaFotoUrl}
                        previewAlt="Foto de entrega"
                        uploadLabel="Subir Foto"
                        changeLabel="Cambiar Foto"
                        compact
                      />
                    </div>
                  </div>

                  <div className="space-y-2">
                    <label className="flex items-center gap-2 text-sm text-amber-200 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={identidadVerificada}
                        onChange={(e) => setIdentidadVerificada(e.target.checked)}
                        className="w-4 h-4 accent-emerald-500"
                      />
                      <span>Confirmo que verifiqué la Cédula (CC) física del Portador (identidad_verificada)</span>
                    </label>

                    <label className="flex items-center gap-2 text-sm text-gray-200 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={cerrarLote}
                        onChange={(e) => setCerrarLote(e.target.checked)}
                        className="w-4 h-4 accent-blue-500"
                      />
                      <span>
                        {(esEstimado || (esAprovechamiento && !isFina))
                          ? 'Cerrar lote con esta entrega (cierre manual obligatorio)'
                          : 'Cerrar lote con esta entrega (marcar como Entregado)'}
                      </span>
                    </label>

                    {!isFina && (
                      <label className="flex items-center gap-2 text-sm text-purple-200 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={entregaAprovechamiento}
                          onChange={(e) => setEntregaAprovechamiento(e.target.checked)}
                          className="w-4 h-4 accent-purple-500"
                        />
                        <span>
                          {lote?.aprovechamiento_recortes
                            ? 'Registrar nueva nota / evidencia de aprovechamiento de recortes en esta entrega'
                            : 'Aprovechamiento de recortes (habilitar entregas extra manteniendo tope en quilates)'}
                        </span>
                      </label>
                    )}
                  </div>

                  {!isFina && (entregaAprovechamiento || Boolean(entregaAprovFotoUrl) || Boolean(entregaAprovNota.trim())) && (
                    <div className="p-3 bg-purple-950/30 border border-purple-500/40 rounded-lg space-y-3">
                      <p className="text-xs font-bold text-purple-300">
                        Evidencia de Aprovechamiento de Recortes (Solo control interno — No aparece en el Acta del cliente)
                      </p>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        <div>
                          <label htmlFor="entrega-aprov-cantidad" className="text-xs text-gray-300 block mb-1">
                            Cantidad de recortes (Opcional)
                          </label>
                          <input
                            id="entrega-aprov-cantidad"
                            type="number"
                            min="1"
                            value={entregaAprovCantidad}
                            onChange={(e) => setEntregaAprovCantidad(e.target.value)}
                            className="w-full p-2 bg-input border border-border rounded text-foreground text-xs"
                          />
                        </div>
                        <div>
                          <label htmlFor="entrega-aprov-peso" className="text-xs text-gray-300 block mb-1">
                            Peso de recortes en ct (Opcional)
                          </label>
                          <input
                            id="entrega-aprov-peso"
                            type="number"
                            step="0.01"
                            min="0.01"
                            value={entregaAprovPesoCt}
                            onChange={(e) => setEntregaAprovPesoCt(e.target.value)}
                            className="w-full p-2 bg-input border border-border rounded text-foreground text-xs"
                          />
                        </div>
                      </div>
                      <div>
                        <label htmlFor="entrega-aprov-nota" className="text-xs font-semibold text-purple-200 block mb-1">
                          Nota interna de aprovechamiento *
                        </label>
                        <textarea
                          id="entrega-aprov-nota"
                          rows="2"
                          required
                          placeholder="Justificación interna del aprovechamiento de recortes..."
                          value={entregaAprovNota}
                          onChange={(e) => setEntregaAprovNota(e.target.value)}
                          className="w-full p-2 bg-input border border-purple-500/50 rounded text-foreground text-xs resize-none"
                        />
                      </div>
                      <div>
                        <label className="text-xs text-gray-300 block mb-1">Fotografía interna de recortes (Opcional · WebP)</label>
                        <PhotoCaptureInput
                          value={entregaAprovFotoUrl}
                          onChange={setEntregaAprovFotoUrl}
                          previewAlt="Evidencia aprovechamiento"
                          uploadLabel="Subir Evidencia"
                          changeLabel="Cambiar Evidencia"
                          compact
                          accentClass="bg-purple-700 hover:bg-purple-600 border-purple-500"
                        />
                      </div>
                    </div>
                  )}

                  {mostrarMotivoDiscrepancia && (
                    <div>
                      <label className="text-xs font-semibold text-amber-300 block mb-1">
                        Motivo de Discrepancia (Obligatorio al cerrar con menos piedras de las recibidas) *
                      </label>
                      <textarea
                        rows="2"
                        required
                        placeholder="Explica por qué se cierra con menos piedras..."
                        value={motivoDiscrepancia}
                        onChange={(e) => setMotivoDiscrepancia(e.target.value)}
                        className="w-full p-2 bg-input border border-amber-500/60 rounded text-foreground text-sm resize-none"
                      />
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={isSavingEntrega || isUploadingEntregaFoto || isUploadingAprovFoto}
                    className="w-full py-2.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-bold rounded-lg text-sm cursor-pointer"
                  >
                    {isSavingEntrega ? 'Registrando Entrega...' : 'Registrar Entrega'}
                  </button>
                </form>
              )}

              {(lote.entregas || []).length > 0 ? (
                <div className="space-y-3">
                  {lote.entregas.map((ent, idx) => (
                    <div key={ent.id || idx} className="p-4 bg-gray-800/40 border border-gray-700 rounded-lg flex flex-wrap justify-between items-center gap-4">
                      <div className="space-y-1 text-sm">
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-white">Entrega #{idx + 1}</span>
                          <span className="text-xs text-gray-400">
                            {ent.fecha_entrega ? new Date(ent.fecha_entrega).toLocaleString('es-CO') : ''}
                          </span>
                          {ent.identidad_verificada && (
                            <span className="px-2 py-0.5 bg-emerald-900/50 text-emerald-300 text-xs rounded">CC Verificada</span>
                          )}
                        </div>
                        <p className="text-gray-300">
                          <strong>{ent.piedras_entregadas}</strong> piedras · <strong>{ent.quilates_entregados} ct</strong> · Portador: {ent.portador_nombre || `#${ent.portador_id}`} {ent.portador_cedula ? `(CC: ${ent.portador_cedula})` : ''}
                        </p>
                        {ent.notas && <p className="text-xs text-gray-400">Nota: {ent.notas}</p>}
                      </div>
                      <div className="flex items-center gap-3">
                        {ent.foto_url && (
                          <img src={ent.foto_url} alt={`Entrega ${idx + 1}`} className="w-12 h-12 object-cover rounded border border-gray-600" />
                        )}
                        <button
                          type="button"
                          onClick={() => handleImprimirActa(ent)}
                          className="px-3 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold rounded-lg cursor-pointer"
                        >
                          Imprimir Acta &ldquo;Recibido a Satisfacción&rdquo;
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-gray-400">No se han registrado entregas para este lote.</p>
              )}
            </div>
          </>
        )}

        {/* Modal: Registrar Recorte en Lote Comercial */}
        {showRecorteModal && (
          <div
            role="dialog"
            aria-modal="true"
            className="fixed inset-0 bg-black/80 flex items-center justify-center z-50 p-4"
          >
            <form onSubmit={handleRegistrarRecorteLote} className="bg-card border border-purple-500/50 p-6 rounded-2xl shadow-2xl max-w-md w-full space-y-4">
              <h3 className="text-xl font-bold text-purple-300">Registrar Recorte en Lote ({loteId})</h3>
              <p className="text-xs text-gray-400">
                Habilita entregas extra por aprovechamiento manteniendo intacto el peso máximo del lote ({lote?.peso_total_ct} ct). Esta evidencia es interna y no se imprime en el Acta del cliente.
              </p>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="recorte-lote-cantidad" className="text-xs font-semibold text-gray-300 block mb-1">
                    Cantidad de recortes (Opcional)
                  </label>
                  <input
                    id="recorte-lote-cantidad"
                    type="number"
                    min="1"
                    value={recorteCantidad}
                    onChange={(e) => setRecorteCantidad(e.target.value)}
                    className="w-full p-2 bg-input border border-border rounded text-foreground text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="recorte-lote-peso" className="text-xs font-semibold text-gray-300 block mb-1">
                    Peso recortes ct (Opcional)
                  </label>
                  <input
                    id="recorte-lote-peso"
                    type="number"
                    step="0.01"
                    min="0.01"
                    value={recortePesoCt}
                    onChange={(e) => setRecortePesoCt(e.target.value)}
                    className="w-full p-2 bg-input border border-border rounded text-foreground text-sm"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="recorte-lote-nota" className="text-xs font-semibold text-gray-300 block mb-1">
                  Nota justificativa obligatoria *
                </label>
                <textarea
                  id="recorte-lote-nota"
                  rows="3"
                  required
                  value={recorteNota}
                  onChange={(e) => setRecorteNota(e.target.value)}
                  placeholder="Describe los recortes obtenidos en el lote..."
                  className="w-full p-2 bg-input border border-border rounded text-foreground text-sm resize-none"
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-gray-300 block mb-1">Fotografía de evidencia (Opcional · WebP)</label>
                <PhotoCaptureInput
                  value={recorteFotoUrl}
                  onChange={setRecorteFotoUrl}
                  previewAlt="Evidencia recorte"
                  uploadLabel="Subir Foto"
                  changeLabel="Cambiar Foto"
                  compact
                  accentClass="bg-purple-700 hover:bg-purple-600 border-purple-500"
                />
              </div>

              <div className="flex gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowRecorteModal(false)}
                  className="flex-1 py-2.5 bg-gray-700 hover:bg-gray-600 text-white font-bold rounded-lg cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isSavingRecorte || isUploadingRecorteFoto || !recorteNota.trim()}
                  className="flex-1 py-2.5 bg-purple-600 hover:bg-purple-700 disabled:opacity-50 text-white font-bold rounded-lg cursor-pointer"
                >
                  {isSavingRecorte ? 'Guardando...' : 'Guardar Recorte'}
                </button>
              </div>
            </form>
          </div>
        )}

        {/* Modal Admin: QRs individuales de Piedras Fina (incluye recortes) */}
        {piedrasQrList && (
          <div
            role="dialog"
            aria-modal="true"
            className="fixed inset-0 bg-black/80 flex items-center justify-center z-50 p-4 overflow-y-auto print:static print:bg-white"
          >
            <div className="bg-card print:bg-white border border-border print:border-none p-6 rounded-2xl shadow-2xl max-w-4xl w-full space-y-4">
              <div className="flex justify-between items-center print:hidden">
                <h3 className="text-lg font-bold text-white">Códigos QR Individuales — {loteId}</h3>
                <div className="flex gap-2">
                  <button type="button" onClick={() => window.print()} className="px-3 py-1.5 bg-blue-600 text-white text-xs font-bold rounded cursor-pointer">
                    Imprimir QRs
                  </button>
                  <button type="button" onClick={() => setPiedrasQrList(null)} className="px-3 py-1.5 bg-gray-700 text-white text-xs font-bold rounded cursor-pointer">
                    Cerrar
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
                {piedrasQrList.map((pq) => (
                  <div key={pq.id} className="border border-gray-700 print:border-black p-3 rounded-lg flex flex-col items-center gap-2 bg-gray-900/40 print:bg-white">
                    <span className="font-mono text-xs font-bold text-blue-300 print:text-black">{pq.id}</span>
                    <div className="p-2 bg-white rounded">
                      <QRCodeSVG value={`${appBaseUrl}/trazabilidad/${pq.id}?token=${pq.qr_token}`} size={90} />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Modal de Anulación */}
        {showAnularModal && (
          <div
            role="dialog"
            aria-modal="true"
            className="fixed inset-0 bg-black/80 flex items-center justify-center z-50"
          >
            <div className="bg-card border border-red-500/50 p-8 rounded-2xl shadow-2xl max-w-md w-full relative">
              <h3 className="text-2xl font-bold text-red-400 mb-4">Anular Lote</h3>
              <p className="text-gray-300 mb-4">¿Estás seguro de que deseas anular el lote <strong>{loteId}</strong>? Esta acción invalidará todas las piedras asociadas y no se puede deshacer.</p>

              <div className="mb-6">
                <label className="text-sm font-semibold text-gray-300 block mb-2">Motivo de la anulación (Obligatorio)</label>
                <textarea
                  value={motivoAnulacion}
                  onChange={(e) => setMotivoAnulacion(e.target.value)}
                  placeholder="Ej: Error de digitación, producto defectuoso..."
                  className="w-full bg-input border border-border rounded-lg p-3 text-foreground focus:border-red-500 outline-none transition resize-none h-24"
                />
              </div>

              <div className="flex gap-4">
                <button
                  onClick={() => setShowAnularModal(false)}
                  className="flex-1 py-3 bg-gray-700 hover:bg-gray-600 text-white font-bold rounded-lg transition"
                >
                  Cancelar
                </button>
                <button
                  onClick={handleAnularLote}
                  disabled={isAnulando || !motivoAnulacion.trim()}
                  className="flex-1 py-3 bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white font-bold rounded-lg transition"
                >
                  {isAnulando ? 'Anulando...' : 'Confirmar Anulación'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

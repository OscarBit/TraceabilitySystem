import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useAuthStore } from '../store/useAuthStore';
import { useToastStore } from '../store/useToastStore';
import { fetchAuth } from '../utils/api';
import { IMAGE_INPUT_ACCEPT, isHeicFile, uploadImageFile } from '../utils/imageUpload';
import {
  buildInitialPhotos,
  buildStandaloneDossierHtml,
  formatCarats,
  formatPct,
  resolveMediaUrl,
} from '../utils/dossierTemplate';

function buildStonePhotoGroups(dossier) {
  const fotos = dossier?.fotos || {};
  const globalSeen = new Set();
  const normalizeList = (items) => {
    const result = [];
    for (const raw of items) {
      if (!raw) continue;
      const resolved = resolveMediaUrl(raw);
      if (resolved && !globalSeen.has(resolved)) {
        globalSeen.add(resolved);
        result.push(resolved);
      }
    }
    return result;
  };

  const groups = [
    { stage: 'Ingreso', urls: normalizeList([...(fotos.ingreso_fotos_urls || []), fotos.ingreso_foto_url]) },
    { stage: 'Desbaste', urls: normalizeList([...(fotos.desbaste_fotos_urls || []), fotos.desbaste_foto_url]) },
    { stage: 'Tallado', urls: normalizeList([...(fotos.tallado_fotos_urls || []), fotos.tallado_foto_url]) },
    { stage: 'Tratamiento', urls: normalizeList([...(dossier?.fotos_tratamiento_urls || []), ...(fotos.tratamiento_fotos_urls || [])]) },
    { stage: 'Entregado', urls: normalizeList([...(fotos.entregado_fotos_urls || []), fotos.entregado_foto_url]) },
    { stage: 'Lote', urls: normalizeList([fotos.lote_foto_url]) },
    { stage: 'Recorte', urls: normalizeList([fotos.recorte_foto_url]) },
  ];

  return groups.filter((g) => g.urls.length > 0);
}

function PhotoSlot({ slotKey, label, hint, photo, onChangePhoto, onResetPhoto, onOpenPicker }) {
  const fileInputRef = useRef(null);
  const draggingRef = useRef(false);
  const startRef = useRef({ x: 0, y: 0 });
  const hasImage = Boolean(photo?.src);

  const handleMouseDown = (e) => {
    if (!hasImage || e.target.closest('.photo-toolbar')) return;
    draggingRef.current = true;
    startRef.current = {
      x: e.clientX - (photo.tx || 0),
      y: e.clientY - (photo.ty || 0),
    };
    e.preventDefault();
  };

  useEffect(() => {
    const onMove = (e) => {
      if (!draggingRef.current) return;
      onChangePhoto(slotKey, {
        tx: e.clientX - startRef.current.x,
        ty: e.clientY - startRef.current.y,
      });
    };
    const onUp = () => {
      draggingRef.current = false;
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [slotKey, onChangePhoto]);

  const handleWheel = (e) => {
    if (!hasImage) return;
    e.preventDefault();
    const delta = e.deltaY < 0 ? 0.1 : -0.1;
    const nextScale = Math.max(0.3, Math.min(4, Number(((photo.scale || 1) + delta).toFixed(2))));
    onChangePhoto(slotKey, { scale: nextScale });
  };

  const handleFileChange = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (isHeicFile(file)) {
      try {
        const uploadedUrl = await uploadImageFile(file);
        onChangePhoto(slotKey, {
          src: resolveMediaUrl(uploadedUrl),
          scale: 1,
          tx: 0,
          ty: 0,
        });
      } catch (err) {
        useToastStore.getState().addToast({
          type: 'error',
          title: 'Error de fotografía',
          message: err?.message || 'No se pudo procesar la fotografía HEIC.',
        });
      }
      return;
    }

    const reader = new FileReader();
    reader.onload = (ev) => {
      onChangePhoto(slotKey, {
        src: String(ev.target?.result || ''),
        scale: 1,
        tx: 0,
        ty: 0,
      });
    };
    reader.readAsDataURL(file);
  };

  return (
    <div
      className={`photo-slot flex-1 min-h-0 rounded-sm shadow-inner ${hasImage ? 'has-image' : ''}`}
      onClick={() => {
        if (!hasImage) fileInputRef.current?.click();
      }}
      onMouseDown={handleMouseDown}
      onWheel={handleWheel}
    >
      <input
        ref={fileInputRef}
        type="file"
        accept={IMAGE_INPUT_ACCEPT}
        className="hidden"
        onChange={handleFileChange}
      />
      {hasImage && (
        <img
          src={photo.src}
          alt={label}
          style={{
            objectFit: photo.fit || 'cover',
            transform: `translate(${photo.tx || 0}px, ${photo.ty || 0}px) scale(${photo.scale || 1})`,
          }}
        />
      )}
      {!hasImage && (
        <div className="upload-placeholder text-center p-4 flex flex-col items-center gap-2">
          <p className="text-xs font-semibold text-emerald-950 uppercase tracking-wider">{label}</p>
          <p className="text-[10px] text-gray-500">{hint}</p>
          {onOpenPicker && (
            <button
              type="button"
              className="no-print mt-1 px-2.5 py-1 text-[10px] font-semibold bg-[#043927] hover:bg-[#064e3b] text-[#e6c875] border border-[#d4af37]/60 rounded cursor-pointer"
              onClick={(e) => {
                e.stopPropagation();
                onOpenPicker(slotKey);
              }}
            >
              Elegir de la piedra
            </button>
          )}
        </div>
      )}
      {hasImage && (
        <div className="photo-toolbar no-print">
          <button
            type="button"
            className="toolbar-btn"
            onClick={(e) => {
              e.stopPropagation();
              onChangePhoto(slotKey, { scale: Math.max(0.3, Number(((photo.scale || 1) - 0.15).toFixed(2))) });
            }}
            title="Alejar"
          >
            −
          </button>
          <button
            type="button"
            className="toolbar-btn"
            onClick={(e) => {
              e.stopPropagation();
              onChangePhoto(slotKey, { scale: Math.min(4, Number(((photo.scale || 1) + 0.15).toFixed(2))) });
            }}
            title="Acercar"
          >
            +
          </button>
          <button
            type="button"
            className="toolbar-btn fit-btn"
            onClick={(e) => {
              e.stopPropagation();
              onChangePhoto(slotKey, { fit: photo.fit === 'cover' ? 'contain' : 'cover' });
            }}
            title="Alternar Rellenar / Completa"
          >
            {photo.fit === 'contain' ? 'Rellenar' : 'Ajustar'}
          </button>
          <button
            type="button"
            className="toolbar-btn"
            onClick={(e) => {
              e.stopPropagation();
              onResetPhoto(slotKey);
            }}
            title="Centrar foto"
          >
            Centrar
          </button>
          <button
            type="button"
            className="toolbar-btn"
            onClick={(e) => {
              e.stopPropagation();
              fileInputRef.current?.click();
            }}
            title="Subir otra foto"
          >
            Cambiar
          </button>
          {onOpenPicker && (
            <button
              type="button"
              className="toolbar-btn"
              onClick={(e) => {
                e.stopPropagation();
                onOpenPicker(slotKey);
              }}
              title="Elegir foto ya cargada en la piedra"
            >
              Elegir de la piedra
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export default function DossierViewer() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user, isAdmin } = useAuthStore();
  const isAdministrador = isAdmin || user?.rol === 'Administrador';

  const [dossier, setDossier] = useState(null);
  const [photos, setPhotos] = useState({});
  const [companyName, setCompanyName] = useState('DABOGems');
  const [globalContain, setGlobalContain] = useState(false);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [resetKey, setResetKey] = useState(0);
  const [pickerSlotKey, setPickerSlotKey] = useState(null);
  const pagesRef = useRef(null);

  useEffect(() => {
    if (!pickerSlotKey) return;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setPickerSlotKey(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [pickerSlotKey]);

  useEffect(() => {
    if (!isAdministrador) {
      setLoading(false);
      return;
    }
    const loadDossier = async () => {
      setLoading(true);
      setErrorMsg('');
      try {
        const res = await fetchAuth(`/piedras/${id}/dossier`);
        if (!res.ok) {
          const err = await res.json().catch(() => ({}));
          setErrorMsg(err.detail || 'No se pudo cargar el Dossier de Trazabilidad.');
          return;
        }
        const data = await res.json();
        setDossier(data);
        setPhotos(buildInitialPhotos(data));
      } catch {
        setErrorMsg('Error de conexión al cargar el Dossier.');
      } finally {
        setLoading(false);
      }
    };
    loadDossier();
  }, [id, isAdministrador]);

  const handlePhotoChange = (slotKey, patch) => {
    setPhotos((prev) => ({
      ...prev,
      [slotKey]: { ...(prev[slotKey] || { src: '', scale: 1, tx: 0, ty: 0, fit: 'cover' }), ...patch },
    }));
  };

  const handlePhotoReset = (slotKey) => {
    handlePhotoChange(slotKey, { scale: 1, tx: 0, ty: 0 });
  };

  const handleGlobalFitToggle = (checked) => {
    setGlobalContain(checked);
    const nextFit = checked ? 'contain' : 'cover';
    setPhotos((prev) => {
      const updated = {};
      Object.keys(prev).forEach((key) => {
        updated[key] = { ...prev[key], fit: nextFit };
      });
      return updated;
    });
  };

  const handleDownloadHtm = () => {
    const html = buildStandaloneDossierHtml(dossier?.piedra_id || id, pagesRef.current, companyName);
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Dossier de Trazabilidad - ${dossier?.piedra_id || id}.htm`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  if (!isAdministrador) {
    return (
      <div className="max-w-xl mx-auto mt-10 p-6 bg-card border border-red-500/40 rounded-xl text-center space-y-4">
        <h2 className="text-xl font-bold text-red-400">Acceso restringido a Administradores</h2>
        <p className="text-sm text-gray-300">
          Solo el rol Administrador puede generar, editar y exportar el Dossier de Trazabilidad.
        </p>
        <button
          type="button"
          onClick={() => navigate(`/trazabilidad/${id}`)}
          className="px-4 py-2 bg-gray-700 hover:bg-gray-600 text-white rounded-lg text-sm font-semibold cursor-pointer"
        >
          Volver a Trazabilidad
        </button>
      </div>
    );
  }

  if (loading) {
    return <div className="text-center py-12 text-gray-300">Generando Dossier de Trazabilidad...</div>;
  }

  if (errorMsg || !dossier) {
    return (
      <div className="max-w-xl mx-auto mt-10 p-6 bg-card border border-amber-500/40 rounded-xl text-center space-y-4">
        <h2 className="text-xl font-bold text-amber-300">Dossier no disponible</h2>
        <p className="text-sm text-gray-300">{errorMsg}</p>
        <button
          type="button"
          onClick={() => navigate(`/trazabilidad/${id}`)}
          className="px-4 py-2 bg-gray-700 hover:bg-gray-600 text-white rounded-lg text-sm font-semibold cursor-pointer"
        >
          Volver a Trazabilidad
        </button>
      </div>
    );
  }

  const cristalStr = formatCarats(dossier.cristal_original_ct);
  const desbasteBase = dossier.peso_desbaste_ct ?? dossier.peso_ingreso_ct;
  const desbasteStr = formatCarats(desbasteBase);
  const talladoStr = formatCarats(dossier.peso_tallado_ct);
  const entregadoStr = dossier.peso_entregado_ct !== null && dossier.peso_entregado_ct !== undefined
    ? formatCarats(dossier.peso_entregado_ct)
    : 'Pendiente de confirmación';
  const rendimientoStr = formatPct(dossier.rendimiento_talla_pct);
  const perdidaStr = formatPct(dossier.perdida_talla_pct);
  const participacionStr = formatPct(dossier.participacion_cristal_pct);
  const rendimientoWidth = Math.max(0, Math.min(100, dossier.rendimiento_talla_pct || 0));
  const participacionWidth = Math.max(0, Math.min(100, dossier.participacion_cristal_pct || 0));
  const planCorteText = dossier.plan_corte || 'Talla Esmeralda';
  const loteRefText = dossier.es_recorte
    ? `${dossier.lote_id} (Recorte de ${dossier.piedra_padre_id})`
    : `${dossier.lote_id} (${dossier.piedra_id})`;
  const isSimplified = dossier.calidad !== 'Fina';
  const hasDesbaste = !isSimplified || dossier.peso_desbaste_ct != null || Boolean(dossier.fotos?.desbaste_foto_url) || Boolean(dossier.notas?.Desbaste);
  const hasTratamiento = Boolean(dossier.requiere_tratamiento);
  const totalPages = 3 + (hasDesbaste ? 1 : 0) + (hasTratamiento ? 1 : 0);
  const tiposTratamientoList = Array.isArray(dossier.tipos_tratamiento)
    ? dossier.tipos_tratamiento.filter(Boolean)
    : [];
  const tiposTratamientoText = tiposTratamientoList.length > 0
    ? tiposTratamientoList.join(', ')
    : 'Tratamiento registrado';
  const pesoPostTratamientoStr = dossier.peso_post_tratamiento_ct !== null && dossier.peso_post_tratamiento_ct !== undefined
    ? formatCarats(dossier.peso_post_tratamiento_ct)
    : (dossier.peso_entregado_ct !== null && dossier.peso_entregado_ct !== undefined
      ? formatCarats(dossier.peso_entregado_ct)
      : 'Opcional / No registrado');
  const stonePhotoGroups = buildStonePhotoGroups(dossier);

  const renderClosingSpecs = (isTreatedPage) => (
    <div className="bg-white border border-[#d4af37]/50 p-4 rounded-sm shadow-sm shrink-0">
      <div className="flex justify-between items-center border-b border-gray-200 pb-2 mb-3 gap-4">
        <div>
          <span className="text-[9px] uppercase tracking-[0.25em] text-[#8f6f1a] font-semibold block">Especificaciones de Cierre</span>
          <h3 className="font-serif text-lg font-bold text-[#022017]" contentEditable suppressContentEditableWarning>
            DATOS DE TRAZABILIDAD — PIEDRA TERMINADA
          </h3>
        </div>
        <span className="bg-[#043927] text-[#e6c875] text-[9.5px] font-semibold px-3 py-1 uppercase tracking-widest rounded-sm whitespace-nowrap shrink-0" contentEditable suppressContentEditableWarning>
          {isTreatedPage ? tiposTratamientoText : 'Sin Tratamiento (Natural)'}
        </span>
      </div>

      <div className="grid grid-cols-3 gap-4 mb-3">
        <div className="bg-[#f9f8f6] p-2.5 border border-gray-200">
          <span className="text-[9px] uppercase tracking-wider text-gray-500 block">Procedencia Verificada</span>
          <span className="text-xs font-bold text-[#022017] mt-1 block" contentEditable suppressContentEditableWarning>
            {dossier.es_recorte ? `Recorte de ${dossier.piedra_padre_id} (${cristalStr})` : `Cristal original de ${cristalStr}`}
          </span>
        </div>
        <div className="bg-[#f9f8f6] p-2.5 border border-gray-200">
          <span className="text-[9px] uppercase tracking-wider text-gray-500 block">
            {isTreatedPage ? 'Último Peso Antes del Tratamiento' : 'Último Peso Registrado'}
          </span>
          <span className="text-xs font-bold text-[#022017] mt-1 block" contentEditable suppressContentEditableWarning>
            {talladoStr} (Documentado en Etapa 03)
          </span>
        </div>
        <div className="bg-[#f9f8f6] p-2.5 border border-[#d4af37]/60">
          <span className="text-[9px] uppercase tracking-wider text-[#8f6f1a] font-semibold block">
            {isTreatedPage ? 'Peso Posterior al Tratamiento' : 'Peso de Entrega'}
          </span>
          <span className="text-xs font-bold text-[#022017] mt-1 block" contentEditable suppressContentEditableWarning>
            {isTreatedPage ? pesoPostTratamientoStr : entregadoStr}
          </span>
        </div>
      </div>

      {isTreatedPage && dossier.notas_tratamiento && (
        <div className="mb-3 bg-[#f9f8f6] border-l-2 border-[#d4af37] px-3 py-2 text-[11px] text-gray-700">
          <span className="text-[9px] uppercase tracking-wider text-[#8f6f1a] font-semibold block">Notas de Tratamiento</span>
          <p contentEditable suppressContentEditableWarning>{dossier.notas_tratamiento}</p>
        </div>
      )}

      <div className="flex items-end justify-between pt-2 border-t border-gray-100">
        <div className="max-w-md">
          <p className="text-[10px] text-gray-500 italic leading-relaxed" contentEditable suppressContentEditableWarning>
            <strong>Nota Legal y Alcance:</strong> El presente documento constituye un registro fotográfico y técnico de trazabilidad sobre el proceso de corte y transformación lapidaria; <strong>no sustituye un informe o certificado gemológico de laboratorio</strong>.
          </p>
        </div>
        <div className="text-center pl-6 shrink-0">
          <div className="w-44 border-b border-[#022017]/40 pb-1 mb-1">
            <span className="font-serif italic text-sm text-[#043927]" contentEditable suppressContentEditableWarning>{companyName || 'DABOGems'}</span>
          </div>
          <span className="text-[9px] uppercase tracking-widest text-gray-400 block" contentEditable suppressContentEditableWarning>Control de Calidad y Trazabilidad</span>
        </div>
      </div>
    </div>
  );

  return (
    <div className="dossier-root">
      <style>{`
        .dossier-root { background-color: #1a1d1c; color: #1f2937; padding-bottom: 2rem; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
        .a4-page { width: 210mm; height: 297mm; margin: 0 auto 2rem auto; background-color: #f9f8f6; box-shadow: 0 25px 50px -12px rgba(0,0,0,0.6); position: relative; overflow: hidden; display: flex; flex-direction: column; justify-content: space-between; box-sizing: border-box; color: #1f2937; }
        .luxury-border { position: absolute; top: 8mm; left: 8mm; right: 8mm; bottom: 8mm; border: 1px solid rgba(212,175,55,0.35); pointer-events: none; z-index: 20; }
        .luxury-border::before { content: ''; position: absolute; top: 1.5mm; left: 1.5mm; right: 1.5mm; bottom: 1.5mm; border: 0.5px solid rgba(4,57,39,0.15); pointer-events: none; }
        .photo-slot { position: relative; background: linear-gradient(135deg,#eef0ee 0%,#e2e6e4 100%); border: 1px dashed #b5902b; cursor: pointer; overflow: hidden; display: flex; align-items: center; justify-content: center; }
        .photo-slot.has-image { border-style: solid; border-color: rgba(212,175,55,0.5); background: #f4f4f2; cursor: grab; }
        .photo-slot img { position: absolute; top: 0; left: 0; width: 100%; height: 100%; transform-origin: center center; user-select: none; }
        .photo-toolbar { display: none; position: absolute; bottom: 8px; left: 50%; transform: translateX(-50%); background: rgba(2,32,23,0.92); border: 1px solid rgba(212,175,55,0.7); border-radius: 4px; padding: 4px 6px; gap: 4px; align-items: center; z-index: 30; opacity: 0; transition: opacity 0.2s ease; white-space: nowrap; }
        .photo-slot.has-image .photo-toolbar { display: flex; }
        .photo-slot.has-image:hover .photo-toolbar { opacity: 1; }
        .toolbar-btn { color: #f9f8f6; font-size: 10px; padding: 2px 6px; border-radius: 2px; background: rgba(255,255,255,0.08); border: 1px solid rgba(212,175,55,0.3); cursor: pointer; font-weight: 600; }
        .toolbar-btn:hover { background: #d4af37; color: #022017; }
        [contenteditable="true"]:hover { outline: 1px dashed rgba(212,175,55,0.7); }
        [contenteditable="true"]:focus { outline: 2px solid #d4af37; background-color: rgba(255,255,255,0.65); }
        @page { size: A4 portrait; margin: 0; }
        @media print {
          body { background-color: #ffffff !important; margin: 0 !important; padding: 0 !important; }
          .no-print { display: none !important; }
          .dossier-root { background-color: #ffffff !important; padding: 0 !important; }
          .a4-page { margin: 0 !important; box-shadow: none !important; page-break-after: always; break-after: page; page-break-inside: avoid; break-inside: avoid; width: 210mm !important; height: 296.5mm !important; }
          .a4-page.last-print-page { page-break-after: auto !important; break-after: auto !important; }
        }
      `}</style>

      {/* Barra superior de control del editor (no-print) */}
      <div className="no-print sticky top-0 z-40 bg-[#022017] border-b border-[#d4af37]/40 px-4 py-3 mb-6 flex flex-wrap items-center justify-between gap-3 text-white shadow-lg">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => navigate(`/trazabilidad/${id}`)}
            className="px-3 py-1.5 bg-white/10 hover:bg-white/20 rounded text-xs font-semibold cursor-pointer"
          >
            Volver a Piedra
          </button>
          <div>
            <span className="text-[10px] uppercase tracking-widest text-[#e6c875] block">Editor de Dossier (Solo Administrador)</span>
            <span className="text-sm font-bold">{dossier.piedra_id} · Haz clic en cualquier texto, número o foto para editar</span>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <label className="text-xs text-[#e6c875] flex items-center gap-1.5">
            <span>Empresa:</span>
            <input
              type="text"
              aria-label="Nombre de compañía en formato"
              value={companyName}
              onChange={(e) => setCompanyName(e.target.value)}
              placeholder="DABOGems"
              className="bg-white/10 border border-[#d4af37]/50 rounded px-2 py-1 text-xs text-white w-32 focus:outline-none focus:border-[#d4af37]"
            />
          </label>
          <label className="text-xs text-[#e6c875] flex items-center gap-2 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={globalContain}
              onChange={(e) => handleGlobalFitToggle(e.target.checked)}
              className="accent-[#d4af37]"
            />
            <span>Ajustar fotos completas (Contain)</span>
          </label>
          <button
            type="button"
            onClick={() => {
              setPhotos(buildInitialPhotos(dossier));
              setResetKey((k) => k + 1);
            }}
            className="px-3 py-1.5 bg-white/10 hover:bg-white/20 border border-[#d4af37]/40 rounded text-xs font-semibold cursor-pointer"
          >
            Restablecer datos
          </button>
          <button
            type="button"
            onClick={handleDownloadHtm}
            className="px-3 py-1.5 bg-[#043927] hover:bg-[#064e3b] border border-[#d4af37] text-[#e6c875] rounded text-xs font-bold cursor-pointer"
          >
            Descargar .htm
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="px-4 py-1.5 bg-[#d4af37] hover:bg-[#e6c875] text-[#022017] rounded text-xs font-bold uppercase tracking-wider cursor-pointer"
          >
            Imprimir / Guardar PDF
          </button>
        </div>
      </div>

      <div key={resetKey} ref={pagesRef}>
        {/* PÁGINA 1: PORTADA & ETAPA 01 */}
        <section className="a4-page">
          <div className="luxury-border" />
          <div className="pt-11 px-14 shrink-0">
            <div className="flex justify-between items-end border-b border-[#d4af37]/40 pb-3">
              <div>
                <span className="font-serif text-2xl font-bold tracking-widest text-[#022017]" contentEditable suppressContentEditableWarning>
                  {companyName || 'DABOGems'}
                </span>
                <p className="text-[10px] uppercase tracking-[0.25em] text-[#8f6f1a] font-semibold mt-1" contentEditable suppressContentEditableWarning>
                  Esmeraldas · Legado Colombiano
                </p>
              </div>
              <div className="text-right">
                <span className="text-[10px] uppercase tracking-widest text-gray-500 block">Expediente de Trazabilidad</span>
                <span className="font-serif text-xl font-bold text-[#043927] tracking-wider" contentEditable suppressContentEditableWarning>
                  REGISTRO N.º {dossier.piedra_id}
                </span>
              </div>
            </div>
          </div>

          <div className="px-14 flex-1 min-h-0 flex flex-col justify-between py-4">
            <div className="bg-[#022017] text-white p-5 rounded-sm shadow-md border-l-4 border-[#d4af37] flex justify-between items-center shrink-0">
              <div>
                <span className="text-[10px] uppercase tracking-[0.3em] text-[#e6c875] font-semibold block mb-1">Fase Inicial del Proceso</span>
                <h2 className="font-serif text-3xl tracking-wide font-normal" contentEditable suppressContentEditableWarning>
                  ETAPA 01 | ESTADO NATURAL
                </h2>
              </div>
              <div className="text-right border-l border-[#d4af37]/30 pl-6">
                <span className="text-[10px] uppercase tracking-widest text-gray-300 block">Cristal Original en Bruto</span>
                <span className="font-serif text-3xl font-bold text-[#e6c875]" contentEditable suppressContentEditableWarning>
                  {cristalStr}
                </span>
              </div>
            </div>

            <div className="my-2.5 shrink-0">
              <p className="text-xs leading-relaxed text-gray-600 text-justify" contentEditable suppressContentEditableWarning>
                El presente documento certifica la trazabilidad técnica y fotográfica del proceso de corte, desbaste y talla a partir de un cristal de {dossier.tipo_piedra.toLowerCase()} natural con un peso inicial de <strong>{cristalStr}</strong>. A continuación se documenta el estado original de la gema en bruto y su marcación geométrica previa a la segmentación ({planCorteText}).
              </p>
            </div>

            <div className="grid grid-cols-12 gap-4 flex-1 min-h-0 my-1">
              <div className={`${isSimplified ? 'col-span-12' : 'col-span-7'} flex flex-col h-full min-h-0`}>
                <PhotoSlot
                  slotKey="fig1_1"
                  label={`Cristal Original (${cristalStr})`}
                  hint="Haz clic para insertar fotografía del cristal original"
                  photo={photos.fig1_1}
                  onChangePhoto={handlePhotoChange}
                  onResetPhoto={handlePhotoReset}
                  onOpenPicker={setPickerSlotKey}
                />
                <div className="mt-2 flex justify-between items-center text-[10px] text-gray-500 border-t border-gray-200 pt-1.5 shrink-0">
                  <span className="font-semibold text-[#043927] uppercase" contentEditable suppressContentEditableWarning>FIG 1.1 — Cristal Original en Bruto</span>
                  <span contentEditable suppressContentEditableWarning>Peso verificado: {cristalStr}</span>
                </div>
              </div>

              {!isSimplified && (
              <div className="col-span-5 flex flex-col gap-3 h-full min-h-0">
                <div className="flex-1 flex flex-col min-h-0">
                  <PhotoSlot
                    slotKey="fig1_2"
                    label="Inspección y Ejes de Corte"
                    hint="Clic para subir foto superior der. (Pág. 1)"
                    photo={photos.fig1_2}
                    onChangePhoto={handlePhotoChange}
                    onResetPhoto={handlePhotoReset}
                    onOpenPicker={setPickerSlotKey}
                  />
                </div>
                <div className="flex-1 flex flex-col min-h-0">
                  <PhotoSlot
                    slotKey="fig1_3"
                    label="Trazabilidad Primer Recorte"
                    hint="Clic para subir foto inferior der. (Pág. 1)"
                    photo={photos.fig1_3}
                    onChangePhoto={handlePhotoChange}
                    onResetPhoto={handlePhotoReset}
                    onOpenPicker={setPickerSlotKey}
                  />
                </div>
                <div className="mt-0.5 flex justify-between items-center text-[10px] text-gray-500 border-t border-gray-200 pt-1.5 shrink-0">
                  <span className="font-semibold text-[#043927] uppercase" contentEditable suppressContentEditableWarning>FIG 1.2 / 1.3 — Trazabilidad Fotográfica</span>
                  <span contentEditable suppressContentEditableWarning>{dossier.es_recorte ? 'Recorte' : 'Gema Principal'}</span>
                </div>
              </div>
              )}
            </div>

            <div className="mt-3 bg-white border border-gray-200 p-3.5 rounded-sm shadow-sm grid grid-cols-3 gap-4 shrink-0">
              <div className="border-r border-gray-200 pr-4">
                <span className="text-[9px] uppercase tracking-widest text-gray-400 block">Identificación del Lote</span>
                <span className="text-xs font-semibold text-[#022017] mt-0.5 block" contentEditable suppressContentEditableWarning>
                  {loteRefText}
                </span>
              </div>
              <div className="border-r border-gray-200 pr-4">
                <span className="text-[9px] uppercase tracking-widest text-gray-400 block">Estado de la Gema</span>
                <span className="text-xs font-semibold text-[#022017] mt-0.5 block" contentEditable suppressContentEditableWarning>
                  {dossier.notas?.Ingreso || 'Cristal Natural sin Intervención'}
                </span>
              </div>
              <div>
                <span className="text-[9px] uppercase tracking-widest text-gray-400 block">Plan de Corte</span>
                <span className="text-xs font-semibold text-[#022017] mt-0.5 block" contentEditable suppressContentEditableWarning>
                  {planCorteText}
                </span>
              </div>
            </div>
          </div>

          <div className="px-14 pb-10 shrink-0">
            <div className="border-t border-[#d4af37]/40 pt-3 flex justify-between items-center text-[10px] text-gray-500 uppercase tracking-widest">
              <span contentEditable suppressContentEditableWarning>Esmeraldas, legado colombiano</span>
              <span className="text-[#043927] font-semibold" contentEditable suppressContentEditableWarning>Trazabilidad Fotográfica</span>
              <span>Página 1 de {totalPages}</span>
            </div>
          </div>
        </section>

        {/* PÁGINA 2: ETAPA 02 (RECORTE Y DESBASTE) */}
        {hasDesbaste && (
        <section className="a4-page">
          <div className="luxury-border" />
          <div className="pt-11 px-14 shrink-0">
            <div className="flex justify-between items-end border-b border-[#d4af37]/40 pb-3">
              <div>
                <span className="font-serif text-xl font-bold tracking-widest text-[#022017] block" contentEditable suppressContentEditableWarning>{companyName || 'DABOGems'}</span>
                <span className="text-[9px] uppercase tracking-[0.25em] text-[#8f6f1a] font-semibold">Registro de Trazabilidad Gemológica</span>
              </div>
              <div className="text-right">
                <span className="font-serif text-lg font-bold text-[#043927] tracking-wider" contentEditable suppressContentEditableWarning>REGISTRO N.º {dossier.piedra_id}</span>
              </div>
            </div>
          </div>

          <div className="px-14 flex-1 min-h-0 flex flex-col justify-between py-4">
            <div className="bg-[#022017] text-white p-5 rounded-sm shadow-md border-l-4 border-[#d4af37] flex justify-between items-center shrink-0">
              <div>
                <span className="text-[10px] uppercase tracking-[0.3em] text-[#e6c875] font-semibold block mb-1">Segmentación y Preforma</span>
                <h2 className="font-serif text-3xl tracking-wide font-normal" contentEditable suppressContentEditableWarning>
                  ETAPA 02 | RECORTE Y DESBASTE
                </h2>
              </div>
              <div className="text-right border-l border-[#d4af37]/30 pl-6">
                <span className="text-[10px] uppercase tracking-widest text-gray-300 block">Peso en Desbaste</span>
                <span className="font-serif text-3xl font-bold text-[#e6c875]" contentEditable suppressContentEditableWarning>
                  {desbasteStr}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-12 gap-4 flex-1 min-h-0 my-3">
              <div className="col-span-7 flex flex-col h-full min-h-0">
                <PhotoSlot
                  slotKey="fig2_1"
                  label="Ejecución del Recorte en Disco"
                  hint="Haz clic para insertar la foto principal de la Página 2"
                  photo={photos.fig2_1}
                  onChangePhoto={handlePhotoChange}
                  onResetPhoto={handlePhotoReset}
                  onOpenPicker={setPickerSlotKey}
                />
                <div className="mt-2 flex justify-between items-center text-[10px] text-gray-500 border-t border-gray-200 pt-1.5 shrink-0">
                  <span className="font-semibold text-[#043927] uppercase" contentEditable suppressContentEditableWarning>FIG 2.1 — Intervención de Corte</span>
                  <span contentEditable suppressContentEditableWarning>Separación / Preformado</span>
                </div>
              </div>

              <div className="col-span-5 flex flex-col gap-3 h-full min-h-0">
                <div className="flex-1 flex flex-col min-h-0">
                  <PhotoSlot
                    slotKey="fig2_2"
                    label="Resultado Desbastado"
                    hint="Clic para subir foto superior der. (Pág. 2)"
                    photo={photos.fig2_2}
                    onChangePhoto={handlePhotoChange}
                    onResetPhoto={handlePhotoReset}
                    onOpenPicker={setPickerSlotKey}
                  />
                </div>
                <div className="flex-1 flex flex-col min-h-0">
                  <PhotoSlot
                    slotKey="fig2_3"
                    label="Detalle de Desbaste"
                    hint="Clic para subir foto inferior der. (Pág. 2)"
                    photo={photos.fig2_3}
                    onChangePhoto={handlePhotoChange}
                    onResetPhoto={handlePhotoReset}
                    onOpenPicker={setPickerSlotKey}
                  />
                </div>
                <div className="mt-0.5 flex justify-between items-center text-[10px] text-gray-500 border-t border-gray-200 pt-1.5 shrink-0">
                  <span className="font-semibold text-[#043927] uppercase" contentEditable suppressContentEditableWarning>FIG 2.2 / 2.3 — Preforma Desbastada</span>
                  <span contentEditable suppressContentEditableWarning>{desbasteStr}</span>
                </div>
              </div>
            </div>

            <div className="bg-white border border-gray-200 p-4 rounded-sm shadow-sm shrink-0">
              <span className="text-[9px] uppercase tracking-widest text-[#8f6f1a] font-semibold block mb-1">Registro Técnico de Desbaste</span>
              <p className="text-xs text-gray-700 leading-relaxed" contentEditable suppressContentEditableWarning>
                {dossier.notas?.Desbaste || `Preforma obtenida con peso de ${desbasteStr} bajo plan de corte ${planCorteText}. Responsable técnico: ${dossier.tallador_nombre || 'Maestro Tallador'}.`}
              </p>
            </div>
          </div>

          <div className="px-14 pb-10 shrink-0">
            <div className="border-t border-[#d4af37]/40 pt-3 flex justify-between items-center text-[10px] text-gray-500 uppercase tracking-widest">
              <span contentEditable suppressContentEditableWarning>Esmeraldas, legado colombiano</span>
              <span className="text-[#043927] font-semibold" contentEditable suppressContentEditableWarning>Trazabilidad Fotográfica</span>
              <span>Página 2 de {totalPages}</span>
            </div>
          </div>
        </section>
        )}

        {/* PÁGINA 3: ETAPA 03 (TALLA TERMINADA & RENDIMIENTO) */}
        <section className="a4-page">
          <div className="luxury-border" />
          <div className="pt-11 px-14 shrink-0">
            <div className="flex justify-between items-end border-b border-[#d4af37]/40 pb-3">
              <div>
                <span className="font-serif text-xl font-bold tracking-widest text-[#022017] block" contentEditable suppressContentEditableWarning>{companyName || 'DABOGems'}</span>
                <span className="text-[9px] uppercase tracking-[0.25em] text-[#8f6f1a] font-semibold">Registro de Trazabilidad Gemológica</span>
              </div>
              <div className="text-right">
                <span className="font-serif text-lg font-bold text-[#043927] tracking-wider" contentEditable suppressContentEditableWarning>REGISTRO N.º {dossier.piedra_id}</span>
              </div>
            </div>
          </div>

          <div className="px-14 flex-1 min-h-0 flex flex-col justify-between py-4">
            <div className="bg-[#022017] text-white p-5 rounded-sm shadow-md border-l-4 border-[#d4af37] flex justify-between items-center shrink-0">
              <div>
                <span className="text-[10px] uppercase tracking-[0.3em] text-[#e6c875] font-semibold block mb-1">Facetado Final Pre-Tratamiento</span>
                <h2 className="font-serif text-3xl tracking-wide font-normal" contentEditable suppressContentEditableWarning>
                  ETAPA 03 | TALLA TERMINADA
                </h2>
              </div>
              <div className="text-right border-l border-[#d4af37]/30 pl-6">
                <span className="text-[10px] uppercase tracking-widest text-gray-300 block">Peso Tallado</span>
                <span className="font-serif text-3xl font-bold text-[#e6c875]" contentEditable suppressContentEditableWarning>
                  {talladoStr}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-12 gap-5 my-3 flex-1 min-h-0">
              <div className="col-span-5 flex flex-col h-full min-h-0">
                <PhotoSlot
                  slotKey="fig3_1"
                  label="Talla Terminada"
                  hint="Clic para insertar fotografía de talla terminada"
                  photo={photos.fig3_1}
                  onChangePhoto={handlePhotoChange}
                  onResetPhoto={handlePhotoReset}
                  onOpenPicker={setPickerSlotKey}
                />
                <div className="mt-2 flex justify-between items-center text-[10px] text-gray-500 border-t border-gray-200 pt-1.5 shrink-0">
                  <span className="font-semibold text-[#043927] uppercase" contentEditable suppressContentEditableWarning>FIG 3.1 — {planCorteText}</span>
                  <span contentEditable suppressContentEditableWarning>{talladoStr} (Pre-tratamiento)</span>
                </div>
              </div>

              <div className="col-span-7 flex flex-col justify-between bg-white border border-gray-200 p-5 rounded-sm shadow-sm h-full min-h-0">
                <div>
                  <span className="text-[10px] uppercase tracking-[0.2em] text-[#8f6f1a] font-semibold block">Análisis de Rendimiento Lapidario</span>
                  <h3 className="font-serif text-2xl font-bold text-[#022017] mt-0.5 border-b border-gray-200 pb-2.5" contentEditable suppressContentEditableWarning>
                    EVOLUCIÓN DE PESOS | {dossier.piedra_id}
                  </h3>

                  <div className="mt-3 space-y-2.5">
                    <div className="flex justify-between items-center py-1.5 border-b border-gray-100">
                      <div>
                        <span className="text-xs font-semibold text-gray-800 block" contentEditable suppressContentEditableWarning>1. Cristal Original</span>
                        <span className="text-[10px] text-gray-400" contentEditable suppressContentEditableWarning>Peso inicial de la matriz en estado natural</span>
                      </div>
                      <span className="font-serif text-lg font-bold text-[#022017]" contentEditable suppressContentEditableWarning>{cristalStr}</span>
                    </div>

                    <div className="flex justify-between items-center py-1.5 border-b border-gray-100">
                      <div>
                        <span className="text-xs font-semibold text-gray-800 block" contentEditable suppressContentEditableWarning>2. Desbaste / Preforma</span>
                        <span className="text-[10px] text-gray-400" contentEditable suppressContentEditableWarning>Preforma obtenida tras segmentación y desbaste</span>
                      </div>
                      <span className="font-serif text-lg font-bold text-[#022017]" contentEditable suppressContentEditableWarning>{desbasteStr}</span>
                    </div>

                    <div className="flex justify-between items-center py-2 bg-[#f9f8f6] px-3 border-l-2 border-[#043927]">
                      <div>
                        <span className="text-xs font-bold text-[#022017] block" contentEditable suppressContentEditableWarning>3. Talla Terminada (Antes del tratamiento)</span>
                        <span className="text-[10px] text-gray-500" contentEditable suppressContentEditableWarning>
                          Dimensiones: {dossier.dimensiones?.longitud_mm ?? '—'} × {dossier.dimensiones?.ancho_mm ?? '—'} × {dossier.dimensiones?.profundo_mm ?? '—'} mm
                        </span>
                      </div>
                      <span className="font-serif text-xl font-bold text-[#043927]" contentEditable suppressContentEditableWarning>{talladoStr}</span>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-4 mt-4">
                    <div className="border border-[#d4af37]/50 bg-[#f9f8f6]/60 p-3 rounded-sm">
                      <span className="text-[9px] uppercase tracking-wider text-gray-500 block" contentEditable suppressContentEditableWarning>Rendimiento de Talla</span>
                      <div className="flex items-baseline justify-between mt-1">
                        <span className="font-serif text-2xl font-bold text-[#022017]" contentEditable suppressContentEditableWarning>{rendimientoStr}</span>
                        <span className="text-[10px] font-mono text-gray-500" contentEditable suppressContentEditableWarning>Pérdida: {perdidaStr}</span>
                      </div>
                      <div className="w-full h-1.5 bg-gray-200 rounded-full mt-2 overflow-hidden">
                        <div className="bg-[#064e3b] h-full" style={{ width: `${rendimientoWidth}%` }} />
                      </div>
                    </div>

                    <div className="border border-[#d4af37]/50 bg-[#f9f8f6]/60 p-3 rounded-sm">
                      <span className="text-[9px] uppercase tracking-wider text-gray-500 block" contentEditable suppressContentEditableWarning>Participación en el Cristal</span>
                      <div className="flex items-baseline justify-between mt-1">
                        <span className="font-serif text-2xl font-bold text-[#022017]" contentEditable suppressContentEditableWarning>{participacionStr}</span>
                        <span className="text-[10px] font-mono text-gray-500" contentEditable suppressContentEditableWarning>{talladoStr} / {cristalStr}</span>
                      </div>
                      <div className="w-full h-1.5 bg-gray-200 rounded-full mt-2 overflow-hidden">
                        <div className="bg-[#b5902b] h-full" style={{ width: `${participacionWidth}%` }} />
                      </div>
                    </div>
                  </div>
                </div>

                <div className="mt-3 bg-[#022017]/5 border-l-2 border-[#b5902b] p-3 text-[11px] text-gray-700 space-y-1">
                  <p className="font-semibold text-[#022017] uppercase tracking-wider text-[10px]">Observaciones de Trazabilidad:</p>
                  <ul className="list-disc list-inside space-y-1 text-[10.5px] leading-relaxed" contentEditable suppressContentEditableWarning>
                    <li>Rendimiento neto de talla sobre preforma: <strong>{rendimientoStr}</strong> (merma de talla: <strong>{perdidaStr}</strong>).</li>
                    <li>Participación de esta gema respecto al cristal original ({cristalStr}): <strong>{participacionStr}</strong>.</li>
                  </ul>
                </div>
              </div>
            </div>
          </div>

          <div className="px-14 pb-10 shrink-0">
            <div className="border-t border-[#d4af37]/40 pt-3 flex justify-between items-center text-[10px] text-gray-500 uppercase tracking-widest">
              <span contentEditable suppressContentEditableWarning>Esmeraldas, legado colombiano</span>
              <span className="text-[#043927] font-semibold" contentEditable suppressContentEditableWarning>Trazabilidad Fotográfica</span>
              <span>Página 3 de {totalPages}</span>
            </div>
          </div>
        </section>

        {/* PÁGINA 4 (OPCIONAL): ETAPA 04 (TALLA CON TRATAMIENTO) */}
        {hasTratamiento && (
        <section className="a4-page">
          <div className="luxury-border" />
          <div className="pt-11 px-14 shrink-0">
            <div className="flex justify-between items-end border-b border-[#d4af37]/40 pb-3">
              <div>
                <span className="font-serif text-xl font-bold tracking-widest text-[#022017] block" contentEditable suppressContentEditableWarning>{companyName || 'DABOGems'}</span>
                <span className="text-[9px] uppercase tracking-[0.25em] text-[#8f6f1a] font-semibold">Registro de Trazabilidad Gemológica</span>
              </div>
              <div className="text-right">
                <span className="font-serif text-lg font-bold text-[#043927] tracking-wider" contentEditable suppressContentEditableWarning>REGISTRO N.º {dossier.piedra_id}</span>
              </div>
            </div>
          </div>

          <div className="px-14 flex-1 min-h-0 flex flex-col justify-between py-4">
            <div className="bg-[#022017] text-white p-5 rounded-sm shadow-md border-l-4 border-[#d4af37] flex justify-between items-center shrink-0">
              <div>
                <span className="text-[10px] uppercase tracking-[0.3em] text-[#e6c875] font-semibold block mb-1" contentEditable suppressContentEditableWarning>
                  Piedra Tallada — {tiposTratamientoText}
                </span>
                <h2 className="font-serif text-3xl tracking-wide font-normal" contentEditable suppressContentEditableWarning>
                  ETAPA 04 | TALLA CON TRATAMIENTO
                </h2>
              </div>
              <div className="text-right border-l border-[#d4af37]/30 pl-6">
                <span className="text-[10px] uppercase tracking-widest text-gray-300 block">Peso Pre-Tratamiento</span>
                <span className="font-serif text-3xl font-bold text-[#e6c875]" contentEditable suppressContentEditableWarning>
                  {talladoStr}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-6 my-3 flex-1 min-h-0">
              <div className="flex flex-col h-full min-h-0">
                <PhotoSlot
                  slotKey="fig4_1"
                  label="Tratamiento — Vista 1"
                  hint="Haz clic para insertar fotografía de tratamiento (1)"
                  photo={photos.fig4_1}
                  onChangePhoto={handlePhotoChange}
                  onResetPhoto={handlePhotoReset}
                  onOpenPicker={setPickerSlotKey}
                />
                <div className="mt-2 bg-[#022017] text-white px-3 py-1.5 flex justify-between items-center text-[10px] shrink-0">
                  <span className="font-semibold text-[#e6c875] uppercase tracking-wider" contentEditable suppressContentEditableWarning>FIG 4.1 — Evidencia de Tratamiento</span>
                  <span className="text-gray-300" contentEditable suppressContentEditableWarning>{tiposTratamientoText}</span>
                </div>
              </div>

              <div className="flex flex-col h-full min-h-0">
                <PhotoSlot
                  slotKey="fig4_2"
                  label="Tratamiento — Vista 2"
                  hint="Haz clic para insertar fotografía de tratamiento (2)"
                  photo={photos.fig4_2}
                  onChangePhoto={handlePhotoChange}
                  onResetPhoto={handlePhotoReset}
                  onOpenPicker={setPickerSlotKey}
                />
                <div className="mt-2 bg-[#022017] text-white px-3 py-1.5 flex justify-between items-center text-[10px] shrink-0">
                  <span className="font-semibold text-[#e6c875] uppercase tracking-wider" contentEditable suppressContentEditableWarning>FIG 4.2 — Detalle de Tratamiento</span>
                  <span className="text-gray-300" contentEditable suppressContentEditableWarning>{tiposTratamientoText}</span>
                </div>
              </div>
            </div>

            <div className="bg-white border border-[#d4af37]/50 p-4 rounded-sm shadow-sm shrink-0 space-y-2.5">
              <div className="flex justify-between items-center border-b border-gray-200 pb-2">
                <div>
                  <span className="text-[9px] uppercase tracking-[0.25em] text-[#8f6f1a] font-semibold block">Registro de Tratamiento</span>
                  <h3 className="font-serif text-lg font-bold text-[#022017]" contentEditable suppressContentEditableWarning>
                    DETALLES DEL TRATAMIENTO APLICADO
                  </h3>
                </div>
                <span className="bg-[#043927] text-[#e6c875] text-[9.5px] font-semibold px-3 py-1 uppercase tracking-widest rounded-sm whitespace-nowrap shrink-0" contentEditable suppressContentEditableWarning>
                  {tiposTratamientoText}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="bg-[#f9f8f6] p-2.5 border border-gray-200">
                  <span className="text-[9px] uppercase tracking-wider text-gray-500 block">Último Peso Antes del Tratamiento</span>
                  <span className="text-xs font-bold text-[#022017] mt-1 block" contentEditable suppressContentEditableWarning>{talladoStr}</span>
                </div>
                <div className="bg-[#f9f8f6] p-2.5 border border-[#d4af37]/60">
                  <span className="text-[9px] uppercase tracking-wider text-[#8f6f1a] font-semibold block">Peso Posterior al Tratamiento</span>
                  <span className="text-xs font-bold text-[#022017] mt-1 block" contentEditable suppressContentEditableWarning>{pesoPostTratamientoStr}</span>
                </div>
              </div>
              {dossier.notas_tratamiento && (
                <div className="bg-[#f9f8f6] border-l-2 border-[#d4af37] px-3 py-2 text-[11px] text-gray-700">
                  <span className="text-[9px] uppercase tracking-wider text-[#8f6f1a] font-semibold block">Notas de Tratamiento</span>
                  <p contentEditable suppressContentEditableWarning>{dossier.notas_tratamiento}</p>
                </div>
              )}
            </div>
          </div>

          <div className="px-14 pb-10 shrink-0">
            <div className="border-t border-[#d4af37]/40 pt-3 flex justify-between items-center text-[10px] text-gray-500 uppercase tracking-widest">
              <span contentEditable suppressContentEditableWarning>Esmeraldas, legado colombiano</span>
              <span className="text-[#043927] font-semibold" contentEditable suppressContentEditableWarning>Registro de Trazabilidad</span>
              <span>Página 4 de {totalPages}</span>
            </div>
          </div>
        </section>
        )}

        {/* ÚLTIMA PÁGINA (SIEMPRE PRESENTE): ENTREGA Y CIERRE */}
        <section className="a4-page last-print-page">
          <div className="luxury-border" />
          <div className="pt-11 px-14 shrink-0">
            <div className="flex justify-between items-end border-b border-[#d4af37]/40 pb-3">
              <div>
                <span className="font-serif text-xl font-bold tracking-widest text-[#022017] block" contentEditable suppressContentEditableWarning>{companyName || 'DABOGems'}</span>
                <span className="text-[9px] uppercase tracking-[0.25em] text-[#8f6f1a] font-semibold">Registro de Trazabilidad Gemológica</span>
              </div>
              <div className="text-right">
                <span className="font-serif text-lg font-bold text-[#043927] tracking-wider" contentEditable suppressContentEditableWarning>REGISTRO N.º {dossier.piedra_id}</span>
              </div>
            </div>
          </div>

          <div className="px-14 flex-1 min-h-0 flex flex-col justify-between py-4">
            <div className="bg-[#022017] text-white p-5 rounded-sm shadow-md border-l-4 border-[#d4af37] flex justify-between items-center shrink-0">
              <div>
                <span className="text-[10px] uppercase tracking-[0.3em] text-[#e6c875] font-semibold block mb-1" contentEditable suppressContentEditableWarning>
                  Cierre de Trazabilidad y Evidencia Final
                </span>
                <h2 className="font-serif text-3xl tracking-wide font-normal" contentEditable suppressContentEditableWarning>
                  ENTREGA Y CIERRE
                </h2>
              </div>
              <div className="text-right border-l border-[#d4af37]/30 pl-6">
                <span className="text-[10px] uppercase tracking-widest text-gray-300 block">Peso de Entrega</span>
                <span className="font-serif text-3xl font-bold text-[#e6c875]" contentEditable suppressContentEditableWarning>
                  {entregadoStr}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-12 gap-4 flex-1 min-h-0 my-3">
              <div className={`${isSimplified ? 'col-span-12' : 'col-span-7'} flex flex-col h-full min-h-0`}>
                <PhotoSlot
                  slotKey="fig_entrega_1"
                  label="Vista Frontal (Principal)"
                  hint="Haz clic para insertar fotografía frontal principal"
                  photo={photos.fig_entrega_1}
                  onChangePhoto={handlePhotoChange}
                  onResetPhoto={handlePhotoReset}
                  onOpenPicker={setPickerSlotKey}
                />
                <div className="mt-2 flex justify-between items-center text-[10px] text-gray-500 border-t border-gray-200 pt-1.5 shrink-0">
                  <span className="font-semibold text-[#043927] uppercase" contentEditable suppressContentEditableWarning>FIG FINAL 1 — Vista Frontal (Principal)</span>
                  <span contentEditable suppressContentEditableWarning>{entregadoStr}</span>
                </div>
              </div>

              {!isSimplified && (
              <div className="col-span-5 flex flex-col gap-3 h-full min-h-0">
                <div className="flex-1 flex flex-col min-h-0">
                  <PhotoSlot
                    slotKey="fig_entrega_2"
                    label="Vista Lateral (Cono)"
                    hint="Clic para subir vista lateral (cono)"
                    photo={photos.fig_entrega_2}
                    onChangePhoto={handlePhotoChange}
                    onResetPhoto={handlePhotoReset}
                    onOpenPicker={setPickerSlotKey}
                  />
                </div>
                <div className="flex-1 flex flex-col min-h-0">
                  <PhotoSlot
                    slotKey="fig_entrega_3"
                    label="Vista Posterior (Desde atrás)"
                    hint="Clic para subir vista posterior (desde atrás)"
                    photo={photos.fig_entrega_3}
                    onChangePhoto={handlePhotoChange}
                    onResetPhoto={handlePhotoReset}
                    onOpenPicker={setPickerSlotKey}
                  />
                </div>
                <div className="mt-0.5 flex justify-between items-center text-[10px] text-gray-500 border-t border-gray-200 pt-1.5 shrink-0">
                  <span className="font-semibold text-[#043927] uppercase" contentEditable suppressContentEditableWarning>FIG FINAL 2 / 3 — Cono y Posterior</span>
                  <span contentEditable suppressContentEditableWarning>Gema Terminada</span>
                </div>
              </div>
              )}
            </div>

            {renderClosingSpecs(hasTratamiento)}
          </div>

          <div className="px-14 pb-10 shrink-0">
            <div className="border-t border-[#d4af37]/40 pt-3 flex justify-between items-center text-[10px] text-gray-500 uppercase tracking-widest">
              <span contentEditable suppressContentEditableWarning>Esmeraldas, legado colombiano</span>
              <span className="text-[#043927] font-semibold" contentEditable suppressContentEditableWarning>Entrega y Cierre</span>
              <span>Página {totalPages} de {totalPages}</span>
            </div>
          </div>
        </section>
      </div>

      {/* Modal selector de fotos de la piedra (no-print) */}
      {pickerSlotKey && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Elegir fotografía de la piedra"
          className="no-print fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4 overflow-y-auto"
          onClick={() => setPickerSlotKey(null)}
        >
          <div
            className="bg-[#022017] border border-[#d4af37]/60 rounded-xl max-w-2xl w-full p-5 text-white shadow-2xl space-y-4 max-h-[85vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[#d4af37]/30 pb-3">
              <div>
                <h3 className="text-base font-bold text-[#e6c875]">Elegir fotografía de la piedra</h3>
                <p className="text-xs text-gray-300">Selecciona una foto ya cargada en cualquier etapa de {dossier.piedra_id}</p>
              </div>
              <button
                type="button"
                onClick={() => setPickerSlotKey(null)}
                className="px-3 py-1 bg-white/10 hover:bg-white/20 rounded text-xs font-semibold cursor-pointer"
              >
                Cerrar
              </button>
            </div>

            {stonePhotoGroups.length === 0 ? (
              <p className="text-sm text-gray-300 py-6 text-center">
                No hay fotografías registradas en la piedra todavía. Puedes subir una desde tu dispositivo.
              </p>
            ) : (
              <div className="space-y-4">
                {stonePhotoGroups.map((group) => (
                  <div key={group.stage} className="space-y-2">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-[#e6c875] border-b border-white/10 pb-1">
                      {group.stage}
                    </h4>
                    <div className="grid grid-cols-3 sm:grid-cols-4 gap-3">
                      {group.urls.map((url, idx) => (
                        <button
                          key={`${group.stage}-${url}`}
                          type="button"
                          onClick={() => {
                            handlePhotoChange(pickerSlotKey, {
                              src: url,
                              scale: 1,
                              tx: 0,
                              ty: 0,
                            });
                            setPickerSlotKey(null);
                          }}
                          className="group relative aspect-square rounded border border-[#d4af37]/40 hover:border-[#d4af37] overflow-hidden bg-black cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#d4af37]"
                          aria-label={`${group.stage} ${idx + 1}`}
                        >
                          <img
                            src={url}
                            alt={`${group.stage} ${idx + 1}`}
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                          />
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

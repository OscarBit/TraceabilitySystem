import { useEffect, useState } from 'react';
import { fetchAuth } from '../utils/api';
import { IMAGE_INPUT_ACCEPT, uploadImageFile } from '../utils/imageUpload';
import { useToastStore } from '../store/useToastStore';

const TARGET_ESTADOS = ['Ingreso', 'Tratamiento', 'Desbaste', 'Tallado', 'Entregado'];

function extractSeqFromFilename(filename) {
  const base = String(filename || '').replace(/\.[^.]+$/, '');
  const match = base.match(/(?:^|[-_])(\d{3,4})(?:[-_].*)?$/);
  if (match) return match[1].padStart(3, '0');
  const leading = base.match(/^(\d{1,4})/);
  return leading ? leading[1].padStart(3, '0') : null;
}

function extractSeqFromPiedraId(piedraId) {
  const match = String(piedraId || '').match(/-(\d{3,4})(?:R.*)?$/);
  return match ? match[1].padStart(3, '0') : null;
}

export default function BatchPiedrasGrid({ loteId, piedras = [], onSuccess }) {
  const addToast = useToastStore((s) => s.addToast);

  const [expanded, setExpanded] = useState(false);
  const [filterEstado, setFilterEstado] = useState('Todas');
  const [selectedIds, setSelectedIds] = useState([]);
  const [targetEstado, setTargetEstado] = useState('Tratamiento');
  const [planCorte, setPlanCorte] = useState('');
  const [ubicacionId, setUbicacionId] = useState('');
  const [notas, setNotas] = useState('');
  const [notasTratamiento, setNotasTratamiento] = useState('');
  const [selectedTratamientos, setSelectedTratamientos] = useState([]);
  const [newTratNombre, setNewTratNombre] = useState('');
  const [rowEdits, setRowEdits] = useState({});
  const [procesos, setProcesos] = useState([]);
  const [ubicaciones, setUbicaciones] = useState([]);
  const [tratamientos, setTratamientos] = useState([]);
  const [isUploadingPhotos, setIsUploadingPhotos] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (!expanded) return;
    let active = true;
    (async () => {
      try {
        const [rProc, rUbic, rTrat] = await Promise.all([
          fetchAuth('/procesos/'),
          fetchAuth('/ubicaciones/'),
          fetchAuth('/tratamientos/'),
        ]);
        if (!active) return;
        if (rProc.ok) setProcesos(await rProc.json());
        if (rUbic.ok) setUbicaciones(await rUbic.json());
        if (rTrat.ok) setTratamientos(await rTrat.json());
      } catch (e) {
        console.error(e);
      }
    })();
    return () => {
      active = false;
    };
  }, [expanded]);

  const visiblePiedras = piedras.filter(
    (p) => filterEstado === 'Todas' || p.estado_actual === filterEstado
  );

  const toggleSelect = (id) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const toggleSelectAllVisible = () => {
    const selectable = visiblePiedras
      .filter((p) => p.estado_actual !== 'Entregado')
      .map((p) => p.id);
    const allSelected = selectable.length > 0 && selectable.every((id) => selectedIds.includes(id));
    if (allSelected) {
      setSelectedIds((prev) => prev.filter((id) => !selectable.includes(id)));
    } else {
      setSelectedIds((prev) => Array.from(new Set([...prev, ...selectable])));
    }
  };

  const updateRowField = (piedraId, field, value) => {
    setRowEdits((prev) => ({
      ...prev,
      [piedraId]: {
        ...(prev[piedraId] || {}),
        [field]: value,
      },
    }));
  };

  const handleBulkPhotoUpload = async (e) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length === 0) return;

    setIsUploadingPhotos(true);
    let matchedCount = 0;
    let unmatched = [];

    try {
      const seqMap = new Map();
      for (const p of piedras) {
        const seq = extractSeqFromPiedraId(p.id);
        if (seq) seqMap.set(seq, p.id);
      }

      for (const file of files) {
        const seq = extractSeqFromFilename(file.name);
        const piedraId = seq ? seqMap.get(seq) : null;
        if (!piedraId) {
          unmatched.push(file.name);
          continue;
        }
        const uploadedUrl = await uploadImageFile(file);
        updateRowField(piedraId, 'foto_url', uploadedUrl);
        setSelectedIds((prev) => (prev.includes(piedraId) ? prev : [...prev, piedraId]));
        matchedCount += 1;
      }

      addToast({
        type: matchedCount > 0 ? 'success' : 'warning',
        title: 'Carga masiva de fotos',
        message:
          unmatched.length > 0
            ? `${matchedCount} foto(s) emparejada(s). Sin coincidencia: ${unmatched.slice(0, 5).join(', ')}`
            : `${matchedCount} foto(s) subida(s) y emparejada(s) correctamente.`,
      });
    } catch (err) {
      addToast({
        type: 'error',
        title: 'Error subiendo fotos',
        message: err?.message || 'No se pudieron subir las fotografías.',
      });
    } finally {
      setIsUploadingPhotos(false);
    }
  };

  const handleSubmitBatch = async () => {
    if (selectedIds.length === 0) {
      addToast({
        type: 'warning',
        title: 'Selección requerida',
        message: 'Selecciona al menos una pieza en la grilla.',
      });
      return;
    }

    setIsSaving(true);
    try {
      const items = selectedIds.map((pid) => {
        const edit = rowEdits[pid] || {};
        const item = {
          piedra_id: pid,
          estado: targetEstado,
          ubicacion_id: ubicacionId ? parseInt(ubicacionId, 10) : null,
          plan_corte: planCorte.trim() || null,
          notas: notas.trim() || null,
          foto_url: edit.foto_url || null,
        };
        if (edit.peso_ct !== undefined && edit.peso_ct !== '') {
          item.peso_ct = parseFloat(edit.peso_ct);
        }
        if (targetEstado === 'Tallado') {
          if (edit.longitud_mm !== undefined && edit.longitud_mm !== '') item.longitud_mm = parseFloat(edit.longitud_mm);
          if (edit.ancho_mm !== undefined && edit.ancho_mm !== '') item.ancho_mm = parseFloat(edit.ancho_mm);
          if (edit.profundo_mm !== undefined && edit.profundo_mm !== '') item.profundo_mm = parseFloat(edit.profundo_mm);
        }
        if (targetEstado === 'Tratamiento' || selectedTratamientos.length > 0 || notasTratamiento.trim()) {
          item.requiere_tratamiento = true;
          item.tipos_tratamiento = selectedTratamientos;
          item.notas_tratamiento = notasTratamiento.trim() || null;
        }
        return item;
      });

      const res = await fetchAuth(`/lotes/${loteId}/piedras/batch-estado`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ items }),
      });

      if (res.ok) {
        addToast({
          type: 'success',
          title: 'Actualización en lote completada',
          message: `Se actualizaron ${items.length} pieza(s) a etapa ${targetEstado}.`,
        });
        setSelectedIds([]);
        setRowEdits({});
        if (onSuccess) onSuccess();
      } else {
        const err = await res.json();
        addToast({
          type: 'error',
          title: 'Error en actualización masiva',
          message: err.detail || 'No se pudo actualizar el lote de piezas.',
        });
      }
    } catch (err) {
      addToast({
        type: 'error',
        title: 'Error de conexión',
        message: 'No se pudo conectar con el servidor.',
      });
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="border border-emerald-500/30 rounded-xl bg-emerald-950/10 p-4 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="text-sm font-bold text-emerald-300">
            Gestión Rápida en Grilla / Acciones en Lote ({piedras.length} piezas)
          </h4>
          <p className="text-xs text-gray-400">
            Avanza múltiples piezas de etapa, registra pesos/medidas y carga fotos secuenciales en bloque.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="px-3 py-1.5 bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-bold rounded-lg cursor-pointer"
        >
          {expanded ? 'Ocultar Grilla Masiva' : 'Abrir Grilla / Carga en Lote'}
        </button>
      </div>

      {expanded && (
        <div className="space-y-4 pt-2 border-t border-emerald-500/20">
          {/* Instructivo de nomenclatura */}
          <div className="p-3 rounded-lg bg-blue-950/40 border border-blue-500/40 text-xs text-blue-100 space-y-1">
            <p className="font-bold text-blue-300">Instructivo de nomenclatura para carga masiva de fotos:</p>
            <p>
              Nombra cada archivo con el número secuencial de 3 dígitos de la pieza:{' '}
              <code className="bg-black/40 px-1.5 py-0.5 rounded text-emerald-300">001.jpg</code>,{' '}
              <code className="bg-black/40 px-1.5 py-0.5 rounded text-emerald-300">002.png</code>,{' '}
              <code className="bg-black/40 px-1.5 py-0.5 rounded text-emerald-300">003.webp</code>{' '}
              (o <code className="bg-black/40 px-1.5 py-0.5 rounded text-emerald-300">001_tratamiento.jpg</code>).
              El sistema los emparejará automáticamente con cada pieza del lote (<code className="text-gray-300">...-001</code>, <code className="text-gray-300">...-002</code>, etc.).
            </p>
          </div>

          {/* Controles comunes en lote */}
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
            <div>
              <label className="text-xs text-gray-300 block mb-1">Etapa Destino *</label>
              <select
                value={targetEstado}
                onChange={(e) => setTargetEstado(e.target.value)}
                className="w-full p-2 bg-input border border-border rounded-lg text-xs text-foreground"
              >
                {TARGET_ESTADOS.map((est) => (
                  <option key={est} value={est}>{est}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-xs text-gray-300 block mb-1">Ubicación</label>
              <select
                value={ubicacionId}
                onChange={(e) => setUbicacionId(e.target.value)}
                className="w-full p-2 bg-input border border-border rounded-lg text-xs text-foreground"
              >
                <option value="">-- Sin cambio --</option>
                {ubicaciones.map((u) => (
                  <option key={u.id} value={u.id}>{u.nombre}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-xs text-gray-300 block mb-1">Figura / Plan de Corte</label>
              <input
                type="text"
                list="batch-procesos-list"
                value={planCorte}
                onChange={(e) => setPlanCorte(e.target.value)}
                placeholder="Ej: Esmeralda, Oval..."
                className="w-full p-2 bg-input border border-border rounded-lg text-xs text-foreground"
              />
              <datalist id="batch-procesos-list">
                {procesos.map((p) => (
                  <option key={p.id} value={p.nombre} />
                ))}
              </datalist>
            </div>
            <div>
              <label className="text-xs text-gray-300 block mb-1">Carga Masiva de Fotos</label>
              <label className="block w-full text-center p-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold rounded-lg cursor-pointer">
                {isUploadingPhotos ? 'Subiendo fotos...' : 'Subir Fotos (001, 002...)'}
                <input
                  type="file"
                  multiple
                  accept={IMAGE_INPUT_ACCEPT}
                  onChange={handleBulkPhotoUpload}
                  disabled={isUploadingPhotos}
                  className="hidden"
                />
              </label>
            </div>
          </div>

          {targetEstado === 'Tratamiento' && (
            <div className="p-3 rounded-lg bg-emerald-950/30 border border-emerald-500/30 space-y-2">
              <span className="text-xs font-semibold text-emerald-300 block">
                Tipo de Tratamiento y Nota (se aplicará a las piezas seleccionadas)
              </span>
              <div className="flex flex-wrap gap-2">
                {tratamientos.map((t) => {
                  const checked = selectedTratamientos.includes(t.nombre);
                  return (
                    <label key={t.id} className="flex items-center gap-1.5 text-xs bg-gray-900/60 border border-gray-700 rounded px-2 py-1 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setSelectedTratamientos((prev) =>
                            checked ? prev.filter((x) => x !== t.nombre) : [...prev, t.nombre]
                          )
                        }
                      />
                      <span>{t.nombre}</span>
                    </label>
                  );
                })}
                <div className="flex gap-1">
                  <input
                    type="text"
                    value={newTratNombre}
                    onChange={(e) => setNewTratNombre(e.target.value)}
                    placeholder="Nuevo tratamiento..."
                    className="bg-input border border-border rounded px-2 py-1 text-xs text-foreground"
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      const nombre = newTratNombre.trim();
                      if (!nombre) return;
                      const res = await fetchAuth('/tratamientos/', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ nombre }),
                      });
                      if (res.ok) {
                        const created = await res.json();
                        setTratamientos((prev) =>
                          prev.some((x) => x.nombre === created.nombre) ? prev : [...prev, created]
                        );
                        setSelectedTratamientos((prev) =>
                          prev.includes(created.nombre) ? prev : [...prev, created.nombre]
                        );
                        setNewTratNombre('');
                      }
                    }}
                    className="px-2 py-1 bg-emerald-700 text-white text-xs rounded cursor-pointer"
                  >
                    + Agregar
                  </button>
                </div>
              </div>
              <input
                type="text"
                value={notasTratamiento}
                onChange={(e) => setNotasTratamiento(e.target.value)}
                placeholder="Nota explicando el tratamiento aplicado..."
                className="w-full p-2 bg-input border border-border rounded-lg text-xs text-foreground"
              />
            </div>
          )}

          <div>
            <input
              type="text"
              value={notas}
              onChange={(e) => setNotas(e.target.value)}
              placeholder="Nota general opcional para la etapa seleccionada..."
              className="w-full p-2 bg-input border border-border rounded-lg text-xs text-foreground"
            />
          </div>

          {/* Filtro y Tabla */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs">
              <span className="text-gray-400">Filtrar estado:</span>
              {['Todas', ...TARGET_ESTADOS].map((est) => (
                <button
                  key={est}
                  type="button"
                  onClick={() => setFilterEstado(est)}
                  className={`px-2 py-1 rounded cursor-pointer ${
                    filterEstado === est ? 'bg-blue-600 text-white font-bold' : 'bg-gray-800 text-gray-300'
                  }`}
                >
                  {est}
                </button>
              ))}
            </div>
            <span className="text-xs text-emerald-400 font-semibold">
              {selectedIds.length} seleccionada(s)
            </span>
          </div>

          <div className="max-h-96 overflow-auto border border-gray-700 rounded-lg">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-gray-900 text-gray-300 sticky top-0">
                <tr>
                  <th className="p-2">
                    <input
                      type="checkbox"
                      aria-label="Seleccionar todas visibles"
                      onChange={toggleSelectAllVisible}
                      checked={
                        visiblePiedras.some((p) => p.estado_actual !== 'Entregado') &&
                        visiblePiedras
                          .filter((p) => p.estado_actual !== 'Entregado')
                          .every((p) => selectedIds.includes(p.id))
                      }
                    />
                  </th>
                  <th className="p-2">Pieza</th>
                  <th className="p-2">Estado</th>
                  <th className="p-2">Peso (ct)</th>
                  {targetEstado === 'Tallado' && (
                    <>
                      <th className="p-2">Long (mm)</th>
                      <th className="p-2">Ancho (mm)</th>
                      <th className="p-2">Prof (mm)</th>
                    </>
                  )}
                  <th className="p-2">Foto Emparejada</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-800">
                {visiblePiedras.map((p) => {
                  const edit = rowEdits[p.id] || {};
                  const disabled = p.estado_actual === 'Entregado';
                  return (
                    <tr key={p.id} className="hover:bg-gray-800/40">
                      <td className="p-2">
                        <input
                          type="checkbox"
                          disabled={disabled}
                          checked={selectedIds.includes(p.id)}
                          onChange={() => toggleSelect(p.id)}
                        />
                      </td>
                      <td className="p-2 font-mono font-bold text-blue-300">{p.id}</td>
                      <td className="p-2">{p.estado_actual}</td>
                      <td className="p-2">
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          disabled={disabled}
                          placeholder={p.peso_ct != null ? String(p.peso_ct) : 'Opcional'}
                          value={edit.peso_ct ?? ''}
                          onChange={(e) => updateRowField(p.id, 'peso_ct', e.target.value)}
                          className="w-20 p-1 bg-input border border-gray-700 rounded text-xs"
                        />
                      </td>
                      {targetEstado === 'Tallado' && (
                        <>
                          <td className="p-2">
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              disabled={disabled}
                              value={edit.longitud_mm ?? ''}
                              onChange={(e) => updateRowField(p.id, 'longitud_mm', e.target.value)}
                              className="w-16 p-1 bg-input border border-gray-700 rounded text-xs"
                            />
                          </td>
                          <td className="p-2">
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              disabled={disabled}
                              value={edit.ancho_mm ?? ''}
                              onChange={(e) => updateRowField(p.id, 'ancho_mm', e.target.value)}
                              className="w-16 p-1 bg-input border border-gray-700 rounded text-xs"
                            />
                          </td>
                          <td className="p-2">
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              disabled={disabled}
                              value={edit.profundo_mm ?? ''}
                              onChange={(e) => updateRowField(p.id, 'profundo_mm', e.target.value)}
                              className="w-16 p-1 bg-input border border-gray-700 rounded text-xs"
                            />
                          </td>
                        </>
                      )}
                      <td className="p-2">
                        {edit.foto_url ? (
                          <span className="text-emerald-400 font-semibold">Lista</span>
                        ) : (
                          <span className="text-gray-500">Sin foto nueva</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="flex justify-end">
            <button
              type="button"
              onClick={handleSubmitBatch}
              disabled={isSaving || selectedIds.length === 0}
              className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold rounded-lg cursor-pointer"
            >
              {isSaving ? 'Guardando lote...' : `Aplicar Etapa "${targetEstado}" a ${selectedIds.length} pieza(s)`}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

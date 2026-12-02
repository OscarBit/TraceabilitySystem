import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { fetchAuth } from '../utils/api';
import { useAuthStore } from '../store/useAuthStore';
import CurrencyInput from './CurrencyInput';
import RucomInput from './RucomInput';
import { formatCOP } from '../utils/currency';
import { useToastStore } from '../store/useToastStore';

export default function AdminPanel() {
  const navigate = useNavigate();
  const isAdmin = useAuthStore((state) => state.isAdmin);
  const [tab, setTab] = useState('clientes');
  const [personas, setPersonas] = useState([]);
  const [ordenes, setOrdenes] = useState([]);
  const [lotes, setLotes] = useState([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [editingItem, setEditingItem] = useState(null);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (!editingItem) return;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') setEditingItem(null);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [editingItem]);

  const loadAll = async () => {
    setLoading(true);
    try {
      const [pRes, oRes, lRes] = await Promise.all([
        fetchAuth('/personas/'),
        fetchAuth('/ordenes/'),
        fetchAuth('/lotes/'),
      ]);
      if (pRes.ok) setPersonas(await pRes.json());
      if (oRes.ok) setOrdenes(await oRes.json());
      if (lRes.ok) setLotes(await lRes.json());
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isAdmin) loadAll();
  }, [isAdmin]);

  if (!isAdmin) {
    return (
      <div className="w-full max-w-2xl mx-auto bg-card border border-red-500/40 rounded-2xl p-8 text-center">
        <h2 className="text-xl font-bold text-red-400 mb-2">Acceso Restringido</h2>
        <p className="text-gray-300 mb-4">Este panel es exclusivo para Administradores.</p>
        <button onClick={() => navigate('/')} className="bg-border px-4 py-2 rounded cursor-pointer">Volver</button>
      </div>
    );
  }

  const handleSaveEdit = async (e) => {
    e.preventDefault();
    if (!editingItem) return;
    setIsSaving(true);
    try {
      let res;
      if (editingItem.type === 'persona') {
        res = await fetchAuth(`/personas/${editingItem.data.id}`, {
          method: 'PUT',
          body: JSON.stringify({
            nombre: editingItem.data.nombre,
            tipo_documento: editingItem.data.tipo_documento || null,
            cedula: editingItem.data.cedula || null,
            email: editingItem.data.email || null,
            telefono: editingItem.data.telefono || null,
          }),
        });
      } else if (editingItem.type === 'orden') {
        res = await fetchAuth(`/ordenes/${editingItem.data.id}`, {
          method: 'PUT',
          body: JSON.stringify({
            rucom: editingItem.data.rucom || null,
            valor_por_quilate: editingItem.data.valor_por_quilate !== '' && editingItem.data.valor_por_quilate != null
              ? parseFloat(editingItem.data.valor_por_quilate) : null,
            notas_recepcion: editingItem.data.notas_recepcion || null,
            nota_proceso: editingItem.data.nota_proceso || null,
            nota_figuras: editingItem.data.nota_figuras || null,
          }),
        });
      } else if (editingItem.type === 'lote') {
        res = await fetchAuth(`/lotes/${editingItem.data.id}`, {
          method: 'PUT',
          body: JSON.stringify({
            tipo_piedra: editingItem.data.tipo_piedra,
            calidad: editingItem.data.calidad,
          }),
        });
      }

      if (res && res.ok) {
        setEditingItem(null);
        await loadAll();
      } else if (res) {
        const err = await res.json();
        useToastStore.getState().addToast({
          type: 'error',
          title: 'Error al guardar',
          message: err.detail || 'Error al guardar cambios',
        });
      }
    } catch (err) {
      console.error(err);
      useToastStore.getState().addToast({
        type: 'error',
        title: 'Error de conexión',
        message: 'Error de conexión',
      });
    } finally {
      setIsSaving(false);
    }
  };

  const q = search.trim().toLowerCase();
  const filteredPersonas = personas.filter((p) =>
    `${p.nombre} ${p.rol} ${p.cedula || ''} ${p.email || ''}`.toLowerCase().includes(q)
  );
  const filteredOrdenes = ordenes.filter((o) =>
    `${o.id} ${o.cliente_nombre || ''} ${o.rucom || ''} ${o.estado}`.toLowerCase().includes(q)
  );
  const filteredLotes = lotes.filter((l) =>
    `${l.id} ${l.orden_trabajo_id || ''} ${l.tipo_piedra} ${l.calidad}`.toLowerCase().includes(q)
  );

  return (
    <div className="w-full max-w-6xl mx-auto bg-card rounded-2xl border border-border shadow-2xl p-6 flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h2 className="text-2xl font-bold text-primary flex items-center gap-3">
          <button onClick={() => navigate('/')} className="text-sm px-3 py-1 bg-border rounded hover:bg-gray-700 cursor-pointer">
            Volver
          </button>
          Panel de Administración
        </h2>
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Filtrar por nombre, NIT, OT o Lote..."
          className="bg-input border border-border rounded-lg px-3 py-2 text-sm text-foreground w-72 outline-none focus:border-amber-500"
        />
      </div>

      <div className="flex gap-2 border-b border-gray-700 pb-2">
        {[
          { id: 'clientes', label: `Clientes y Actores (${personas.length})` },
          { id: 'ordenes', label: `Órdenes de Trabajo (${ordenes.length})` },
          { id: 'lotes', label: `Lotes (${lotes.length})` },
        ].map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={`px-4 py-2 rounded-lg text-sm font-bold cursor-pointer transition ${
              tab === t.id ? 'bg-amber-600 text-white' : 'bg-gray-800/60 text-gray-300 hover:bg-gray-700'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="text-center text-gray-400 p-8">Cargando datos administrativos...</div>
      ) : tab === 'clientes' ? (
        <div className="overflow-x-auto border border-gray-700 rounded-xl">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="bg-gray-800/80 text-gray-300 border-b border-gray-700">
                <th className="p-3">Nombre</th>
                <th className="p-3">Rol</th>
                <th className="p-3">NIT / CC</th>
                <th className="p-3">Correo</th>
                <th className="p-3">Teléfono</th>
                <th className="p-3 text-right">Acción</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-700">
              {filteredPersonas.length === 0 ? (
                <tr>
                  <td colSpan={6} className="p-6 text-center text-gray-400">
                    No se encontraron resultados...
                  </td>
                </tr>
              ) : filteredPersonas.map((p) => (
                <tr key={p.id} className="hover:bg-gray-800/30">
                  <td className="p-3 font-semibold text-white">{p.nombre}</td>
                  <td className="p-3 text-gray-300">{p.rol}</td>
                  <td className="p-3 font-mono text-gray-300">{p.tipo_documento ? `${p.tipo_documento} ` : ''}{p.cedula || '-'}</td>
                  <td className="p-3 text-gray-300">{p.email || '-'}</td>
                  <td className="p-3 text-gray-300">{p.telefono || '-'}</td>
                  <td className="p-3 text-right">
                    <button
                      onClick={() => setEditingItem({ type: 'persona', data: { ...p } })}
                      className="bg-blue-600 hover:bg-blue-700 text-white px-3 py-1 rounded text-xs font-bold cursor-pointer"
                    >
                      Editar
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : tab === 'ordenes' ? (
        <div className="overflow-x-auto border border-gray-700 rounded-xl">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="bg-gray-800/80 text-gray-300 border-b border-gray-700">
                <th className="p-3">OT</th>
                <th className="p-3">Cliente</th>
                <th className="p-3">RUCOM</th>
                <th className="p-3">Lotes</th>
                <th className="p-3 text-right">Valor / ct</th>
                <th className="p-3">Estado</th>
                <th className="p-3 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-700">
              {filteredOrdenes.length === 0 ? (
                <tr>
                  <td colSpan={7} className="p-6 text-center text-gray-400">
                    No se encontraron resultados...
                  </td>
                </tr>
              ) : filteredOrdenes.map((o) => (
                <tr key={o.id} className="hover:bg-gray-800/30">
                  <td className="p-3 font-mono font-bold text-emerald-400 cursor-pointer hover:underline" onClick={() => navigate(`/ordenes/${o.id}`)}>{o.id}</td>
                  <td className="p-3 text-white">{o.cliente_nombre || '-'}</td>
                  <td className="p-3 font-mono text-gray-300">{o.rucom || '-'}</td>
                  <td className="p-3 text-gray-300">{o.lotes?.length || 0}</td>
                  <td className="p-3 font-mono text-gray-300 text-right">{formatCOP(o.valor_por_quilate)}</td>
                  <td className="p-3 text-gray-300">{o.estado}</td>
                  <td className="p-3 text-right space-x-2">
                    <button
                      onClick={() => setEditingItem({ type: 'orden', data: { ...o } })}
                      disabled={o.estado === 'Anulada'}
                      className="bg-blue-600 hover:bg-blue-700 disabled:opacity-40 text-white px-3 py-1 rounded text-xs font-bold cursor-pointer"
                    >
                      Editar
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="overflow-x-auto border border-gray-700 rounded-xl">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="bg-gray-800/80 text-gray-300 border-b border-gray-700">
                <th className="p-3">Lote</th>
                <th className="p-3">OT</th>
                <th className="p-3">Material</th>
                <th className="p-3">Calidad</th>
                <th className="p-3">Peso (ct)</th>
                <th className="p-3">Estado</th>
                <th className="p-3 text-right">Acción</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-700">
              {filteredLotes.length === 0 ? (
                <tr>
                  <td colSpan={7} className="p-6 text-center text-gray-400">
                    No se encontraron resultados...
                  </td>
                </tr>
              ) : filteredLotes.map((l) => (
                <tr key={l.id} className="hover:bg-gray-800/30">
                  <td className="p-3 font-mono font-bold text-blue-400 cursor-pointer hover:underline" onClick={() => navigate(`/lotes/${l.id}`)}>{l.id}</td>
                  <td className="p-3 font-mono text-emerald-400">{l.orden_trabajo_id || '-'}</td>
                  <td className="p-3 text-white">{l.tipo_piedra}</td>
                  <td className="p-3 text-gray-300">{(l.calidad || '').replace('_', ' ')}</td>
                  <td className="p-3 font-mono text-gray-300">{l.peso_total_ct}</td>
                  <td className="p-3 text-gray-300">{l.is_active === 0 ? 'Anulado' : 'Activo'}</td>
                  <td className="p-3 text-right">
                    <button
                      onClick={() => setEditingItem({ type: 'lote', data: { ...l } })}
                      disabled={l.is_active === 0}
                      className="bg-blue-600 hover:bg-blue-700 disabled:opacity-40 text-white px-3 py-1 rounded text-xs font-bold cursor-pointer"
                    >
                      Editar
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {editingItem && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 bg-black/80 flex items-center justify-center z-50 p-4"
        >
          <form onSubmit={handleSaveEdit} className="bg-card border border-border rounded-2xl p-6 max-w-lg w-full space-y-4">
            <h3 className="text-xl font-bold text-white">
              Editar {editingItem.type === 'persona' ? 'Actor' : editingItem.type === 'orden' ? editingItem.data.id : editingItem.data.id}
            </h3>

            {editingItem.type === 'persona' && (
              <>
                <div><label className="text-xs text-gray-400">Nombre</label><input type="text" required value={editingItem.data.nombre} onChange={(e) => setEditingItem({ ...editingItem, data: { ...editingItem.data, nombre: e.target.value } })} className="w-full mt-1 p-2 bg-input border border-border rounded" /></div>
                <div className="grid grid-cols-3 gap-2">
                  <div><label className="text-xs text-gray-400">Tipo Doc</label><input type="text" value={editingItem.data.tipo_documento || ''} onChange={(e) => setEditingItem({ ...editingItem, data: { ...editingItem.data, tipo_documento: e.target.value } })} className="w-full mt-1 p-2 bg-input border border-border rounded" /></div>
                  <div className="col-span-2"><label className="text-xs text-gray-400">NIT / Cédula</label><input type="text" value={editingItem.data.cedula || ''} onChange={(e) => setEditingItem({ ...editingItem, data: { ...editingItem.data, cedula: e.target.value } })} className="w-full mt-1 p-2 bg-input border border-border rounded" /></div>
                </div>
                <div><label className="text-xs text-gray-400">Correo</label><input type="email" value={editingItem.data.email || ''} onChange={(e) => setEditingItem({ ...editingItem, data: { ...editingItem.data, email: e.target.value } })} className="w-full mt-1 p-2 bg-input border border-border rounded" /></div>
                <div><label className="text-xs text-gray-400">Teléfono</label><input type="text" value={editingItem.data.telefono || ''} onChange={(e) => setEditingItem({ ...editingItem, data: { ...editingItem.data, telefono: e.target.value } })} className="w-full mt-1 p-2 bg-input border border-border rounded" /></div>
              </>
            )}

            {editingItem.type === 'orden' && (
              <>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="admin-orden-rucom" className="text-xs text-gray-400">RUCOM</label>
                    <RucomInput
                      id="admin-orden-rucom"
                      value={editingItem.data.rucom || ''}
                      onChange={(val) => setEditingItem({ ...editingItem, data: { ...editingItem.data, rucom: val } })}
                      className="mt-1"
                      inputClassName="p-2 bg-input text-foreground"
                    />
                  </div>
                  <div>
                    <label htmlFor="admin-orden-valor-ct" className="text-xs text-gray-400">Valor por Quilate (COP)</label>
                    <CurrencyInput
                      id="admin-orden-valor-ct"
                      value={editingItem.data.valor_por_quilate ?? ''}
                      onChange={(val) => setEditingItem({ ...editingItem, data: { ...editingItem.data, valor_por_quilate: val } })}
                      className="w-full mt-1 p-2 bg-input border border-border rounded"
                    />
                  </div>
                </div>
                <div><label className="text-xs text-gray-400">Notas Recepción</label><textarea rows="2" value={editingItem.data.notas_recepcion || ''} onChange={(e) => setEditingItem({ ...editingItem, data: { ...editingItem.data, notas_recepcion: e.target.value } })} className="w-full mt-1 p-2 bg-input border border-border rounded" /></div>
                <div><label className="text-xs text-gray-400">Nota 1 (Proceso)</label><textarea rows="2" value={editingItem.data.nota_proceso || ''} onChange={(e) => setEditingItem({ ...editingItem, data: { ...editingItem.data, nota_proceso: e.target.value } })} className="w-full mt-1 p-2 bg-input border border-border rounded" /></div>
                <div><label className="text-xs text-gray-400">Nota 2 (Figuras)</label><textarea rows="2" value={editingItem.data.nota_figuras || ''} onChange={(e) => setEditingItem({ ...editingItem, data: { ...editingItem.data, nota_figuras: e.target.value } })} className="w-full mt-1 p-2 bg-input border border-border rounded" /></div>
              </>
            )}

            {editingItem.type === 'lote' && (
              <>
                <div><label className="text-xs text-gray-400">Tipo de Piedra</label><input type="text" required value={editingItem.data.tipo_piedra} onChange={(e) => setEditingItem({ ...editingItem, data: { ...editingItem.data, tipo_piedra: e.target.value } })} className="w-full mt-1 p-2 bg-input border border-border rounded" /></div>
                <div>
                  <label className="text-xs text-gray-400">Calidad (Comerciales pueden ajustarse entre A/B/C)</label>
                  <select value={editingItem.data.calidad} onChange={(e) => setEditingItem({ ...editingItem, data: { ...editingItem.data, calidad: e.target.value } })} className="w-full mt-1 p-2 bg-input border border-border rounded">
                    <option value="Fina">Fina</option>
                    <option value="Comercial_A">Comercial A</option>
                    <option value="Comercial_B">Comercial B</option>
                    <option value="Comercial_C">Comercial C</option>
                  </select>
                </div>
              </>
            )}

            <div className="flex justify-end gap-3 pt-2">
              <button type="button" onClick={() => setEditingItem(null)} className="px-4 py-2 bg-gray-700 rounded-lg text-sm cursor-pointer">Cancelar</button>
              <button type="submit" disabled={isSaving} className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-lg text-sm cursor-pointer">
                {isSaving ? 'Guardando...' : 'Guardar Cambios'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

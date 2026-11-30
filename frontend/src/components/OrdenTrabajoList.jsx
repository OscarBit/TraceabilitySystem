import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { fetchAuth } from '../utils/api';

export default function OrdenTrabajoList() {
  const navigate = useNavigate();
  const [ordenes, setOrdenes] = useState([]);
  const [filtroEstado, setFiltroEstado] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      try {
        const url = filtroEstado ? `/ordenes/?estado=${filtroEstado}` : '/ordenes/';
        const res = await fetchAuth(url);
        if (res.ok) {
          setOrdenes(await res.json());
        }
      } catch (e) {
        console.error(e);
      } finally {
        setLoading(false);
      }
    };
    load();
  }, [filtroEstado]);

  return (
    <div className="w-full max-w-6xl mx-auto bg-card rounded-2xl border border-border shadow-2xl p-6 flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h2 className="text-2xl font-bold text-primary flex items-center gap-3">
          <button onClick={() => navigate('/')} className="text-sm px-3 py-1 bg-border rounded hover:bg-gray-700 transition cursor-pointer">
            Volver
          </button>
          Órdenes de Trabajo
        </h2>
        <div className="flex items-center gap-3">
          <select
            value={filtroEstado}
            onChange={(e) => setFiltroEstado(e.target.value)}
            className="bg-input border border-border text-foreground text-sm rounded-lg p-2 outline-none"
          >
            <option value="">Todos los estados</option>
            <option value="Abierta">Abiertas</option>
            <option value="Entregada">Entregadas</option>
            <option value="Anulada">Anuladas</option>
          </select>
          <button
            onClick={() => navigate('/recepcion')}
            className="bg-blue-600 hover:bg-blue-700 text-white font-bold px-4 py-2 rounded-lg text-sm cursor-pointer"
          >
            + Nueva OT / Recepción
          </button>
        </div>
      </div>

      {loading ? (
        <div className="text-center text-gray-400 p-8">Cargando órdenes de trabajo...</div>
      ) : ordenes.length === 0 ? (
        <div className="text-center text-gray-400 p-8 border border-dashed border-gray-700 rounded-xl">
          No hay órdenes de trabajo registradas.
        </div>
      ) : (
        <div className="overflow-x-auto border border-gray-700 rounded-xl">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="bg-gray-800/80 text-gray-300 border-b border-gray-700">
                <th className="p-3 font-semibold">Orden (OT)</th>
                <th className="p-3 font-semibold">Lote / Trazabilidad</th>
                <th className="p-3 font-semibold">Cliente</th>
                <th className="p-3 font-semibold">Material / Calidad</th>
                <th className="p-3 font-semibold">Recibido</th>
                <th className="p-3 font-semibold">Entregado</th>
                <th className="p-3 font-semibold">Estado</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-700">
              {ordenes.map((ot) => (
                <tr key={ot.id} className="hover:bg-gray-800/30 transition-colors">
                  <td className="p-3">
                    <button
                      onClick={() => navigate(`/ordenes/${ot.id}`)}
                      className="text-emerald-400 hover:underline font-mono font-bold cursor-pointer"
                    >
                      {ot.id}
                    </button>
                  </td>
                  <td className="p-3">
                    <button
                      onClick={() => navigate(`/lotes/${ot.lote_id}`)}
                      className="text-blue-400 hover:underline font-mono cursor-pointer"
                    >
                      {ot.lote_id}
                    </button>
                  </td>
                  <td className="p-3 text-gray-200">{ot.cliente_nombre || `Cliente #${ot.lote_id}`}</td>
                  <td className="p-3 text-gray-300">
                    {ot.tipo_piedra || 'Esmeralda'} · {(ot.calidad || 'Fina').replace('_', ' ')}
                  </td>
                  <td className="p-3 text-gray-300">
                    {ot.quilates_recibidos} ct / {ot.piedras_recibidas} p.
                  </td>
                  <td className="p-3 text-gray-300">
                    {ot.quilates_entregados != null ? `${ot.quilates_entregados} ct / ${ot.piedras_entregadas} p.` : '-'}
                  </td>
                  <td className="p-3">
                    <span className={`px-2 py-1 rounded text-xs font-semibold ${
                      ot.estado === 'Entregada' ? 'bg-emerald-900/50 text-emerald-400' :
                      ot.estado === 'Anulada' ? 'bg-red-900/50 text-red-400' :
                      'bg-yellow-900/50 text-yellow-400'
                    }`}>
                      {ot.estado}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

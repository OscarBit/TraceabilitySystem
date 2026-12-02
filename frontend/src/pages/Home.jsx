import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuthStore } from '../store/useAuthStore';

export default function Home() {
  const navigate = useNavigate();
  const isAdmin = useAuthStore((state) => state.isAdmin);
  const user = useAuthStore((state) => state.user);
  const canManageDesk = isAdmin || ['Administrador', 'Operador'].includes(user?.rol);
  const [piedraIdInput, setPiedraIdInput] = useState('');
  const [loteIdInput, setLoteIdInput] = useState('');
  const [ordenIdInput, setOrdenIdInput] = useState('');

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-8 w-full max-w-5xl print:hidden">
      <div className="p-8 rounded-2xl bg-card border border-border shadow-2xl hover:border-blue-500/50 transition-all duration-300 group flex flex-col justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold mb-3 text-primary group-hover:text-blue-400 transition-colors">
            Órdenes de Trabajo y Recepción
          </h2>
          <p className="text-gray-400 leading-relaxed">
            Abre una nueva Orden de Trabajo, asocia uno o más lotes (Fina o Comercial A/B/C), gestiona entregas y genera reportes contables.
          </p>
        </div>
        <div className="flex flex-wrap gap-3 pt-2">
          {canManageDesk && (
            <button
              onClick={() => navigate('/recepcion')}
              className="bg-blue-600 hover:bg-blue-700 text-white font-bold px-4 py-2 rounded-lg transition cursor-pointer"
            >
              + Nueva OT / Recepción
            </button>
          )}
          <button
            onClick={() => navigate('/ordenes')}
            className="bg-emerald-600/20 hover:bg-emerald-600 text-emerald-400 hover:text-white font-bold px-4 py-2 rounded-lg transition cursor-pointer"
          >
            Ver Órdenes de Trabajo
          </button>
        </div>
      </div>

      <div className="p-8 rounded-2xl bg-card border border-border shadow-2xl hover:border-emerald-500/50 transition-all duration-300 group">
        <h2 className="text-2xl font-bold mb-4 text-primary group-hover:text-emerald-400 transition-colors">
          Buscador de Trazabilidad y OTs
        </h2>
        <p className="text-gray-400 leading-relaxed mb-4">
          Consulta directamente por código de Orden de Trabajo, Lote o Piedra individual.
        </p>
        <div className="flex flex-col gap-3">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (ordenIdInput.trim()) navigate(`/ordenes/${ordenIdInput.trim()}`);
            }}
            className="flex gap-2"
          >
            <input
              type="text"
              value={ordenIdInput}
              onChange={(e) => setOrdenIdInput(e.target.value)}
              placeholder="ID Orden de Trabajo (ej. OT-2026-001)"
              className="flex-1 bg-input border border-border rounded-lg p-2 outline-none focus:border-emerald-500 transition text-foreground"
            />
            <button
              type="submit"
              disabled={!ordenIdInput.trim()}
              className="bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white font-bold px-4 rounded-lg transition cursor-pointer"
            >
              Buscar OT
            </button>
          </form>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (loteIdInput.trim()) navigate(`/lotes/${loteIdInput.trim()}`);
            }}
            className="flex gap-2 border-t border-gray-700 pt-3"
          >
            <input
              type="text"
              value={loteIdInput}
              onChange={(e) => setLoteIdInput(e.target.value)}
              placeholder="ID del Lote (ej. TRZ-2026-001)"
              className="flex-1 bg-input border border-border rounded-lg p-2 outline-none focus:border-emerald-500 transition text-foreground"
            />
            <button
              type="submit"
              disabled={!loteIdInput.trim()}
              className="bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-bold px-4 rounded-lg transition cursor-pointer"
            >
              Buscar Lote
            </button>
          </form>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (piedraIdInput.trim()) navigate(`/trazabilidad/${piedraIdInput.trim()}`);
            }}
            className="flex gap-2 border-t border-gray-700 pt-3"
          >
            <input
              type="text"
              value={piedraIdInput}
              onChange={(e) => setPiedraIdInput(e.target.value)}
              placeholder="ID de la Piedra (ej. TRZ-2026-001-001)"
              className="flex-1 bg-input border border-border rounded-lg p-2 outline-none focus:border-emerald-500 transition text-foreground"
            />
            <button
              type="submit"
              disabled={!piedraIdInput.trim()}
              className="bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-bold px-4 rounded-lg transition cursor-pointer"
            >
              Buscar Piedra
            </button>
          </form>
        </div>
      </div>

      {isAdmin && (
        <div
          onClick={() => navigate('/admin')}
          className="p-8 rounded-2xl bg-card border border-border shadow-2xl hover:border-amber-500/50 transition-all duration-300 group cursor-pointer flex flex-col items-center text-center"
        >
          <h2 className="text-2xl font-bold mb-2 text-primary group-hover:text-amber-400 transition-colors">
            Panel de Administración
          </h2>
          <p className="text-gray-400 leading-relaxed">
            Editar información de Clientes, Órdenes de Trabajo (RUCOM, tarifas, notas) y Lotes registrados.
          </p>
        </div>
      )}

      <div
        onClick={() => navigate('/dashboard')}
        className={`${isAdmin ? '' : 'md:col-span-2'} p-8 rounded-2xl bg-card border border-border shadow-2xl hover:border-purple-500/50 transition-all duration-300 group cursor-pointer flex flex-col items-center text-center`}
      >
        <h2 className="text-2xl font-bold mb-2 text-primary group-hover:text-purple-400 transition-colors">
          Dashboard de Operaciones
        </h2>
        <p className="text-gray-400 leading-relaxed">
          Ver estadísticas, métricas, y supervisar el volumen general de procesamiento de la planta.
        </p>
      </div>
    </div>
  );
}

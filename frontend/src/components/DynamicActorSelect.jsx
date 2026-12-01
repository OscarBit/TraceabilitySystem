import React, { useState, useEffect } from 'react';
import { fetchAuth } from '../utils/api';
import { PlusCircle, CheckCircle2, XCircle, X } from 'lucide-react';
import { useToastStore } from '../store/useToastStore';

export default function DynamicActorSelect({ label, role, onSelect, value, onIsCreatingChange }) {
  const [actors, setActors] = useState([]);
  const [isCreating, setIsCreating] = useState(false);
  const [newActorName, setNewActorName] = useState('');
  const [newTipoDoc, setNewTipoDoc] = useState(role === 'Cliente' ? 'NIT' : 'CC');
  const [newCedula, setNewCedula] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newTelefono, setNewTelefono] = useState('');
  const [loading, setLoading] = useState(false);
  const [successMsg, setSuccessMsg] = useState(false);

  useEffect(() => {
    if (onIsCreatingChange) {
      onIsCreatingChange(isCreating);
    }
  }, [isCreating, onIsCreatingChange]);

  useEffect(() => {
    if (!isCreating) return;
    const handleEsc = (e) => {
      if (e.key === 'Escape') {
        setIsCreating(false);
        onSelect('');
      }
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [isCreating, onSelect]);

  useEffect(() => {
    const fetchActors = async () => {
      try {
        const res = await fetchAuth(`/personas/rol/${role}`);
        if (res.ok) {
          const data = await res.json();
          setActors(data);
        }
      } catch (error) {
        console.error("Error fetching actors", error);
      }
    };
    fetchActors();
  }, [role]);

  const handleSelectChange = (e) => {
    const selectedVal = e.target.value;
    if (selectedVal === 'NEW') {
      setIsCreating(true);
    } else {
      onSelect(selectedVal);
    }
  };

  const handleCreate = async () => {
    if (!newActorName.trim()) return;
    if (role === 'Portador' && !newCedula.trim()) {
      useToastStore.getState().addToast({
        type: 'warning',
        title: 'Cédula requerida',
        message: 'La Cédula (CC) es obligatoria para el Responsable de Entrega / Retiro',
      });
      return;
    }
    setLoading(true);
    try {
      const res = await fetchAuth('/personas/', {
        method: 'POST',
        body: JSON.stringify({
          nombre: newActorName.trim(),
          rol: role,
          tipo_documento: role === 'Portador' ? 'CC' : (newTipoDoc || null),
          cedula: newCedula.trim() || null,
          email: newEmail.trim() || null,
          telefono: newTelefono.trim() || null,
        })
      });
      if (res.ok) {
        const newActor = await res.json();
        setActors([...actors, newActor]);
        onSelect(newActor.id.toString());
        setIsCreating(false);
        setNewActorName('');
        setNewCedula('');
        setNewEmail('');
        setNewTelefono('');
        
        // Show success briefly
        setSuccessMsg(true);
        setTimeout(() => setSuccessMsg(false), 2000);
      } else {
        const err = await res.json().catch(() => ({}));
        useToastStore.getState().addToast({
          type: 'error',
          title: 'Error',
          message: err.detail || 'Error al crear ' + label,
        });
      }
    } catch (error) {
      console.error("Error creating actor", error);
    } finally {
      setLoading(false);
    }
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      handleCreate();
    }
  };

  return (
    <div className="flex flex-col gap-2 w-full">
      <label className="text-sm font-semibold text-gray-300 flex justify-between">
        {label}
        {successMsg && <span className="text-emerald-400 text-xs">¡Guardado con éxito!</span>}
      </label>
      
      <select 
        className={`bg-input border text-foreground text-sm rounded-lg focus:ring-blue-500 block w-full p-2.5 outline-none transition-all ${!value ? 'border-red-500/50' : 'border-border focus:border-blue-500'}`}
        value={value || ''}
        onChange={handleSelectChange}
      >
        <option value="" disabled>Seleccione {label}</option>
        {actors.map(actor => (
          <option key={actor.id} value={actor.id}>
            {actor.nombre}{actor.cedula ? ` (CC/NIT: ${actor.cedula})` : ''}
          </option>
        ))}
        <option value="NEW" className="text-emerald-400 font-bold bg-background">+ Nuevo {label}...</option>
      </select>

      {/* MODAL OVERLAY FOR CREATION */}
      {isCreating && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
        >
          <div className="bg-card border border-border rounded-2xl p-6 w-full max-w-md shadow-2xl relative animate-in fade-in zoom-in-95 duration-200">
            <button 
              onClick={() => { setIsCreating(false); onSelect(''); }}
              className="absolute top-4 right-4 text-gray-400 hover:text-white transition-colors cursor-pointer"
            >
              <X size={24} />
            </button>
            
            <h3 className="text-xl font-bold text-primary mb-4 flex items-center gap-2">
              <PlusCircle className="text-emerald-500" />
              Crear Nuevo {label}
            </h3>
            
            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-300 mb-1">Nombre Completo / Razón Social</label>
                <input 
                  type="text" 
                  className="bg-input border border-border text-foreground rounded-lg focus:ring-emerald-500 focus:border-emerald-500 block w-full p-3 outline-none transition-all"
                  placeholder={`Ej: Juan Pérez o Empresa SAS`}
                  value={newActorName}
                  onChange={(e) => setNewActorName(e.target.value)}
                  onKeyDown={handleKeyDown}
                  autoFocus
                />
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-xs font-medium text-gray-400 mb-1">Tipo Doc.</label>
                  <select
                    value={role === 'Portador' ? 'CC' : newTipoDoc}
                    disabled={role === 'Portador'}
                    onChange={(e) => setNewTipoDoc(e.target.value)}
                    className="bg-input border border-border text-foreground rounded-lg p-2.5 w-full text-sm outline-none disabled:opacity-70"
                  >
                    <option value="NIT">NIT</option>
                    <option value="CC">CC</option>
                    <option value="CE">CE</option>
                  </select>
                </div>
                <div className="col-span-2">
                  <label className="block text-xs font-medium text-gray-400 mb-1">
                    {role === 'Portador' ? 'Cédula (CC) * Obligatoria' : 'NIT / Cédula'}
                  </label>
                  <input
                    type="text"
                    required={role === 'Portador'}
                    placeholder="Ej: 1010202030"
                    value={newCedula}
                    onChange={(e) => setNewCedula(e.target.value)}
                    className="bg-input border border-border text-foreground rounded-lg p-2.5 w-full text-sm outline-none"
                  />
                </div>
              </div>

              {role === 'Portador' && (
                <div>
                  <label className="block text-xs font-medium text-gray-400 mb-1">Teléfono (Opcional)</label>
                  <input
                    type="text"
                    placeholder="Ej: 3001234567"
                    value={newTelefono}
                    onChange={(e) => setNewTelefono(e.target.value)}
                    className="bg-input border border-border text-foreground rounded-lg p-2.5 w-full text-sm outline-none"
                  />
                </div>
              )}

              {role === 'Cliente' && (
                <div>
                  <label className="block text-xs font-medium text-gray-400 mb-1">Correo Facturación (Opcional)</label>
                  <input
                    type="email"
                    placeholder="facturacion@empresa.com"
                    value={newEmail}
                    onChange={(e) => setNewEmail(e.target.value)}
                    className="bg-input border border-border text-foreground rounded-lg p-2.5 w-full text-sm outline-none"
                  />
                </div>
              )}
              
              <div className="flex justify-end gap-3 pt-2">
                <button 
                  type="button"
                  onClick={() => { setIsCreating(false); onSelect(''); }}
                  className="px-4 py-2 bg-transparent text-gray-300 hover:bg-gray-800 rounded-lg transition-colors cursor-pointer"
                >
                  Cancelar
                </button>
                <button 
                  type="button"
                  onClick={handleCreate}
                  disabled={loading || !newActorName.trim()}
                  className="px-6 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed text-white font-bold rounded-lg transition-colors shadow-lg shadow-emerald-500/20 cursor-pointer"
                >
                  {loading ? 'Guardando...' : 'Guardar y Seleccionar'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

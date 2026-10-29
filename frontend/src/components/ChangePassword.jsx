import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { KeyRound, ArrowLeft, CheckCircle2 } from 'lucide-react';
import { fetchAuth } from '../utils/api';

export default function ChangePassword() {
  const navigate = useNavigate();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [success, setSuccess] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (newPassword.trim().length < 6) {
      setError('La nueva contraseña debe tener al menos 6 caracteres.');
      return;
    }

    if (newPassword !== confirmPassword) {
      setError('Las contraseñas nuevas no coinciden.');
      return;
    }

    if (currentPassword === newPassword) {
      setError('La nueva contraseña debe ser diferente a la contraseña actual.');
      return;
    }

    setIsLoading(true);
    try {
      const response = await fetchAuth('/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({
          current_password: currentPassword,
          new_password: newPassword,
        }),
      });

      if (response.ok) {
        setSuccess(true);
        setCurrentPassword('');
        setNewPassword('');
        setConfirmPassword('');
        setTimeout(() => {
          navigate('/');
        }, 2000);
      } else {
        const errorData = await response.json().catch(() => ({}));
        setError(errorData.detail || 'Error al actualizar la contraseña.');
      }
    } catch (err) {
      setError('Error de conexión con el servidor.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="w-full max-w-md bg-card rounded-2xl shadow-2xl border border-border p-8 flex flex-col gap-6 mx-auto mt-10 relative">
      <div className="flex flex-col items-center text-center">
        <div className="p-3 bg-emerald-500/10 rounded-full border border-emerald-500/30 mb-3">
          <KeyRound className="text-emerald-400" size={28} />
        </div>
        <h2 className="text-2xl font-bold text-primary mb-1">Cambiar Contraseña</h2>
        <p className="text-sm text-gray-400">Actualiza las credenciales de seguridad de tu cuenta</p>
      </div>

      {success ? (
        <div className="bg-emerald-900/30 border border-emerald-500/50 text-emerald-400 p-4 rounded-xl flex flex-col items-center gap-2 text-center">
          <CheckCircle2 size={28} />
          <span className="font-semibold">¡Contraseña actualizada exitosamente!</span>
          <span className="text-xs text-emerald-300/80">Redirigiendo al panel principal...</span>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          {error && (
            <div className="bg-red-900/30 border border-red-500/50 text-red-400 p-3 rounded-lg text-sm text-center">
              {error}
            </div>
          )}

          <div>
            <label htmlFor="current-password" className="text-sm font-semibold text-gray-300 block mb-1">
              Contraseña Actual
            </label>
            <input
              id="current-password"
              type="password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              required
              className="w-full bg-input border border-border rounded-lg p-3 text-foreground focus:border-emerald-500 outline-none transition"
              placeholder="Ingresa tu contraseña actual"
            />
          </div>

          <div>
            <label htmlFor="new-password" className="text-sm font-semibold text-gray-300 block mb-1">
              Nueva Contraseña
            </label>
            <input
              id="new-password"
              type="password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              required
              minLength={6}
              className="w-full bg-input border border-border rounded-lg p-3 text-foreground focus:border-emerald-500 outline-none transition"
              placeholder="Mínimo 6 caracteres"
            />
          </div>

          <div>
            <label htmlFor="confirm-password" className="text-sm font-semibold text-gray-300 block mb-1">
              Confirmar Nueva Contraseña
            </label>
            <input
              id="confirm-password"
              type="password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              required
              minLength={6}
              className="w-full bg-input border border-border rounded-lg p-3 text-foreground focus:border-emerald-500 outline-none transition"
              placeholder="Repite la nueva contraseña"
            />
          </div>

          <button
            type="submit"
            disabled={isLoading}
            className="w-full py-3 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-bold rounded-lg mt-2 transition cursor-pointer shadow-lg shadow-emerald-500/20"
          >
            {isLoading ? 'Actualizando...' : 'Guardar Nueva Contraseña'}
          </button>
        </form>
      )}

      <div className="text-center border-t border-gray-700 pt-4">
        <button
          type="button"
          onClick={() => navigate('/')}
          className="inline-flex items-center gap-2 text-sm text-gray-400 hover:text-white transition cursor-pointer"
        >
          <ArrowLeft size={16} />
          Volver al Inicio
        </button>
      </div>
    </div>
  );
}


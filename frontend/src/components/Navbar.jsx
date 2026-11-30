import React from 'react';
import { useNavigate } from 'react-router-dom';
import { LogOut, UserCircle, KeyRound } from 'lucide-react';
import { useAuthStore } from '../store/useAuthStore';

export default function Navbar() {
  const navigate = useNavigate();
  const { user, logout } = useAuthStore();

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  const handleSwitchUser = () => {
    logout();
    navigate('/login');
  };

  return (
    <nav className="w-full bg-card border-b border-border shadow-md px-6 py-4 flex justify-between items-center fixed top-0 z-50 print:hidden">
      <div className="flex items-center gap-3 cursor-pointer" onClick={() => navigate('/')}>
        <img src="/logo.svg" alt="Sistema de Trazabilidad Logo" className="h-9 w-9 object-contain" />
        <span className="text-xl font-bold text-emerald-500 tracking-wider">Sistema de Trazabilidad</span>
      </div>
      
      <div className="flex items-center gap-6">
        {user ? (
          <>
            <div className="flex items-center gap-2 bg-gray-800/50 px-4 py-2 rounded-full border border-gray-700">
              <UserCircle className="text-gray-400" size={20} />
              <div className="flex flex-col">
                <span className="text-sm font-bold text-white leading-tight">{user.username}</span>
                <span className="text-xs text-emerald-400 leading-tight">{user.rol}</span>
              </div>
            </div>
            
            <div className="flex items-center gap-3">
              {user.rol === 'Administrador' && (
                <>
                  <button
                    onClick={() => navigate('/admin')}
                    className="text-sm bg-amber-600/20 text-amber-400 hover:bg-amber-600 hover:text-white px-3 py-1.5 rounded-lg transition-all cursor-pointer"
                  >
                    Panel Admin
                  </button>
                  <button 
                    onClick={() => navigate('/register')}
                    className="text-sm bg-blue-600/20 text-blue-400 hover:bg-blue-600 hover:text-white px-3 py-1.5 rounded-lg transition-all cursor-pointer"
                  >
                    + Crear Usuario
                  </button>
                </>
              )}

              <button 
                onClick={() => navigate('/change-password')}
                className="flex items-center gap-1.5 text-sm bg-emerald-600/20 text-emerald-400 hover:bg-emerald-600 hover:text-white px-3 py-1.5 rounded-lg transition-all cursor-pointer"
              >
                <KeyRound size={15} />
                Cambiar Contraseña
              </button>

              <button 
                onClick={handleSwitchUser}
                className="text-sm text-gray-300 hover:text-white transition-colors cursor-pointer"
              >
                Cambiar Usuario
              </button>
              
              <button 
                onClick={handleLogout}
                className="flex items-center gap-2 text-sm bg-red-600/20 text-red-400 hover:bg-red-600 hover:text-white px-4 py-2 rounded-lg transition-all cursor-pointer"
              >
                <LogOut size={16} />
                Salir
              </button>
            </div>
          </>
        ) : (
          <button 
            onClick={() => navigate('/login')}
            className="flex items-center gap-2 text-sm bg-emerald-600/20 text-emerald-400 hover:bg-emerald-600 hover:text-white px-6 py-2 rounded-lg transition-all cursor-pointer"
          >
            Iniciar Sesión
          </button>
        )}
      </div>
    </nav>
  );
}

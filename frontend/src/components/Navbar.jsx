import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { LogOut, UserCircle, KeyRound, Menu, X } from 'lucide-react';
import { useAuthStore } from '../store/useAuthStore';

export default function Navbar() {
  const navigate = useNavigate();
  const { user, isAdmin, logout } = useAuthStore();
  const [menuOpen, setMenuOpen] = useState(false);
  const canManageDesk = isAdmin || ['Administrador', 'Operador'].includes(user?.rol);

  const navigateAndClose = (path) => {
    setMenuOpen(false);
    navigate(path);
  };

  const handleLogout = () => {
    setMenuOpen(false);
    logout();
    navigate('/login');
  };

  return (
    <nav className="w-full bg-card border-b border-border shadow-md px-6 py-4 fixed top-0 z-50 print:hidden">
      <div className="flex justify-between items-center">
        <div className="flex items-center gap-3 cursor-pointer" onClick={() => navigateAndClose('/')}>
          <img src="/logo.svg" alt="Sistema de Trazabilidad Logo" className="h-9 w-9 object-contain" />
          <span className="text-xl font-bold text-emerald-500 tracking-wider">Sistema de Trazabilidad</span>
        </div>

        {/* Desktop navigation */}
        <div className="hidden md:flex items-center gap-4">
          {user ? (
            <>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => navigateAndClose('/')}
                  className="text-sm text-gray-300 hover:text-white hover:bg-gray-800 px-3 py-1.5 rounded-lg transition-all cursor-pointer"
                >
                  Inicio
                </button>
                <button
                  onClick={() => navigateAndClose('/ordenes')}
                  className="text-sm text-gray-300 hover:text-white hover:bg-gray-800 px-3 py-1.5 rounded-lg transition-all cursor-pointer"
                >
                  Órdenes
                </button>
                {canManageDesk && (
                  <button
                    onClick={() => navigateAndClose('/recepcion')}
                    className="text-sm text-gray-300 hover:text-white hover:bg-gray-800 px-3 py-1.5 rounded-lg transition-all cursor-pointer"
                  >
                    Nueva OT
                  </button>
                )}
              </div>

              <div className="flex items-center gap-2 bg-gray-800/50 px-4 py-2 rounded-full border border-gray-700">
                <UserCircle className="text-gray-400" size={20} />
                <div className="flex flex-col">
                  <span className="text-sm font-bold text-white leading-tight">{user.username}</span>
                  <span className="text-xs text-emerald-400 leading-tight">{user.rol}</span>
                </div>
              </div>

              <div className="flex items-center gap-2">
                {user.rol === 'Administrador' && (
                  <>
                    <button
                      onClick={() => navigateAndClose('/admin')}
                      className="text-sm bg-amber-600/20 text-amber-400 hover:bg-amber-600 hover:text-white px-3 py-1.5 rounded-lg transition-all cursor-pointer"
                    >
                      Panel Admin
                    </button>
                    <button
                      onClick={() => navigateAndClose('/register')}
                      className="text-sm bg-blue-600/20 text-blue-400 hover:bg-blue-600 hover:text-white px-3 py-1.5 rounded-lg transition-all cursor-pointer"
                    >
                      + Crear Usuario
                    </button>
                  </>
                )}

                <button
                  onClick={() => navigateAndClose('/change-password')}
                  className="flex items-center gap-1.5 text-sm bg-emerald-600/20 text-emerald-400 hover:bg-emerald-600 hover:text-white px-3 py-1.5 rounded-lg transition-all cursor-pointer"
                >
                  <KeyRound size={15} />
                  Cambiar Contraseña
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
              onClick={() => navigateAndClose('/login')}
              className="flex items-center gap-2 text-sm bg-emerald-600/20 text-emerald-400 hover:bg-emerald-600 hover:text-white px-6 py-2 rounded-lg transition-all cursor-pointer"
            >
              Iniciar Sesión
            </button>
          )}
        </div>

        {/* Mobile menu button */}
        <button
          type="button"
          onClick={() => setMenuOpen((prev) => !prev)}
          aria-label="Abrir menú"
          aria-expanded={menuOpen}
          className="md:hidden p-2 rounded-lg text-gray-300 hover:text-white hover:bg-gray-800 transition-colors cursor-pointer"
        >
          {menuOpen ? <X size={24} /> : <Menu size={24} />}
        </button>
      </div>

      {/* Mobile collapsible panel */}
      {menuOpen && (
        <div className="md:hidden mt-4 pt-4 border-t border-gray-800 flex flex-col gap-2">
          {user ? (
            <>
              <div className="flex items-center gap-2 bg-gray-800/50 px-4 py-2 rounded-lg border border-gray-700 mb-2">
                <UserCircle className="text-gray-400" size={20} />
                <div className="flex flex-col">
                  <span className="text-sm font-bold text-white leading-tight">{user.username}</span>
                  <span className="text-xs text-emerald-400 leading-tight">{user.rol}</span>
                </div>
              </div>

              <button
                onClick={() => navigateAndClose('/')}
                className="text-left text-sm text-gray-200 hover:bg-gray-800 px-3 py-2 rounded-lg transition-all cursor-pointer"
              >
                Inicio
              </button>
              <button
                onClick={() => navigateAndClose('/ordenes')}
                className="text-left text-sm text-gray-200 hover:bg-gray-800 px-3 py-2 rounded-lg transition-all cursor-pointer"
              >
                Órdenes
              </button>
              {canManageDesk && (
                <button
                  onClick={() => navigateAndClose('/recepcion')}
                  className="text-left text-sm text-gray-200 hover:bg-gray-800 px-3 py-2 rounded-lg transition-all cursor-pointer"
                >
                  Nueva OT
                </button>
              )}

              {user.rol === 'Administrador' && (
                <>
                  <button
                    onClick={() => navigateAndClose('/admin')}
                    className="text-left text-sm bg-amber-600/20 text-amber-400 hover:bg-amber-600 hover:text-white px-3 py-2 rounded-lg transition-all cursor-pointer"
                  >
                    Panel Admin
                  </button>
                  <button
                    onClick={() => navigateAndClose('/register')}
                    className="text-left text-sm bg-blue-600/20 text-blue-400 hover:bg-blue-600 hover:text-white px-3 py-2 rounded-lg transition-all cursor-pointer"
                  >
                    + Crear Usuario
                  </button>
                </>
              )}

              <button
                onClick={() => navigateAndClose('/change-password')}
                className="flex items-center gap-1.5 text-sm bg-emerald-600/20 text-emerald-400 hover:bg-emerald-600 hover:text-white px-3 py-2 rounded-lg transition-all cursor-pointer"
              >
                <KeyRound size={15} />
                Cambiar Contraseña
              </button>

              <button
                onClick={handleLogout}
                className="flex items-center gap-2 text-sm bg-red-600/20 text-red-400 hover:bg-red-600 hover:text-white px-3 py-2 rounded-lg transition-all cursor-pointer"
              >
                <LogOut size={16} />
                Salir
              </button>
            </>
          ) : (
            <button
              onClick={() => navigateAndClose('/login')}
              className="flex items-center gap-2 text-sm bg-emerald-600/20 text-emerald-400 hover:bg-emerald-600 hover:text-white px-4 py-2 rounded-lg transition-all cursor-pointer"
            >
              Iniciar Sesión
            </button>
          )}
        </div>
      )}
    </nav>
  );
}

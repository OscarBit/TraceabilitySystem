import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import App from './App';
import { useAuthStore } from './store/useAuthStore';

describe('App', () => {
  beforeEach(() => {
    useAuthStore.getState().logout();
  });

  it('renders the login page by default for unauthenticated users', () => {
    render(
      <MemoryRouter initialEntries={['/']}>
        <App />
      </MemoryRouter>
    );
    const elements = screen.getAllByText(/Iniciar Sesión/i);
    expect(elements.length).toBeGreaterThan(0);
  });

  it('redirects unauthenticated users from /change-password to /login', () => {
    render(
      <MemoryRouter initialEntries={['/change-password']}>
        <App />
      </MemoryRouter>
    );
    const elements = screen.getAllByText(/Iniciar Sesión/i);
    expect(elements.length).toBeGreaterThan(0);
  });

  it('renders ChangePassword form for authenticated Admin and validates matching passwords', () => {
    useAuthStore.getState().setAuth('fake-jwt-token', {
      id: 1,
      username: 'admin',
      nombre: 'Admin Principal',
      rol: 'Administrador',
    });

    render(
      <MemoryRouter initialEntries={['/change-password']}>
        <App />
      </MemoryRouter>
    );

    expect(screen.getByLabelText(/Contraseña Actual/i)).toBeDefined();
    expect(screen.getByLabelText(/^Nueva Contraseña$/i)).toBeDefined();
    expect(screen.getByLabelText(/Confirmar Nueva Contraseña/i)).toBeDefined();

    fireEvent.change(screen.getByLabelText(/Contraseña Actual/i), { target: { value: 'admin123' } });
    fireEvent.change(screen.getByLabelText(/^Nueva Contraseña$/i), { target: { value: 'nuevaClave123' } });
    fireEvent.change(screen.getByLabelText(/Confirmar Nueva Contraseña/i), { target: { value: 'otraClave456' } });

    fireEvent.click(screen.getByRole('button', { name: /Guardar Nueva Contraseña/i }));

    expect(screen.getByText(/Las contraseñas nuevas no coinciden/i)).toBeDefined();
  });

  it('does not render duplicate top banner on /login or /register', () => {
    const { unmount } = render(
      <MemoryRouter initialEntries={['/login']}>
        <App />
      </MemoryRouter>
    );

    expect(screen.queryByText(/Sistema Premium de Trazabilidad de Inventario/i)).toBeNull();
    unmount();

    render(
      <MemoryRouter initialEntries={['/register']}>
        <App />
      </MemoryRouter>
    );

    expect(screen.queryByText(/Sistema Premium de Trazabilidad de Inventario/i)).toBeNull();
  });

  it('renders top banner on authenticated routes like /', () => {
    useAuthStore.getState().setAuth('fake-jwt-token', {
      id: 1,
      username: 'admin',
      nombre: 'Admin Principal',
      rol: 'Administrador',
    });

    render(
      <MemoryRouter initialEntries={['/']}>
        <App />
      </MemoryRouter>
    );

    expect(screen.getByText(/Sistema Premium de Trazabilidad de Inventario/i)).toBeDefined();
  });
});

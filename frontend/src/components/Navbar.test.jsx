import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import Navbar from './Navbar';
import { useAuthStore } from '../store/useAuthStore';

describe('Navbar', () => {
  beforeEach(() => {
    useAuthStore.getState().logout();
  });

  it('renders quick links for authenticated Operador and does not render Cambiar Usuario', () => {
    useAuthStore.getState().setAuth('fake-token', {
      id: 2,
      username: 'operador1',
      nombre: 'Operador Uno',
      rol: 'Operador',
    });

    render(
      <MemoryRouter>
        <Navbar />
      </MemoryRouter>
    );

    expect(screen.getByRole('button', { name: /Inicio/i })).toBeDefined();
    expect(screen.getByRole('button', { name: /Órdenes/i })).toBeDefined();
    expect(screen.getByRole('button', { name: /Nueva OT/i })).toBeDefined();
    expect(screen.getByRole('button', { name: /Salir/i })).toBeDefined();

    expect(screen.queryByText(/Cambiar Usuario/i)).toBeNull();
    expect(screen.queryByRole('button', { name: /Panel Admin/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /\+ Crear Usuario/i })).toBeNull();
  });

  it('renders admin quick links for Administrador', () => {
    useAuthStore.getState().setAuth('fake-token', {
      id: 1,
      username: 'admin',
      nombre: 'Admin Principal',
      rol: 'Administrador',
    });

    render(
      <MemoryRouter>
        <Navbar />
      </MemoryRouter>
    );

    expect(screen.getByRole('button', { name: /Inicio/i })).toBeDefined();
    expect(screen.getByRole('button', { name: /Órdenes/i })).toBeDefined();
    expect(screen.getByRole('button', { name: /Nueva OT/i })).toBeDefined();
    expect(screen.getByRole('button', { name: /Panel Admin/i })).toBeDefined();
    expect(screen.getByRole('button', { name: /\+ Crear Usuario/i })).toBeDefined();
    expect(screen.queryByText(/Cambiar Usuario/i)).toBeNull();
  });

  it('toggles mobile menu and closes it when navigating', () => {
    useAuthStore.getState().setAuth('fake-token', {
      id: 2,
      username: 'operador1',
      nombre: 'Operador Uno',
      rol: 'Operador',
    });

    render(
      <MemoryRouter>
        <Navbar />
      </MemoryRouter>
    );

    const toggleBtn = screen.getByRole('button', { name: /Abrir menú/i });
    expect(toggleBtn.getAttribute('aria-expanded')).toBe('false');

    fireEvent.click(toggleBtn);
    expect(toggleBtn.getAttribute('aria-expanded')).toBe('true');

    // Mobile menu renders duplicate nav buttons inside mobile panel; clicking one closes the menu
    const ordenesButtons = screen.getAllByRole('button', { name: /Órdenes/i });
    expect(ordenesButtons.length).toBeGreaterThanOrEqual(2);

    fireEvent.click(ordenesButtons[ordenesButtons.length - 1]);
    expect(toggleBtn.getAttribute('aria-expanded')).toBe('false');
  });
});

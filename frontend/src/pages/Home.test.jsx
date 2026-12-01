import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import Home from './Home';
import { useAuthStore } from '../store/useAuthStore';

const mockNavigate = vi.fn();
vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual('react-router-dom');
  return { ...actual, useNavigate: () => mockNavigate };
});

describe('Home page', () => {
  beforeEach(() => {
    mockNavigate.mockReset();
    useAuthStore.setState({ isAdmin: true });
  });

  it('navigates directly to Orden de Trabajo from OT search input', () => {
    render(
      <MemoryRouter>
        <Home />
      </MemoryRouter>
    );

    const otInput = screen.getByPlaceholderText(/ID Orden de Trabajo/i);
    fireEvent.change(otInput, { target: { value: 'OT-2026-001' } });
    fireEvent.click(screen.getByRole('button', { name: /Buscar OT/i }));

    expect(mockNavigate).toHaveBeenCalledWith('/ordenes/OT-2026-001');
  });

  it('shows Panel de Administración card for Administrador', () => {
    render(
      <MemoryRouter>
        <Home />
      </MemoryRouter>
    );

    expect(screen.getByText(/Panel de Administración/i)).toBeInTheDocument();
  });

  it('navigates when submitting OT, Lote, or Piedra search forms with Enter', () => {
    render(
      <MemoryRouter>
        <Home />
      </MemoryRouter>
    );

    const otInput = screen.getByPlaceholderText(/ID Orden de Trabajo/i);
    fireEvent.change(otInput, { target: { value: 'OT-2026-010' } });
    fireEvent.submit(otInput.closest('form'));
    expect(mockNavigate).toHaveBeenCalledWith('/ordenes/OT-2026-010');

    const loteInput = screen.getByPlaceholderText(/ID del Lote/i);
    fireEvent.change(loteInput, { target: { value: 'TRZ-2026-010' } });
    fireEvent.submit(loteInput.closest('form'));
    expect(mockNavigate).toHaveBeenCalledWith('/lotes/TRZ-2026-010');

    const piedraInput = screen.getByPlaceholderText(/ID de la Piedra/i);
    fireEvent.change(piedraInput, { target: { value: 'TRZ-2026-010-001' } });
    fireEvent.submit(piedraInput.closest('form'));
    expect(mockNavigate).toHaveBeenCalledWith('/trazabilidad/TRZ-2026-010-001');
  });
});

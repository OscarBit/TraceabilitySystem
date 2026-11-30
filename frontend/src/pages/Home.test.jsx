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
});

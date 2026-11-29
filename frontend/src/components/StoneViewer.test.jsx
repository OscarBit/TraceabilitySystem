import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import StoneViewer from './StoneViewer';
import * as api from '../utils/api';
import { useAuthStore } from '../store/useAuthStore';
import { useStoneStore } from '../store/useStoneStore';

vi.mock('./DynamicActorSelect', () => ({
  default: ({ label }) => <div>{label}</div>,
}));

describe('StoneViewer component', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    useAuthStore.setState({ token: 'tok', user: { username: 'admin', rol: 'Administrador' }, isAdmin: true });
    useStoneStore.setState({ estadosHistorial: [] });
  });

  it('loads stone history, procesos, and ubicaciones on mount', async () => {
    vi.spyOn(api, 'fetchAuth').mockImplementation(async (url) => {
      if (url.includes('/historial')) {
        return {
          ok: true,
          json: async () => [
            {
              id: 1,
              estado: 'Ingreso',
              peso_ct: 2.5,
              fecha_registro: '2026-11-27T10:00:00Z',
              responsable_id: 1,
              ubicacion: 'Bóveda',
            },
          ],
        };
      }
      if (url.includes('/procesos/')) {
        return { ok: true, json: async () => [{ id: 1, nombre: 'Desbaste' }] };
      }
      if (url.includes('/ubicaciones/')) {
        return { ok: true, json: async () => [{ id: 1, nombre: 'Bóveda' }] };
      }
      return { ok: true, json: async () => [] };
    });

    render(
      <MemoryRouter initialEntries={['/trazabilidad/1?token=abc']}>
        <Routes>
          <Route path="/trazabilidad/:id" element={<StoneViewer />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText(/Ingreso/i)).toBeInTheDocument();
    });
  });

  it('shows error message when historial fetch fails', async () => {
    vi.spyOn(api, 'fetchAuth').mockImplementation(async (url) => {
      if (url.includes('/historial')) {
        return {
          ok: false,
          status: 403,
          json: async () => ({ detail: 'Token QR inválido' }),
        };
      }
      return { ok: true, json: async () => [] };
    });

    render(
      <MemoryRouter initialEntries={['/trazabilidad/99']}>
        <Routes>
          <Route path="/trazabilidad/:id" element={<StoneViewer />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText(/Piedra no encontrada/i)).toBeInTheDocument();
    });
  });
});

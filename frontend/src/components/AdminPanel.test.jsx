import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import AdminPanel from './AdminPanel';
import * as api from '../utils/api';
import { useAuthStore } from '../store/useAuthStore';

describe('AdminPanel component', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    useAuthStore.setState({ isAdmin: true, user: { username: 'admin', rol: 'Administrador' } });
  });

  it('loads and renders Clientes, Órdenes, and Lotes tabs for Admin', async () => {
    vi.spyOn(api, 'fetchAuth').mockImplementation(async (url) => {
      if (url === '/personas/') {
        return { ok: true, json: async () => [{ id: 1, nombre: 'Esmeraldas SAS', rol: 'Cliente', tipo_documento: 'NIT', cedula: '900123' }] };
      }
      if (url === '/ordenes/') {
        return { ok: true, json: async () => [{ id: 'OT-2026-001', cliente_nombre: 'Esmeraldas SAS', estado: 'Abierta', valor_por_quilate: 60000, lotes: [] }] };
      }
      if (url === '/lotes/') {
        return { ok: true, json: async () => [{ id: 'TRZ-2026-001', orden_trabajo_id: 'OT-2026-001', tipo_piedra: 'Esmeralda', calidad: 'Fina', peso_total_ct: 10, is_active: 1 }] };
      }
      return { ok: true, json: async () => [] };
    });

    render(
      <MemoryRouter>
        <AdminPanel />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('Esmeraldas SAS')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /Órdenes de Trabajo \(1\)/i })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /Lotes \(1\)/i })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /Órdenes de Trabajo \(1\)/i }));
    await waitFor(() => {
      expect(screen.getByText('$60,000.00 COP')).toBeInTheDocument();
    });
  });
});

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import OrdenTrabajoViewer from './OrdenTrabajoViewer';
import * as api from '../utils/api';
import { useAuthStore } from '../store/useAuthStore';

vi.mock('./DynamicActorSelect', () => ({
  default: ({ label }) => <div>{label}</div>,
}));

describe('OrdenTrabajoViewer component', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    useAuthStore.setState({
      token: 'tok',
      user: { username: 'admin', rol: 'Administrador' },
      isAdmin: true,
    });
  });

  it('renders Detalles Facturación report and traceability link', async () => {
    vi.spyOn(api, 'fetchAuth').mockResolvedValue({
      ok: true,
      json: async () => ({
        id: 'OT-2026-001',
        lote_id: 'TRZ-2026-001',
        estado: 'Entregada',
        rucom: 'RUCOM-987654321',
        quilates_recibidos: 557.47,
        piedras_recibidas: 278,
        quilates_entregados: 147.73,
        piedras_entregadas: 278,
        piedras_resina_endurecida: 209,
        quilates_resina_endurecida: 120.7,
        valor_por_quilate: 60000,
        total_facturar: 8863800,
        fecha_recepcion: '2026-07-10T00:00:00Z',
        fecha_entrega: '2026-08-13T00:00:00Z',
        tipo_piedra: 'Esmeralda',
        calidad: 'Comercial_A',
        cliente_nombre: 'Cliente o Empresa',
        cliente_tipo_documento: 'NIT',
        cliente_cedula: '123456789',
        nota_proceso: 'Nota: aprovechamiento del 27.5%',
      }),
    });

    render(
      <MemoryRouter initialEntries={['/ordenes/OT-2026-001']}>
        <Routes>
          <Route path="/ordenes/:id" element={<OrdenTrabajoViewer />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText(/Detalles Facturación/i)).toBeInTheDocument();
      expect(screen.getByText('RUCOM-987654321')).toBeInTheDocument();
      expect(screen.getByText('557.47')).toBeInTheDocument();
      expect(screen.getByText('147.73')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /Ir a Trazabilidad \(TRZ-2026-001\)/i })).toBeInTheDocument();
    });
  });
});

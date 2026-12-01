import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import OrdenTrabajoList from './OrdenTrabajoList';
import * as api from '../utils/api';

const mockNavigate = vi.fn();
vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual('react-router-dom');
  return { ...actual, useNavigate: () => mockNavigate };
});

describe('OrdenTrabajoList component', () => {
  const mockOrdenes = [
    {
      id: 'OT-2026-001',
      lotes: [{ id: 'TRZ-2026-001' }, { id: 'TRZ-2026-002' }],
      lote_id: null,
      cliente_nombre: 'Esmeraldas Muzo SAS',
      rucom: 'RUC-12345',
      tipo_piedra: 'Esmeralda',
      calidad: 'Fina',
      quilates_recibidos: 12.5,
      piedras_recibidas: 3,
      quilates_entregados: null,
      piedras_entregadas: null,
      estado: 'Abierta',
    },
    {
      id: 'OT-2026-002',
      lotes: [],
      lote_id: 'TRZ-2026-003',
      cliente_nombre: 'Minería Chivor',
      rucom: 'RUC-99999',
      tipo_piedra: 'Esmeralda',
      calidad: 'Comercial_A',
      quilates_recibidos: 30,
      piedras_recibidas: 10,
      quilates_entregados: 20,
      piedras_entregadas: 10,
      estado: 'Entregada',
    },
    {
      id: 'OT-2026-003',
      lotes: [],
      lote_id: null,
      cliente_nombre: 'Sin Lote Asociado',
      rucom: null,
      tipo_piedra: 'Esmeralda',
      calidad: 'Fina',
      quilates_recibidos: 0,
      piedras_recibidas: 0,
      quilates_entregados: null,
      piedras_entregadas: null,
      estado: 'Abierta',
    },
  ];

  beforeEach(() => {
    mockNavigate.mockReset();
    vi.spyOn(api, 'fetchAuth').mockResolvedValue({
      ok: true,
      json: async () => mockOrdenes,
    });
  });

  it('renders 1:N lote badges, fallback lote_id, and dash without linking to /lotes/null', async () => {
    render(
      <MemoryRouter>
        <OrdenTrabajoList />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('OT-2026-001')).toBeInTheDocument();
    });

    const badge1 = screen.getByRole('button', { name: 'TRZ-2026-001' });
    const badge2 = screen.getByRole('button', { name: 'TRZ-2026-002' });
    expect(badge1).toBeInTheDocument();
    expect(badge2).toBeInTheDocument();

    fireEvent.click(badge2);
    expect(mockNavigate).toHaveBeenCalledWith('/lotes/TRZ-2026-002');

    const fallbackBtn = screen.getByRole('button', { name: 'TRZ-2026-003' });
    fireEvent.click(fallbackBtn);
    expect(mockNavigate).toHaveBeenCalledWith('/lotes/TRZ-2026-003');

    expect(screen.queryByRole('button', { name: 'null' })).not.toBeInTheDocument();
  });

  it('filters ordenes by OT id, cliente_nombre, or rucom', async () => {
    render(
      <MemoryRouter>
        <OrdenTrabajoList />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('OT-2026-001')).toBeInTheDocument();
    });

    const searchInput = screen.getByPlaceholderText(/Buscar por OT, cliente o RUCOM/i);

    // Filter by RUCOM
    fireEvent.change(searchInput, { target: { value: 'RUC-99999' } });
    expect(screen.queryByText('OT-2026-001')).not.toBeInTheDocument();
    expect(screen.getByText('OT-2026-002')).toBeInTheDocument();

    // Filter by cliente_nombre
    fireEvent.change(searchInput, { target: { value: 'Muzo' } });
    expect(screen.getByText('OT-2026-001')).toBeInTheDocument();
    expect(screen.queryByText('OT-2026-002')).not.toBeInTheDocument();

    // Filter by OT id
    fireEvent.change(searchInput, { target: { value: 'OT-2026-003' } });
    expect(screen.getByText('OT-2026-003')).toBeInTheDocument();
    expect(screen.queryByText('OT-2026-001')).not.toBeInTheDocument();

    // Empty state
    fireEvent.change(searchInput, { target: { value: 'NO-EXISTE-999' } });
    expect(screen.getByText(/No se encontraron órdenes/i)).toBeInTheDocument();
  });
});

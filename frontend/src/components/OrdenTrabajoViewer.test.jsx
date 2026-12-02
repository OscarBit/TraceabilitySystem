import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import OrdenTrabajoViewer from './OrdenTrabajoViewer';
import * as api from '../utils/api';
import { useAuthStore } from '../store/useAuthStore';

vi.mock('./DynamicActorSelect', () => ({
  default: ({ label }) => <div>{label}</div>,
}));

describe('OrdenTrabajoViewer component (CR-2026-001)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    window.print = vi.fn();
    useAuthStore.setState({
      token: 'tok',
      user: { username: 'admin', rol: 'Administrador' },
      isAdmin: true,
    });
  });

  it('renders Detalles Facturación report, itemized lot invoice, QR section, and traceability link', async () => {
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
        lotes: [
          {
            id: 'TRZ-2026-001',
            tipo_piedra: 'Esmeralda',
            calidad: 'Comercial_A',
            cantidad_piedras: 200,
            peso_total_ct: 400,
            piedras_entregadas: 200,
            quilates_entregados: 100,
            estado_granel: 'Entregado',
            is_active: 1,
            valor_por_quilate: 60000,
            total_facturar: 6000000,
            ultima_nota: 'Entrega completa lote 1',
            qr_token: 'tok1',
          },
          {
            id: 'TRZ-2026-002',
            tipo_piedra: 'Esmeralda',
            calidad: 'Fina',
            cantidad_piedras: 78,
            peso_total_ct: 157.47,
            piedras_entregadas: 78,
            quilates_entregados: 47.73,
            estado_granel: 'Entregado',
            is_active: 1,
            valor_por_quilate: 60000,
            total_facturar: 2863800,
            ultima_nota: 'Entrega completa lote 2',
            qr_token: 'tok2',
          },
        ],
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
      expect(screen.getByText('Entrega completa lote 1')).toBeInTheDocument();
      expect(screen.getByText('Lote 1')).toBeInTheDocument();
      expect(screen.getByText('Lote 2')).toBeInTheDocument();
      expect(screen.getByText(/Códigos QR de Lotes/i)).toBeInTheDocument();
      expect(screen.getByTestId('qr-lotes-section')).toHaveClass('print:hidden');
      expect(screen.getByText('Valor por quilate')).toBeInTheDocument();
      expect(screen.getByText(/Orden multilote/i)).toBeInTheDocument();
      expect(screen.getAllByText('$60,000.00 COP').length).toBeGreaterThan(0);
      expect(screen.queryByText(/aproximado/i)).not.toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /Reimprimir QRs/i }));
    expect(window.print).toHaveBeenCalled();
  });

  it('disables Cerrar Orden de Trabajo when any active lote is not Entregado, and hides financial columns for Operador', async () => {
    useAuthStore.setState({
      token: 'tok',
      user: { username: 'op', rol: 'Operador' },
      isAdmin: false,
    });

    vi.spyOn(api, 'fetchAuth').mockResolvedValue({
      ok: true,
      json: async () => ({
        id: 'OT-2026-002',
        estado: 'Abierta',
        quilates_recibidos: 100,
        piedras_recibidas: 20,
        cliente_nombre: 'Cliente Test',
        lotes: [
          {
            id: 'TRZ-2026-010',
            tipo_piedra: 'Esmeralda',
            calidad: 'Comercial_A',
            cantidad_piedras: 20,
            peso_total_ct: 100,
            piedras_entregadas: 5,
            quilates_entregados: 25,
            estado_granel: 'EnProceso',
            is_active: 1,
            ultima_nota: 'En talla',
          },
        ],
      }),
    });

    render(
      <MemoryRouter initialEntries={['/ordenes/OT-2026-002']}>
        <Routes>
          <Route path="/ordenes/:id" element={<OrdenTrabajoViewer />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText(/No se puede cerrar la Orden de Trabajo/i)).toBeInTheDocument();
    });

    const closeBtn = screen.getByRole('button', { name: /Cerrar Orden de Trabajo/i });
    expect(closeBtn).toBeDisabled();
    expect(screen.queryByText(/Desglose de Facturación por Lote/i)).not.toBeInTheDocument();
  });

  it('enables Cerrar Orden de Trabajo without manual carat/stone inputs when all active lotes are Entregado', async () => {
    const fetchSpy = vi.spyOn(api, 'fetchAuth').mockImplementation(async (url, opts) => {
      if (url === '/ordenes/OT-2026-003' && !opts) {
        return {
          ok: true,
          json: async () => ({
            id: 'OT-2026-003',
            estado: 'Abierta',
            quilates_recibidos: 50,
            piedras_recibidas: 10,
            cliente_nombre: 'Cliente Test',
            lotes: [
              {
                id: 'TRZ-2026-020',
                tipo_piedra: 'Esmeralda',
                calidad: 'Fina',
                cantidad_piedras: 10,
                peso_total_ct: 50,
                piedras_entregadas: 10,
                quilates_entregados: 42.5,
                estado_granel: 'Entregado',
                is_active: 1,
                valor_por_quilate: 50000,
                total_facturar: 2125000,
              },
            ],
          }),
        };
      }
      if (url === '/ordenes/OT-2026-003/cerrar' && opts?.method === 'PUT') {
        return { ok: true, json: async () => ({ id: 'OT-2026-003', estado: 'Entregada' }) };
      }
      return { ok: true, json: async () => ({}) };
    });

    render(
      <MemoryRouter initialEntries={['/ordenes/OT-2026-003']}>
        <Routes>
          <Route path="/ordenes/:id" element={<OrdenTrabajoViewer />} />
        </Routes>
      </MemoryRouter>
    );

    const closeBtn = await screen.findByRole('button', { name: /Cerrar Orden de Trabajo/i });
    expect(closeBtn).not.toBeDisabled();
    expect(screen.getByText('42.50 ct')).toBeInTheDocument();

    fireEvent.click(closeBtn);
    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledWith('/ordenes/OT-2026-003/cerrar', expect.objectContaining({ method: 'PUT' }));
    });
  });

  it('shows Valor por quilate in accounting summary for single-lot OT even when ot.valor_por_quilate is null', async () => {
    vi.spyOn(api, 'fetchAuth').mockResolvedValue({
      ok: true,
      json: async () => ({
        id: 'OT-2026-004',
        lote_id: 'TRZ-2026-030',
        estado: 'Entregada',
        quilates_recibidos: 100,
        piedras_recibidas: 25,
        quilates_entregados: 40,
        piedras_entregadas: 25,
        valor_por_quilate: null,
        total_facturar: 3000000,
        cliente_nombre: 'Cliente Único',
        lotes: [
          {
            id: 'TRZ-2026-030',
            tipo_piedra: 'Esmeralda',
            calidad: 'Fina',
            cantidad_piedras: 25,
            peso_total_ct: 100,
            piedras_entregadas: 25,
            quilates_entregados: 40,
            estado_granel: 'Entregado',
            is_active: 1,
            valor_por_quilate: 75000,
            total_facturar: 3000000,
          },
        ],
      }),
    });

    render(
      <MemoryRouter initialEntries={['/ordenes/OT-2026-004']}>
        <Routes>
          <Route path="/ordenes/:id" element={<OrdenTrabajoViewer />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('Valor por quilate')).toBeInTheDocument();
      expect(screen.getByTestId('documento-contable')).toHaveTextContent('$75,000.00 COP');
      expect(screen.queryByText(/Orden multilote/i)).not.toBeInTheDocument();
    });
  });

  it('shows +Recortes badge and hides Cerrar OT form for Tallador', async () => {
    useAuthStore.setState({
      token: 'tok',
      user: { username: 'tallador', rol: 'Tallador' },
      isAdmin: false,
    });

    vi.spyOn(api, 'fetchAuth').mockResolvedValue({
      ok: true,
      json: async () => ({
        id: 'OT-2026-005',
        estado: 'Abierta',
        quilates_recibidos: 20,
        piedras_recibidas: 4,
        lotes: [
          {
            id: 'TRZ-2026-050',
            tipo_piedra: 'Esmeralda',
            calidad: 'Comercial_A',
            cantidad_piedras: 4,
            peso_total_ct: 20,
            piedras_entregadas: 7,
            quilates_entregados: 18,
            estado_granel: 'Entregado',
            is_active: 1,
            aprovechamiento_recortes: true,
            piedras_recortes: 3,
          },
        ],
      }),
    });

    render(
      <MemoryRouter initialEntries={['/ordenes/OT-2026-005']}>
        <Routes>
          <Route path="/ordenes/:id" element={<OrdenTrabajoViewer />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('+Recortes')).toBeInTheDocument();
    });
    expect(screen.queryByRole('button', { name: /Cerrar Orden de Trabajo/i })).not.toBeInTheDocument();
  });

  it('calculates partial delivered totals and approximate order carat value with note for multi-lot OT-2026-002', async () => {
    vi.spyOn(api, 'fetchAuth').mockResolvedValue({
      ok: true,
      json: async () => ({
        id: 'OT-2026-002',
        lote_id: 'TRZ-2026-003',
        estado: 'Abierta',
        quilates_recibidos: 103.15,
        piedras_recibidas: 6,
        quilates_entregados: null,
        piedras_entregadas: null,
        valor_por_quilate: null,
        total_facturar: 2120800,
        tipo_piedra: 'Esmeralda',
        calidad: 'Comercial_A',
        cliente_nombre: 'Cliente Prueba',
        lotes: [
          {
            id: 'TRZ-2026-003',
            tipo_piedra: 'Esmeralda',
            calidad: 'Comercial_A',
            cantidad_piedras: 4,
            peso_total_ct: 60,
            piedras_entregadas: 5,
            quilates_entregados: 16.72,
            estado_granel: 'EnProceso',
            is_active: 1,
            valor_por_quilate: 100000,
            total_facturar: 1672000,
          },
          {
            id: 'TRZ-2026-004',
            tipo_piedra: 'Esmeralda',
            calidad: 'Comercial_C',
            cantidad_piedras: 2,
            peso_total_ct: 43.15,
            piedras_entregadas: 2,
            quilates_entregados: 11.22,
            estado_granel: 'Entregado',
            is_active: 1,
            valor_por_quilate: 40000,
            total_facturar: 448800,
          },
        ],
      }),
    });

    render(
      <MemoryRouter initialEntries={['/ordenes/OT-2026-002']}>
        <Routes>
          <Route path="/ordenes/:id" element={<OrdenTrabajoViewer />} />
        </Routes>
      </MemoryRouter>
    );

    const doc = await screen.findByTestId('documento-contable');
    expect(doc).toHaveTextContent('Total en quilates entregados');
    expect(doc).toHaveTextContent('27.94');
    expect(doc).toHaveTextContent('Total en piedras entregados');
    expect(doc).toHaveTextContent('7');
    expect(doc).toHaveTextContent('$75,905.51 COP');
    expect(doc).toHaveTextContent(/aproximado/i);
  });

  it('marks order carat value as approximate when a delivered lot has no valor_por_quilate yet, and exact when division has zero remainder', async () => {
    vi.spyOn(api, 'fetchAuth').mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        id: 'OT-2026-010',
        estado: 'Abierta',
        quilates_recibidos: 30,
        piedras_recibidas: 6,
        total_facturar: 1400000,
        lotes: [
          {
            id: 'TRZ-2026-010',
            tipo_piedra: 'Esmeralda',
            calidad: 'Comercial_A',
            cantidad_piedras: 3,
            peso_total_ct: 15,
            piedras_entregadas: 3,
            quilates_entregados: 10,
            estado_granel: 'Entregado',
            is_active: 1,
            valor_por_quilate: 100000,
            total_facturar: 1000000,
          },
          {
            id: 'TRZ-2026-011',
            tipo_piedra: 'Esmeralda',
            calidad: 'Comercial_C',
            cantidad_piedras: 3,
            peso_total_ct: 15,
            piedras_entregadas: 3,
            quilates_entregados: 10,
            estado_granel: 'Entregado',
            is_active: 1,
            valor_por_quilate: 40000,
            total_facturar: 400000,
          },
        ],
      }),
    });

    const { unmount } = render(
      <MemoryRouter initialEntries={['/ordenes/OT-2026-010']}>
        <Routes>
          <Route path="/ordenes/:id" element={<OrdenTrabajoViewer />} />
        </Routes>
      </MemoryRouter>
    );

    const exactDoc = await screen.findByTestId('documento-contable');
    expect(exactDoc).toHaveTextContent('$70,000.00 COP');
    expect(exactDoc).not.toHaveTextContent(/aproximado/i);
    unmount();

    vi.spyOn(api, 'fetchAuth').mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        id: 'OT-2026-011',
        estado: 'Abierta',
        quilates_recibidos: 30,
        piedras_recibidas: 6,
        total_facturar: 1000000,
        lotes: [
          {
            id: 'TRZ-2026-012',
            tipo_piedra: 'Esmeralda',
            calidad: 'Comercial_A',
            cantidad_piedras: 3,
            peso_total_ct: 15,
            piedras_entregadas: 3,
            quilates_entregados: 10,
            estado_granel: 'Entregado',
            is_active: 1,
            valor_por_quilate: 100000,
            total_facturar: 1000000,
          },
          {
            id: 'TRZ-2026-013',
            tipo_piedra: 'Esmeralda',
            calidad: 'Comercial_C',
            cantidad_piedras: 3,
            peso_total_ct: 15,
            piedras_entregadas: 3,
            quilates_entregados: 10,
            estado_granel: 'Entregado',
            is_active: 1,
            valor_por_quilate: null,
            total_facturar: null,
          },
        ],
      }),
    });

    render(
      <MemoryRouter initialEntries={['/ordenes/OT-2026-011']}>
        <Routes>
          <Route path="/ordenes/:id" element={<OrdenTrabajoViewer />} />
        </Routes>
      </MemoryRouter>
    );

    const approxDoc = await screen.findByTestId('documento-contable');
    expect(approxDoc).toHaveTextContent('$50,000.00 COP');
    expect(approxDoc).toHaveTextContent(/aproximado/i);
  });
});

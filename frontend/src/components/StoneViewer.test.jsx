import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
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

  it('splits a Fina stone via POST /piedras/:id/split, enforces weight conservation, and shows QR links with token', async () => {
    const fetchSpy = vi.spyOn(api, 'fetchAuth').mockImplementation(async (url, opts) => {
      if (url.includes('/detalle')) {
        return {
          ok: true,
          json: async () => ({
            id: 'TRZ-2026-002-001',
            lote_id: 'TRZ-2026-002',
            estado_actual: 'Desbaste',
            piedra_padre_id: null,
            peso_ct: 5.0,
            recortes: [],
            lote_estado: 'EnProceso',
            lote_is_active: 1,
          }),
        };
      }
      if (url.includes('/historial')) {
        return {
          ok: true,
          json: async () => [
            {
              id: 1,
              piedra_id: 'TRZ-2026-002-001',
              estado_registrado: 'Ingreso',
              peso_ct: 5.5,
              fecha_actualizacion: '2026-12-01T10:00:00Z',
            },
            {
              id: 2,
              piedra_id: 'TRZ-2026-002-001',
              estado_registrado: 'Desbaste',
              peso_ct: 5.0,
              fecha_actualizacion: '2026-12-01T12:00:00Z',
            },
          ],
        };
      }
      if (url.includes('/split') && opts?.method === 'POST') {
        return {
          ok: true,
          json: async () => ({
            piedra_madre_id: 'TRZ-2026-002-001',
            peso_madre_pre_corte_ct: 5.0,
            peso_madre_post_corte_ct: 3.2,
            lote_id: 'TRZ-2026-002',
            recortes_generados: [
              { id: 'TRZ-2026-002-001R1', qr_token: 'qr-r1' },
              { id: 'TRZ-2026-002-001R2', qr_token: 'qr-r2' },
            ],
            registro_recorte: { id: 10, nota: 'Fractura en esquina' },
          }),
        };
      }
      return { ok: true, json: async () => [] };
    });

    render(
      <MemoryRouter initialEntries={['/trazabilidad/TRZ-2026-002-001?token=madretok']}>
        <Routes>
          <Route path="/trazabilidad/:id" element={<StoneViewer />} />
        </Routes>
      </MemoryRouter>
    );

    const openSplitBtn = await screen.findByRole('button', { name: /Dividir \/ Registrar Recorte/i });
    fireEvent.click(openSplitBtn);

    const postCorteInput = await screen.findByLabelText(/Peso Post-Corte de la Piedra Madre/i);
    fireEvent.change(postCorteInput, { target: { value: '3.2' } });

    const recortePesoInput = screen.getByLabelText(/Peso Recorte 1/i);
    fireEvent.change(recortePesoInput, { target: { value: '2.5' } }); // 3.2 + 2.5 = 5.7 > 5.0 -> excede

    const notaInput = screen.getByLabelText(/Nota Interna Obligatoria/i);
    fireEvent.change(notaInput, { target: { value: 'Fractura en esquina' } });

    const confirmBtn = screen.getByRole('button', { name: /Confirmar División/i });
    expect(confirmBtn).toBeDisabled();

    fireEvent.change(recortePesoInput, { target: { value: '1.1' } });
    fireEvent.click(screen.getByRole('button', { name: /\+ Agregar Recorte/i }));
    const recorte2Input = screen.getByLabelText(/Peso Recorte 2/i);
    fireEvent.change(recorte2Input, { target: { value: '0.6' } });

    expect(confirmBtn).not.toBeDisabled();
    fireEvent.click(confirmBtn);

    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledWith(
        '/piedras/TRZ-2026-002-001/split',
        expect.objectContaining({ method: 'POST' })
      );
      expect(screen.getByText('TRZ-2026-002-001R1')).toBeInTheDocument();
      expect(screen.getByText('TRZ-2026-002-001R2')).toBeInTheDocument();
    });
  });

  it('allows Administrador to revert a stone to a previous state and save direct edits', async () => {
    let reverted = false;
    const fetchSpy = vi.spyOn(api, 'fetchAuth').mockImplementation(async (url, opts) => {
      if (url.includes('/detalle')) {
        return {
          ok: true,
          json: async () => ({
            id: 'TRZ-2026-003-001',
            lote_id: 'TRZ-2026-003',
            estado_actual: reverted ? 'Ingreso' : 'Desbaste',
            peso_ct: reverted ? 4.0 : 3.2,
            recortes: [],
            lote_estado: 'EnProceso',
            lote_is_active: 1,
          }),
        };
      }
      if (url.includes('/historial')) {
        return {
          ok: true,
          json: async () =>
            reverted
              ? [{ id: 1, estado_registrado: 'Ingreso', peso_ct: 4.0, notas: 'Inicial' }]
              : [
                  { id: 1, estado_registrado: 'Ingreso', peso_ct: 4.0, notas: 'Inicial' },
                  { id: 2, estado_registrado: 'Desbaste', peso_ct: 3.2, notas: 'Desbaste 1' },
                ],
        };
      }
      if (url.includes('/revertir') && opts?.method === 'POST') {
        reverted = true;
        return { ok: true, json: async () => ({ id: 'TRZ-2026-003-001', estado_actual: 'Ingreso' }) };
      }
      if (url.includes('/estado') && opts?.method === 'PUT') {
        return {
          ok: true,
          json: async () => ({ id: 1, estado_registrado: 'Ingreso', peso_ct: 4.5, notas: 'Corregido' }),
        };
      }
      return { ok: true, json: async () => [] };
    });

    render(
      <MemoryRouter initialEntries={['/trazabilidad/TRZ-2026-003-001']}>
        <Routes>
          <Route path="/trazabilidad/:id" element={<StoneViewer />} />
        </Routes>
      </MemoryRouter>
    );

    const ingresoTab = await screen.findByRole('button', { name: /1\s*Ingreso/i });
    fireEvent.click(ingresoTab);

    const revertBtn = await screen.findByRole('button', { name: /Volver a Ingreso y habilitar edición/i });
    fireEvent.click(revertBtn);

    const saveCorrectionBtn = await screen.findByRole('button', { name: /Guardar Corrección: Ingreso/i });
    fireEvent.click(saveCorrectionBtn);

    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledWith(
        '/piedras/TRZ-2026-003-001/revertir',
        expect.objectContaining({ method: 'POST' })
      );
      expect(fetchSpy).toHaveBeenCalledWith(
        '/piedras/TRZ-2026-003-001/estado',
        expect.objectContaining({ method: 'PUT' })
      );
    });
  });
});

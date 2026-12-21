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

  it('enables Forma de la Talla (proceso_id) in Desbaste and syncs plan_corte on save', async () => {
    useAuthStore.setState({
      token: 'tok',
      user: { username: 'operador', rol: 'Operador' },
      isAdmin: false,
    });

    const fetchSpy = vi.spyOn(api, 'fetchAuth').mockImplementation(async (url, opts) => {
      if (url === '/procesos/') {
        return {
          ok: true,
          json: async () => [
            { id: 1, nombre: 'Talla Esmeralda' },
            { id: 2, nombre: 'Gota / Pera' },
          ],
        };
      }
      if (url === '/ubicaciones/') {
        return { ok: true, json: async () => [] };
      }
      if (url.includes('/detalle')) {
        return {
          ok: true,
          json: async () => ({
            id: 'TRZ-2026-004-001',
            lote_id: 'TRZ-2026-004',
            estado_actual: 'Ingreso',
            peso_ct: 4.0,
            proceso_id: 1,
            plan_corte: 'Talla Esmeralda',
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
              estado_registrado: 'Ingreso',
              peso_ct: 4.0,
              proceso_id: 1,
              plan_corte: 'Talla Esmeralda',
            },
          ],
        };
      }
      if (url.includes('/estado') && opts?.method === 'POST') {
        return {
          ok: true,
          json: async () => ({
            id: 2,
            estado_registrado: 'Desbaste',
            peso_ct: 3.5,
            proceso_id: 2,
            plan_corte: 'Gota / Pera',
          }),
        };
      }
      return { ok: true, json: async () => [] };
    });

    render(
      <MemoryRouter initialEntries={['/trazabilidad/TRZ-2026-004-001']}>
        <Routes>
          <Route path="/trazabilidad/:id" element={<StoneViewer />} />
        </Routes>
      </MemoryRouter>
    );

    const desbasteTab = await screen.findByRole('button', { name: /2\s*Desbaste/i });
    fireEvent.click(desbasteTab);

    const procesoSelect = await screen.findByLabelText(/Forma de la Talla/i);
    expect(procesoSelect).not.toBeDisabled();

    fireEvent.change(procesoSelect, { target: { name: 'proceso_id', value: '2' } });
    fireEvent.click(screen.getByRole('button', { name: /Guardar Estado: Desbaste/i }));

      await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledWith(
        '/piedras/TRZ-2026-004-001/estado',
        expect.objectContaining({
          method: 'POST',
          body: expect.stringContaining('"plan_corte":"Gota / Pera"'),
        })
      );
    });
  });

  it('supports multiple photo uploads per stage, individual discard of inherited/new photos, and discarding all to []', async () => {
    const fetchSpy = vi.spyOn(api, 'fetchAuth').mockImplementation(async (url, opts) => {
      if (url.includes('/detalle')) {
        return {
          ok: true,
          json: async () => ({
            id: 'TRZ-2026-005-001',
            lote_id: 'TRZ-2026-005',
            estado_actual: 'Ingreso',
            peso_ct: 4.0,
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
              estado_registrado: 'Ingreso',
              peso_ct: 4.0,
              foto_url: '/uploads/ing1.webp',
              fotos_urls: ['/uploads/ing1.webp', '/uploads/ing2.webp'],
            },
          ],
        };
      }
      if (url === '/upload/image' && opts?.method === 'POST') {
        const file = opts.body?.get('file');
        if (file?.name === 'bad.jpg') {
          return { ok: false, status: 413, json: async () => ({ detail: 'Archivo demasiado grande' }) };
        }
        return { ok: true, json: async () => ({ url: '/uploads/desb1.webp' }) };
      }
      if (url.includes('/estado') && opts?.method === 'POST') {
        const parsed = JSON.parse(opts.body);
        return {
          ok: true,
          json: async () => ({
            id: 2,
            estado_registrado: 'Desbaste',
            peso_ct: 3.5,
            foto_url: parsed.foto_url,
            fotos_urls: parsed.fotos_urls,
          }),
        };
      }
      return { ok: true, json: async () => [] };
    });

    render(
      <MemoryRouter initialEntries={['/trazabilidad/TRZ-2026-005-001']}>
        <Routes>
          <Route path="/trazabilidad/:id" element={<StoneViewer />} />
        </Routes>
      </MemoryRouter>
    );

    const desbasteTab = await screen.findByRole('button', { name: /2\s*Desbaste/i });
    fireEvent.click(desbasteTab);

    // Inherited 2 photos
    expect(await screen.findByAltText('Piedra Desbaste 1')).toBeInTheDocument();
    expect(screen.getByAltText('Piedra Desbaste 2')).toBeInTheDocument();

    // Multiple file upload with partial failure
    const fileInput = document.querySelector('input[type="file"][multiple]');
    expect(fileInput).toBeInTheDocument();
    const goodFile = new File(['ok'], 'good.jpg', { type: 'image/jpeg' });
    const badFile = new File(['bad'], 'bad.jpg', { type: 'image/jpeg' });
    fireEvent.change(fileInput, { target: { files: [goodFile, badFile] } });

    await waitFor(() => {
      expect(screen.getByAltText('Piedra Desbaste 3')).toBeInTheDocument();
    });

    // Discard all 3 photos -> []
    fireEvent.click(screen.getByRole('button', { name: /Descartar fotografía 1/i }));
    fireEvent.click(screen.getByRole('button', { name: /Descartar fotografía 1/i }));
    fireEvent.click(screen.getByRole('button', { name: /Descartar fotografía 1/i }));
    expect(screen.queryByAltText(/Piedra Desbaste/i)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Guardar Estado: Desbaste/i }));

    await waitFor(() => {
      const postCall = fetchSpy.mock.calls.find(
        ([u, o]) => u.includes('/estado') && o?.method === 'POST'
      );
      expect(postCall).toBeTruthy();
      const body = JSON.parse(postCall[1].body);
      expect(body.fotos_urls).toEqual([]);
      expect(body.foto_url).toBeNull();
    });
  });

  it('shows photo capture in Entregado before saving and enforces RN-03 read-only lock after saving Entregado', async () => {
    let savedEntregado = false;
    const fetchSpy = vi.spyOn(api, 'fetchAuth').mockImplementation(async (url, opts) => {
      if (url.includes('/detalle')) {
        return {
          ok: true,
          json: async () => ({
            id: 'TRZ-2026-006-001',
            lote_id: 'TRZ-2026-006',
            estado_actual: savedEntregado ? 'Entregado' : 'Tallado',
            peso_ct: 3.1,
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
            { id: 1, estado_registrado: 'Ingreso', peso_ct: 4.0 },
            { id: 2, estado_registrado: 'Desbaste', peso_ct: 3.5 },
            {
              id: 3,
              estado_registrado: 'Tallado',
              peso_ct: 3.1,
              foto_url: '/uploads/tall1.webp',
              fotos_urls: ['/uploads/tall1.webp'],
            },
          ],
        };
      }
      if (url === '/upload/image' && opts?.method === 'POST') {
        return { ok: true, json: async () => ({ url: '/uploads/ent1.webp' }) };
      }
      if (url.includes('/estado') && opts?.method === 'POST') {
        savedEntregado = true;
        const parsed = JSON.parse(opts.body);
        return {
          ok: true,
          json: async () => ({
            id: 4,
            estado_registrado: 'Entregado',
            peso_ct: 3.1,
            foto_url: parsed.foto_url,
            fotos_urls: parsed.fotos_urls,
          }),
        };
      }
      return { ok: true, json: async () => [] };
    });

    render(
      <MemoryRouter initialEntries={['/trazabilidad/TRZ-2026-006-001']}>
        <Routes>
          <Route path="/trazabilidad/:id" element={<StoneViewer />} />
        </Routes>
      </MemoryRouter>
    );

    const entregadoTab = await screen.findByRole('button', { name: /4\s*Entregado/i });
    fireEvent.click(entregadoTab);

    // Before saving Entregado: capture controls and discard button are visible
    expect(await screen.findByText(/Subir Fotos/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Descartar fotografía 1/i })).toBeInTheDocument();

    const fileInput = document.querySelector('input[type="file"][multiple]');
    fireEvent.change(fileInput, {
      target: { files: [new File(['ent'], 'ent1.jpg', { type: 'image/jpeg' })] },
    });

    await waitFor(() => {
      expect(screen.getByAltText('Piedra Entregado 2')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /Guardar Estado: Entregado/i }));

    await waitFor(() => {
      const postCall = fetchSpy.mock.calls.find(
        ([u, o]) => u.includes('/estado') && o?.method === 'POST'
      );
      expect(postCall).toBeTruthy();
      const body = JSON.parse(postCall[1].body);
      expect(body.estado).toBe('Entregado');
      expect(body.fotos_urls).toEqual(['/uploads/tall1.webp', '/uploads/ent1.webp']);
    });

    // After saving Entregado: RN-03 locks editing and photo controls
    expect(screen.queryByText(/Subir Fotos/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Descartar fotografía/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Habilitar edición/i })).not.toBeInTheDocument();
  });

  it('captures treatment fields in Tallado, inherits them from Desbaste, and displays treatment in history', async () => {
    const fetchSpy = vi.spyOn(api, 'fetchAuth').mockImplementation(async (url, opts) => {
      if (url.includes('/detalle')) {
        return {
          ok: true,
          json: async () => ({
            id: 'TRZ-2026-007-001',
            lote_id: 'TRZ-2026-007',
            estado_actual: 'Desbaste',
            peso_ct: 4.5,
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
            { id: 1, estado_registrado: 'Ingreso', peso_ct: 5.0 },
            {
              id: 2,
              estado_registrado: 'Desbaste',
              peso_ct: 4.5,
              requiere_tratamiento: true,
              tipos_tratamiento: ['Aceite/Resina no endurecida'],
              notas_tratamiento: 'Pre-tratamiento en desbaste',
            },
          ],
        };
      }
      if (url.includes('/estado') && opts?.method === 'POST') {
        const parsed = JSON.parse(opts.body);
        return {
          ok: true,
          json: async () => ({
            id: 3,
            estado_registrado: 'Tallado',
            ...parsed,
          }),
        };
      }
      return { ok: true, json: async () => [] };
    });

    render(
      <MemoryRouter initialEntries={['/trazabilidad/TRZ-2026-007-001']}>
        <Routes>
          <Route path="/trazabilidad/:id" element={<StoneViewer />} />
        </Routes>
      </MemoryRouter>
    );

    // History should show Desbaste treatment info
    expect(await screen.findByText(/Tratamiento: Pre-tratamiento en desbaste/i)).toBeInTheDocument();

    // Advance to Tallado tab
    fireEvent.click(screen.getByRole('button', { name: /3\s*Tallado/i }));

    // Inherited requiere_tratamiento & Aceite/Resina no endurecida
    const reqCheckbox = await screen.findByLabelText(/¿Requiere tratamiento\?/i);
    expect(reqCheckbox).toBeChecked();
    expect(screen.getByLabelText(/Aceite\/Resina no endurecida/i)).toBeChecked();

    // Select an additional treatment type, weight, and notes
    fireEvent.click(screen.getByLabelText(/Resina endurecida/i));
    fireEvent.change(screen.getByLabelText(/Peso posterior al tratamiento \(ct\)/i), {
      target: { value: '4.65' },
    });
    fireEvent.change(screen.getByLabelText(/Notas de tratamiento/i), {
      target: { value: 'Sellado final con resina' },
    });

    fireEvent.click(screen.getByRole('button', { name: /Guardar Estado: Tallado/i }));

    await waitFor(() => {
      const postCall = fetchSpy.mock.calls.find(
        ([u, o]) => u.includes('/estado') && o?.method === 'POST'
      );
      expect(postCall).toBeTruthy();
      const body = JSON.parse(postCall[1].body);
      expect(body.requiere_tratamiento).toBe(true);
      expect(body.tipos_tratamiento).toEqual(['Aceite/Resina no endurecida', 'Resina endurecida']);
      expect(body.peso_post_tratamiento_ct).toBe(4.65);
      expect(body.notas_tratamiento).toBe('Sellado final con resina');
    });
  });
});

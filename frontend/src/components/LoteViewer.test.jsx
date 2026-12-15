import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import LoteViewer from './LoteViewer';
import * as api from '../utils/api';
import { useAuthStore } from '../store/useAuthStore';

vi.mock('./DynamicActorSelect', () => ({
  default: ({ label, onSelect }) => (
    <div>
      <label>{label}</label>
      <button type="button" onClick={() => onSelect('5')}>
        Select {label}
      </button>
    </div>
  ),
}));

const baseLote = {
  id: 'TRZ-2026-010',
  orden_trabajo_id: 'OT-2026-010',
  cliente_id: 1,
  cliente_nombre: 'Esmeraldas SA',
  portador_id: 5,
  portador_nombre: 'Carlos Portador',
  portador_cedula: '10101010',
  tipo_piedra: 'Esmeralda',
  calidad: 'Comercial_A',
  cantidad_piedras: 10,
  peso_total_ct: 50.0,
  piedras_entregadas: 4,
  quilates_entregados: 18.5,
  estado_granel: 'Recibido',
  is_active: 1,
  fecha_registro: '2026-11-01T00:00:00Z',
  valor_por_quilate: 60000,
  total_facturar: 1110000,
  ultima_nota: 'Última entrega parcial verificada',
  qr_token: 'qr-tok-123',
  piedras: [],
  notas: [
    {
      id: 1,
      lote_id: 'TRZ-2026-010',
      autor_id: 2,
      autor_nombre: 'Operador Uno',
      entrega_id: null,
      contenido: 'Nota inicial de proceso',
      fecha_creacion: '2026-11-01T10:00:00Z',
      fecha_actualizacion: '2026-11-01T10:00:00Z',
    },
  ],
  entregas: [
    {
      id: 11,
      lote_id: 'TRZ-2026-010',
      portador_id: 5,
      portador_nombre: 'Carlos Portador',
      portador_cedula: '10101010',
      piedras_entregadas: 4,
      quilates_entregados: 18.5,
      identidad_verificada: true,
      notas: 'Última entrega parcial verificada',
      fecha_entrega: '2026-11-02T12:00:00Z',
    },
  ],
};

describe('LoteViewer component (CR-2026-001)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    globalThis.alert = vi.fn();
    window.print = vi.fn();
    useAuthStore.setState({
      token: 'tok',
      user: { username: 'admin', rol: 'Administrador' },
      isAdmin: true,
    });
  });

  it('transitions to EnProceso, adds/edits notes, and prints Acta without financial values', async () => {
    const fetchSpy = vi.spyOn(api, 'fetchAuth').mockImplementation(async (url, opts) => {
      if (url === '/lotes/TRZ-2026-010' && !opts) {
        return { ok: true, json: async () => baseLote };
      }
      if (url === '/lotes/TRZ-2026-010/estado' && opts?.method === 'PATCH') {
        return { ok: true, json: async () => ({ ...baseLote, estado_granel: 'EnProceso' }) };
      }
      if (url === '/lotes/TRZ-2026-010/notas' && opts?.method === 'POST') {
        return { ok: true, json: async () => ({ id: 2, contenido: 'Nueva nota' }) };
      }
      if (url === '/lotes/TRZ-2026-010/notas/1' && opts?.method === 'PUT') {
        return { ok: true, json: async () => ({ id: 1, contenido: 'Nota editada' }) };
      }
      return { ok: true, json: async () => ({}) };
    });

    render(
      <MemoryRouter initialEntries={['/lotes/TRZ-2026-010']}>
        <Routes>
          <Route path="/lotes/:id" element={<LoteViewer />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('TRZ-2026-010')).toBeInTheDocument();
      expect(screen.getByText('Nota inicial de proceso')).toBeInTheDocument();
    });

    // Transition to EnProceso
    fireEvent.click(screen.getByRole('button', { name: /Pasar a EnProceso/i }));
    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledWith('/lotes/TRZ-2026-010/estado', expect.objectContaining({ method: 'PATCH' }));
    });

    // Add note
    fireEvent.change(screen.getByPlaceholderText(/Agregar nota de proceso/i), {
      target: { value: 'Nueva nota' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Agregar Nota/i }));
    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledWith('/lotes/TRZ-2026-010/notas', expect.objectContaining({ method: 'POST' }));
    });

    // Edit process note
    fireEvent.click(screen.getByRole('button', { name: /^Editar$/i }));
    const editInput = screen.getByDisplayValue('Nota inicial de proceso');
    fireEvent.change(editInput, { target: { value: 'Nota editada' } });
    fireEvent.click(screen.getByRole('button', { name: /^Guardar$/i }));
    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledWith('/lotes/TRZ-2026-010/notas/1', expect.objectContaining({ method: 'PUT' }));
    });

    // Print Acta "Recibido a Satisfacción"
    fireEvent.click(screen.getByRole('button', { name: /Imprimir Acta/i }));
    const acta = await screen.findByTestId('acta-recibido-satisfaccion');
    expect(acta).toHaveTextContent('Acta de Entrega — Recibido a Satisfacción');
    expect(acta).toHaveTextContent('Carlos Portador');
    expect(acta).toHaveTextContent('10101010');
    expect(acta).toHaveTextContent('Cláusula de Deslinde de Responsabilidad');
    expect(acta).not.toHaveTextContent('60000');
    expect(acta).not.toHaveTextContent('1110000');
  });

  it('requires motivo_discrepancia when closing lote with fewer stones than received', async () => {
    vi.spyOn(api, 'fetchAuth').mockResolvedValue({ ok: true, json: async () => baseLote });

    render(
      <MemoryRouter initialEntries={['/lotes/TRZ-2026-010']}>
        <Routes>
          <Route path="/lotes/:id" element={<LoteViewer />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('Registrar Entrega Parcial o Total')).toBeInTheDocument();
    });

    const piedrasInput = document.querySelector('input[type="number"][max="6"]');
    const quilatesInput = document.querySelector('input[type="number"][step="0.01"]');
    fireEvent.change(piedrasInput, { target: { value: '3' } });
    fireEvent.change(quilatesInput, { target: { value: '10' } });

    const checkboxes = screen.getAllByRole('checkbox');
    fireEvent.click(checkboxes[0]); // identidad_verificada
    fireEvent.click(checkboxes[1]); // cerrar_lote

    expect(screen.getByPlaceholderText(/Explica por qué se cierra con menos piedras/i)).toBeInTheDocument();
  });

  it('allows closing an Estimado lote with more or fewer stones without requiring motivo_discrepancia', async () => {
    const estimadoLote = {
      ...baseLote,
      modo_conteo: 'Estimado',
      peso_piedra_muestra_ct: 4.7,
      cantidad_piedras: 319,
      peso_total_ct: 1500,
    };
    const fetchSpy = vi.spyOn(api, 'fetchAuth').mockResolvedValue({ ok: true, json: async () => estimadoLote });

    render(
      <MemoryRouter initialEntries={['/lotes/TRZ-2026-010']}>
        <Routes>
          <Route path="/lotes/:id" element={<LoteViewer />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('Registrar Entrega Parcial o Total')).toBeInTheDocument();
    });

    expect(screen.getByText(/Conteo estimado \(muestra 4\.7 ct\)/i)).toBeInTheDocument();

    const piedrasInput = document.querySelector('input[type="number"][min="0"]');
    const quilatesInput = document.querySelector('input[type="number"][step="0.01"]');
    fireEvent.change(piedrasInput, { target: { value: '350' } });
    fireEvent.change(quilatesInput, { target: { value: '1400' } });

    const checkboxes = screen.getAllByRole('checkbox');
    fireEvent.click(checkboxes[0]); // identidad_verificada
    fireEvent.click(checkboxes[1]); // cerrar_lote

    expect(screen.queryByPlaceholderText(/Explica por qué se cierra con menos piedras/i)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Registrar Entrega' }));

    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledWith(
        '/lotes/TRZ-2026-010/entregas',
        expect.objectContaining({ method: 'POST' })
      );
    });
  });

  it('registers commercial recorte in process, enables extra delivery, and keeps internal recorte notes/photos hidden from printed Acta', async () => {
    const loteConRecortes = {
      ...baseLote,
      aprovechamiento_recortes: true,
      piedras_recortes: 3,
      registros_recortes: [
        {
          id: 5,
          lote_id: 'TRZ-2026-010',
          autor_nombre: 'Tallador Uno',
          cantidad_recortes: 3,
          peso_recortes_ct: 4.5,
          nota: 'SECRETO INTERNO: 3 recortes por fractura interna',
          foto_url: '/uploads/evidencia_recorte_interna.webp',
          fecha_registro: '2026-12-01T15:00:00Z',
        },
      ],
    };
    const fetchSpy = vi.spyOn(api, 'fetchAuth').mockImplementation(async (url, opts) => {
      if (url === '/lotes/TRZ-2026-010' && !opts) {
        return { ok: true, json: async () => loteConRecortes };
      }
      if (url === '/lotes/TRZ-2026-010/recortes' && opts?.method === 'POST') {
        return { ok: true, json: async () => ({ id: 6, nota: 'Nuevo recorte' }) };
      }
      return { ok: true, json: async () => ({}) };
    });

    render(
      <MemoryRouter initialEntries={['/lotes/TRZ-2026-010']}>
        <Routes>
          <Route path="/lotes/:id" element={<LoteViewer />} />
        </Routes>
      </MemoryRouter>
    );

    // 1. Historial interno visible en pantalla pero marcado print:hidden
    const internalSection = await screen.findByTestId('historial-interno-recortes');
    expect(internalSection).toHaveClass('print:hidden');
    expect(internalSection).toHaveTextContent('SECRETO INTERNO: 3 recortes por fractura interna');

    // 2. Modal "Registrar recorte en lote"
    fireEvent.click(screen.getByRole('button', { name: /Registrar recorte en lote/i }));
    const notaRecorte = await screen.findByLabelText(/Nota justificativa obligatoria/i);
    fireEvent.change(notaRecorte, { target: { value: 'Nuevo recorte comercial en proceso' } });
    fireEvent.click(screen.getByRole('button', { name: /Guardar Recorte/i }));

    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledWith(
        '/lotes/TRZ-2026-010/recortes',
        expect.objectContaining({ method: 'POST' })
      );
    });

    // 3. Acta "Recibido a Satisfacción" NUNCA muestra nota interna ni foto de aprovechamiento
    fireEvent.click(screen.getByRole('button', { name: /Imprimir Acta/i }));
    const acta = await screen.findByTestId('acta-recibido-satisfaccion');
    expect(acta).not.toHaveTextContent('SECRETO INTERNO');
    expect(acta.innerHTML).not.toContain('evidencia_recorte_interna.webp');
  });

  it('hides delivery form for Tallador while keeping process notes and recorte button accessible', async () => {
    useAuthStore.setState({
      token: 'tok',
      user: { username: 'tallador', rol: 'Tallador' },
      isAdmin: false,
    });
    vi.spyOn(api, 'fetchAuth').mockResolvedValue({ ok: true, json: async () => baseLote });

    render(
      <MemoryRouter initialEntries={['/lotes/TRZ-2026-010']}>
        <Routes>
          <Route path="/lotes/:id" element={<LoteViewer />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('TRZ-2026-010')).toBeInTheDocument();
    });
    expect(screen.getByRole('button', { name: /Registrar recorte en lote/i })).toBeInTheDocument();
    expect(screen.queryByText('Registrar Entrega Parcial o Total')).not.toBeInTheDocument();
  });

  it('renders and prints Formato Esmeralda Fina for Operador and persists scheduling/approval dates', async () => {
    const finaLote = {
      ...baseLote,
      id: 'TRZ-2026-099',
      calidad: 'Fina',
      cliente_nombre: 'Joyería Central',
      responsable_nombre: 'Operador Recepción',
      orden_trabajo_id: 'OT-2026-050',
      orden_fecha_recepcion: '2026-12-14T10:00:00Z',
      piedras: [
        { id: 'TRZ-2026-099-001', estado_actual: 'Ingreso', peso_ct: 3.4, plan_corte: 'Talla Esmeralda', piedra_padre_id: null },
        { id: 'TRZ-2026-099-001R1', estado_actual: 'Desbaste', peso_ct: 0.8, plan_corte: 'Gota', piedra_padre_id: 'TRZ-2026-099-001' },
      ],
    };

    const fetchSpy = vi.spyOn(api, 'fetchAuth').mockImplementation(async (url, opts) => {
      if (url === '/lotes/TRZ-2026-099') {
        return { ok: true, json: async () => finaLote };
      }
      if (url === '/lotes/TRZ-2026-099/piedras-qr') {
        return {
          ok: true,
          json: async () => [
            { id: 'TRZ-2026-099-001', qr_token: 'qr1' },
            { id: 'TRZ-2026-099-001R1', qr_token: 'qr2' },
          ],
        };
      }
      if (url === '/lotes/TRZ-2026-099/programacion-desbaste' && opts?.method === 'PATCH') {
        return {
          ok: true,
          json: async () => ({
            ...finaLote,
            fecha_programada_desbaste: '2026-12-20T00:00:00Z',
            fecha_aprobacion_talla: '2026-12-15T00:00:00Z',
            aprobacion_talla_medio: 'Presencial',
          }),
        };
      }
      return { ok: true, json: async () => ({}) };
    });

    render(
      <MemoryRouter initialEntries={['/lotes/TRZ-2026-099']}>
        <Routes>
          <Route path="/lotes/:id" element={<LoteViewer />} />
        </Routes>
      </MemoryRouter>
    );

    const openBtn = await screen.findByRole('button', { name: /Formato Esmeralda Fina/i });
    fireEvent.click(openBtn);

    const formato = await screen.findByTestId('formato-lote-fina');
    expect(formato).toHaveTextContent('Joyería Central');
    expect(formato).toHaveTextContent('Operador Recepción');
    expect(formato).toHaveTextContent('OT-2026-050');
    expect(formato).toHaveTextContent('TRZ-2026-099-001');
    expect(formato).toHaveTextContent('Recorte de TRZ-2026-099-001');
    expect(formato).toHaveTextContent('presencial o por vía telefónica');

    fireEvent.change(screen.getByLabelText(/Fecha Programada Desbaste/i), { target: { value: '2026-12-20' } });
    fireEvent.change(screen.getByLabelText(/Canal de Aprobación/i), { target: { value: 'Presencial' } });
    fireEvent.change(screen.getByLabelText(/Fecha de Aprobación/i), { target: { value: '2026-12-15' } });
    fireEvent.click(screen.getByRole('button', { name: /Guardar Fechas/i }));

    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledWith(
        '/lotes/TRZ-2026-099/programacion-desbaste',
        expect.objectContaining({ method: 'PATCH' })
      );
    });

    fireEvent.click(screen.getByRole('button', { name: /Imprimir Formato/i }));
    expect(window.print).toHaveBeenCalled();
  });
});

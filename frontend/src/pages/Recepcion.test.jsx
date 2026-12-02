import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import Recepcion from './Recepcion';
import * as api from '../utils/api';
import { useAuthStore } from '../store/useAuthStore';
import { useToastStore } from '../store/useToastStore';

vi.mock('../components/DynamicActorSelect', () => ({
  default: ({ label, onSelect }) => (
    <div>
      <label>{label}</label>
      <button type="button" onClick={() => onSelect('1')}>
        Select {label}
      </button>
    </div>
  ),
}));

describe('Recepcion page (OT-first 2-step flow - CR-2026-001)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    useToastStore.getState().clearToasts();
    useAuthStore.setState({
      token: 'tok',
      user: { username: 'admin', rol: 'Administrador' },
      isAdmin: true,
    });
  });

  it('shows validation toast when opening OT without cliente_id', async () => {
    vi.spyOn(api, 'fetchAuth').mockResolvedValue({ ok: true, json: async () => [] });

    render(
      <MemoryRouter>
        <Recepcion />
      </MemoryRouter>
    );

    const openOtBtn = await screen.findByRole('button', { name: /abrir orden de trabajo/i });
    fireEvent.click(openOtBtn);

    const toasts = useToastStore.getState().toasts;
    expect(toasts).toHaveLength(1);
    expect(toasts[0].type).toBe('warning');
    expect(toasts[0].message).toContain('Cliente (Dueño)');
  });

  it('opens OT with only cliente_id and registers a lote with responsable_id, portador_id, valor_por_quilate (Admin) and optional foto', async () => {
    const fetchSpy = vi.spyOn(api, 'fetchAuth').mockImplementation(async (url, opts) => {
      if (url.startsWith('/ordenes/?estado=Abierta')) {
        return { ok: true, json: async () => [] };
      }
      if (url === '/ordenes/' && opts?.method === 'POST') {
        return {
          ok: true,
          json: async () => ({
            id: 'OT-2026-010',
            cliente_id: 1,
            estado: 'Abierta',
          }),
        };
      }
      if (url === '/upload/image' && opts?.method === 'POST') {
        return {
          ok: true,
          json: async () => ({ url: '/uploads/lote_test.webp' }),
        };
      }
      if (url === '/lotes/' && opts?.method === 'POST') {
        return {
          ok: true,
          json: async () => ({
            id: 'TRZ-2026-010',
            orden_trabajo_id: 'OT-2026-010',
            tipo_piedra: 'Esmeralda',
            calidad: 'Fina',
            piedras_generadas: [
              { id: '101', qr_token: 'tok1' },
              { id: '102', qr_token: 'tok2' },
            ],
          }),
        };
      }
      return { ok: true, json: async () => ({}) };
    });

    render(
      <MemoryRouter>
        <Recepcion />
      </MemoryRouter>
    );

    // Step 1: Open OT with cliente_id + RUCOM digits (prefix RUCOM- attached automatically)
    const rucomInput = screen.getByLabelText(/RUCOM/i);
    expect(screen.getByText('RUCOM-')).toBeInTheDocument();
    fireEvent.change(rucomInput, { target: { value: '987654321' } });
    fireEvent.click(screen.getByRole('button', { name: /select cliente/i }));
    fireEvent.click(screen.getByRole('button', { name: /abrir orden de trabajo/i }));

    // Step 2: Register Lote inside OT
    await waitFor(() => {
      expect(screen.getByText(/Paso 2: Registrar Lote en OT-2026-010/i)).toBeInTheDocument();
    });
    const otCall = fetchSpy.mock.calls.find(([url, opts]) => url === '/ordenes/' && opts?.method === 'POST');
    expect(JSON.parse(otCall[1].body).rucom).toBe('RUCOM-987654321');

    // Admin sees valor_por_quilate
    const valorInput = screen.getByLabelText(/Valor por Quilate COP/i);
    expect(valorInput).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /select operador que recibe/i }));
    fireEvent.click(screen.getByRole('button', { name: /select portador que entrega/i }));

    const numberInputs = document.querySelectorAll('input[type="number"]');
    fireEvent.change(numberInputs[0], { target: { value: '2' } });
    fireEvent.change(numberInputs[1], { target: { value: '5.5' } });
    fireEvent.change(valorInput, { target: { value: '75000' } });

    expect(screen.getByText(/Estimado lote: \$412,500\.00 COP/i)).toBeInTheDocument();

    // Upload optional photo
    const fileInput = document.querySelector('input[type="file"]');
    const file = new File(['img'], 'lote.png', { type: 'image/png' });
    fireEvent.change(fileInput, { target: { files: [file] } });

    await waitFor(() => {
      expect(screen.getByAltText('Vista previa del lote')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /registrar lote/i }));
    fireEvent.click(screen.getByRole('button', { name: /confirmar/i }));

    await waitFor(() => {
      expect(screen.getByText(/Lote Agregado a OT-2026-010/i)).toBeInTheDocument();
      expect(screen.getByText('101')).toBeInTheDocument();
      expect(screen.getByText('102')).toBeInTheDocument();
    });

    const loteCall = fetchSpy.mock.calls.find(([url, opts]) => url === '/lotes/' && opts?.method === 'POST');
    expect(loteCall).toBeDefined();
    const sentBody = JSON.parse(loteCall[1].body);
    expect(sentBody.responsable_id).toBe(1);
    expect(sentBody.portador_id).toBe(1);
    expect(sentBody.valor_por_quilate).toBe(75000);
    expect(sentBody.foto_url).toBe('/uploads/lote_test.webp');
  });

  it('hides valor_por_quilate in Step 2 for non-Admin users', async () => {
    useAuthStore.setState({
      token: 'tok',
      user: { username: 'operador', rol: 'Operador' },
      isAdmin: false,
    });

    vi.spyOn(api, 'fetchAuth').mockImplementation(async (url, opts) => {
      if (url.startsWith('/ordenes/?estado=Abierta')) {
        return { ok: true, json: async () => [] };
      }
      if (url === '/ordenes/' && opts?.method === 'POST') {
        return {
          ok: true,
          json: async () => ({ id: 'OT-2026-011', cliente_id: 1, estado: 'Abierta' }),
        };
      }
      return { ok: true, json: async () => ({}) };
    });

    render(
      <MemoryRouter>
        <Recepcion />
      </MemoryRouter>
    );

    fireEvent.click(screen.getByRole('button', { name: /select cliente/i }));
    fireEvent.click(screen.getByRole('button', { name: /abrir orden de trabajo/i }));

    await waitFor(() => {
      expect(screen.getByText(/Paso 2: Registrar Lote en OT-2026-011/i)).toBeInTheDocument();
    });

    expect(screen.queryByPlaceholderText('Ej: 60000')).not.toBeInTheDocument();
  });
});

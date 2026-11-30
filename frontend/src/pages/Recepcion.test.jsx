import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import Recepcion from './Recepcion';
import * as api from '../utils/api';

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

describe('Recepcion page (OT-first 2-step flow)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    globalThis.alert = vi.fn();
  });

  it('shows validation alert when opening OT without required actor fields', async () => {
    vi.spyOn(api, 'fetchAuth').mockResolvedValue({ ok: true, json: async () => [] });

    render(
      <MemoryRouter>
        <Recepcion />
      </MemoryRouter>
    );

    const openOtBtn = await screen.findByRole('button', { name: /abrir orden de trabajo/i });
    fireEvent.click(openOtBtn);

    expect(globalThis.alert).toHaveBeenCalledWith(
      expect.stringContaining('Faltan los siguientes datos obligatorios')
    );
  });

  it('opens OT first and then registers a lote inside that OT', async () => {
    vi.spyOn(api, 'fetchAuth').mockImplementation(async (url, opts) => {
      if (url.startsWith('/ordenes/?estado=Abierta')) {
        return { ok: true, json: async () => [] };
      }
      if (url === '/ordenes/' && opts?.method === 'POST') {
        return {
          ok: true,
          json: async () => ({
            id: 'OT-2026-010',
            cliente_id: 1,
            responsable_recepcion_id: 1,
            estado: 'Abierta',
          }),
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

    // Step 1: Open OT
    fireEvent.click(screen.getByRole('button', { name: /select cliente/i }));
    fireEvent.click(screen.getByRole('button', { name: /select responsable de entrega/i }));
    fireEvent.click(screen.getByRole('button', { name: /select operador/i }));
    fireEvent.click(screen.getByRole('button', { name: /abrir orden de trabajo/i }));

    // Step 2: Register Lote inside OT
    await waitFor(() => {
      expect(screen.getByText(/Paso 2: Registrar Lote en OT-2026-010/i)).toBeInTheDocument();
    });

    const numberInputs = document.querySelectorAll('input[type="number"]');
    fireEvent.change(numberInputs[0], { target: { value: '2' } });
    fireEvent.change(numberInputs[1], { target: { value: '5.5' } });

    fireEvent.click(screen.getByRole('button', { name: /registrar lote/i }));
    fireEvent.click(screen.getByRole('button', { name: /confirmar/i }));

    await waitFor(() => {
      expect(screen.getByText(/Lote Agregado a OT-2026-010/i)).toBeInTheDocument();
      expect(screen.getByText('101')).toBeInTheDocument();
      expect(screen.getByText('102')).toBeInTheDocument();
    });
  });
});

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

describe('Recepcion page', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    globalThis.alert = vi.fn();
  });

  it('shows validation alert when required fields are missing', () => {
    render(
      <MemoryRouter>
        <Recepcion />
      </MemoryRouter>
    );

    const submitBtn = screen.getByRole('button', { name: /registrar lote/i });
    fireEvent.click(submitBtn);

    expect(globalThis.alert).toHaveBeenCalledWith(
      expect.stringContaining('Faltan los siguientes datos obligatorios')
    );
  });

  it('submits lote and renders generated QR summary', async () => {
    vi.spyOn(api, 'fetchAuth').mockResolvedValue({
      ok: true,
      json: async () => ({
        id: 10,
        codigo_lote: 'TRZ-2026-010',
        cantidad_piedras: 2,
        peso_total_ct: 5.5,
        piedras_generadas: [
          { id: 101, codigo_piedra: 'TRZ-2026-010-001', qr_token: 'tok1' },
          { id: 102, codigo_piedra: 'TRZ-2026-010-002', qr_token: 'tok2' },
        ],
      }),
    });

    render(
      <MemoryRouter>
        <Recepcion />
      </MemoryRouter>
    );

    fireEvent.click(screen.getByRole('button', { name: /select cliente/i }));
    fireEvent.click(screen.getByRole('button', { name: /select operador/i }));

    const numberInputs = document.querySelectorAll('input[type="number"]');
    fireEvent.change(numberInputs[0], { target: { value: '2' } });
    fireEvent.change(numberInputs[1], { target: { value: '5.5' } });

    fireEvent.click(screen.getByRole('button', { name: /registrar lote/i }));
    fireEvent.click(screen.getByRole('button', { name: /confirmar/i }));

    await waitFor(() => {
      expect(screen.getByText(/lote generado exitosamente/i)).toBeInTheDocument();
      expect(screen.getByText('101')).toBeInTheDocument();
      expect(screen.getByText('102')).toBeInTheDocument();
    });
  });
});

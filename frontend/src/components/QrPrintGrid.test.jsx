import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import QrPrintGrid from './QrPrintGrid';

describe('QrPrintGrid', () => {
  it('renders compact dashed grid with code, QR, and weight when pesoCt is provided', () => {
    const items = [
      {
        id: 'TRZ-2026-001-001',
        qrValue: 'https://example.com/trazabilidad/TRZ-2026-001-001?token=abc',
        pesoCt: 2.35,
      },
      {
        id: 'TRZ-2026-001-002',
        qrValue: 'https://example.com/trazabilidad/TRZ-2026-001-002?token=def',
        pesoCt: 1.8,
      },
    ];

    render(<QrPrintGrid items={items} />);

    const grid = screen.getByTestId('qr-print-grid');
    expect(grid.className).toContain('gap-0');
    expect(grid.className).toContain('border-dashed');
    expect(grid.className).toContain('print:grid-cols-5');

    expect(screen.getByText('TRZ-2026-001-001')).toBeInTheDocument();
    expect(screen.getByText('2.35 ct')).toBeInTheDocument();
    expect(screen.getByText('TRZ-2026-001-002')).toBeInTheDocument();
    expect(screen.getByText('1.8 ct')).toBeInTheDocument();
  });

  it('omits weight cleanly when only code and QR are available', () => {
    const items = [
      {
        id: 'TRZ-2026-002-001',
        qrValue: 'https://example.com/trazabilidad/TRZ-2026-002-001',
        pesoCt: null,
      },
    ];

    render(<QrPrintGrid items={items} />);

    expect(screen.getByText('TRZ-2026-002-001')).toBeInTheDocument();
    expect(screen.queryByText(/\bct\b/)).not.toBeInTheDocument();
  });

  it('renders optional badge, subtitle, and screen-only action', () => {
    const items = [
      {
        id: 'TRZ-2026-003-001',
        qrValue: 'https://example.com/trazabilidad/TRZ-2026-003-001',
        pesoCt: 0.75,
        badge: 'Recorte',
        subtitle: 'Esmeralda',
        action: <button type="button">Abrir</button>,
      },
    ];

    render(<QrPrintGrid items={items} />);

    expect(screen.getByText('Recorte')).toBeInTheDocument();
    expect(screen.getByText('Esmeralda')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Abrir' })).toBeInTheDocument();
  });
});

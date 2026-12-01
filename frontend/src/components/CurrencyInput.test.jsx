import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import CurrencyInput from './CurrencyInput';

describe('CurrencyInput component', () => {
  it('renders formatted value when blurred and raw numeric value when focused', () => {
    render(
      <CurrencyInput
        id="precio"
        aria-label="Precio COP"
        value="60000"
        onChange={() => {}}
      />
    );

    const input = screen.getByLabelText('Precio COP');
    expect(input).toHaveAttribute('type', 'text');
    expect(input).toHaveAttribute('inputMode', 'decimal');
    expect(input).toHaveAttribute('placeholder', 'Ej: $60,000.00 COP');
    expect(input).toHaveValue('$60,000.00 COP');

    fireEvent.focus(input);
    expect(input).toHaveValue('60000');

    fireEvent.blur(input);
    expect(input).toHaveValue('$60,000.00 COP');
  });

  it('emits clean numeric string immediately onChange without waiting for blur', () => {
    const handleChange = vi.fn();
    render(
      <CurrencyInput
        id="precio"
        aria-label="Precio COP"
        value=""
        onChange={handleChange}
      />
    );

    const input = screen.getByLabelText('Precio COP');
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: '$75,000.50 COP' } });

    expect(handleChange).toHaveBeenCalledWith('75000.50');
  });

  it('supports disabled, custom placeholder, and className props', () => {
    render(
      <CurrencyInput
        id="precio-custom"
        aria-label="Precio Custom"
        placeholder="Ingrese monto"
        disabled
        className="custom-class"
        value=""
        onChange={() => {}}
      />
    );

    const input = screen.getByLabelText('Precio Custom');
    expect(input).toBeDisabled();
    expect(input).toHaveAttribute('placeholder', 'Ingrese monto');
    expect(input).toHaveClass('custom-class');
    expect(input).toHaveValue('');
  });
});

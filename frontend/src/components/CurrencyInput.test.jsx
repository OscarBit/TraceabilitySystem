import { describe, it, expect, vi } from 'vitest';
import { useState } from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import CurrencyInput from './CurrencyInput';

describe('CurrencyInput component', () => {
  it('formats live with $ and commas while focused and appends .00 COP on blur if unspecified', () => {
    function Controlled() {
      const [val, setVal] = useState('10000');
      return <CurrencyInput id="precio" aria-label="Precio COP" value={val} onChange={setVal} />;
    }
    render(<Controlled />);

    const input = screen.getByLabelText('Precio COP');
    expect(input).toHaveAttribute('type', 'text');
    expect(input).toHaveAttribute('inputMode', 'decimal');
    expect(input).toHaveAttribute('placeholder', 'Ej: $60,000.00 COP');
    expect(input).toHaveValue('$10,000.00 COP');

    fireEvent.focus(input);
    expect(input).toHaveValue('$10,000');

    fireEvent.change(input, { target: { value: '25000' } });
    expect(input).toHaveValue('$25,000');

    fireEvent.blur(input);
    expect(input).toHaveValue('$25,000.00 COP');
  });

  it('preserves user-specified decimals live and formats cleanly on blur', () => {
    function Controlled() {
      const [val, setVal] = useState('');
      return <CurrencyInput id="precio-dec" aria-label="Precio Dec" value={val} onChange={setVal} />;
    }
    render(<Controlled />);

    const input = screen.getByLabelText('Precio Dec');
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: '10000.' } });
    expect(input).toHaveValue('$10,000.');

    fireEvent.change(input, { target: { value: '$10,000.5' } });
    expect(input).toHaveValue('$10,000.5');

    fireEvent.blur(input);
    expect(input).toHaveValue('$10,000.50 COP');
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

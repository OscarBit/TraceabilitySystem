import { describe, it, expect, vi } from 'vitest';
import { useState } from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import RucomInput from './RucomInput';

describe('RucomInput component', () => {
  it('renders fixed RUCOM- prefix and strips prefix from displayed number', () => {
    render(
      <RucomInput
        id="rucom"
        aria-label="RUCOM"
        value="RUCOM-987654321"
        onChange={() => {}}
      />
    );

    expect(screen.getByText('RUCOM-')).toBeInTheDocument();
    const input = screen.getByLabelText('RUCOM');
    expect(input).toHaveValue('987654321');
    expect(input).toHaveAttribute('inputMode', 'numeric');
  });

  it('accepts only digits, handles pasted RUCOM- strings, and emits RUCOM-prefixed values', () => {
    const handleChange = vi.fn();
    function Controlled() {
      const [val, setVal] = useState('');
      return (
        <RucomInput
          id="rucom"
          aria-label="RUCOM"
          value={val}
          onChange={(next) => {
            setVal(next);
            handleChange(next);
          }}
        />
      );
    }
    render(<Controlled />);

    const input = screen.getByLabelText('RUCOM');
    fireEvent.change(input, { target: { value: '123abc456' } });
    expect(handleChange).toHaveBeenLastCalledWith('RUCOM-123456');
    expect(input).toHaveValue('123456');

    fireEvent.change(input, { target: { value: 'RUCOM-987654321012' } });
    expect(handleChange).toHaveBeenLastCalledWith('RUCOM-987654321012');
    expect(input).toHaveValue('987654321012');

    fireEvent.change(input, { target: { value: '' } });
    expect(handleChange).toHaveBeenLastCalledWith('');
    expect(input).toHaveValue('');
  });
});

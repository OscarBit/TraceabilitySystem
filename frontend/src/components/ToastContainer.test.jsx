import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import ToastContainer from './ToastContainer';
import { useToastStore } from '../store/useToastStore';

describe('ToastContainer & useToastStore', () => {
  beforeEach(() => {
    useToastStore.getState().clearToasts();
  });

  afterEach(() => {
    vi.useRealTimers();
    useToastStore.getState().clearToasts();
  });

  it('renders nothing when there are no toasts', () => {
    const { container } = render(<ToastContainer />);
    expect(container.firstChild).toBeNull();
  });

  it('renders toast with role="status", aria-live="polite", title, message, and closes on button click', () => {
    render(<ToastContainer />);

    act(() => {
      useToastStore.getState().addToast({
        type: 'error',
        title: 'Error de validación',
        message: 'El peso excede el límite del lote',
        duration: 0,
      });
    });

    const toast = screen.getByRole('status');
    expect(toast).toHaveAttribute('aria-live', 'polite');
    expect(screen.getByText('Error de validación')).toBeInTheDocument();
    expect(screen.getByText('El peso excede el límite del lote')).toBeInTheDocument();

    const closeBtn = screen.getByRole('button', { name: 'Cerrar notificación' });
    fireEvent.click(closeBtn);

    expect(screen.queryByText('El peso excede el límite del lote')).not.toBeInTheDocument();
  });

  it('renders differentiated styles for error, warning, success, and info', () => {
    render(<ToastContainer />);

    act(() => {
      useToastStore.getState().addToast({ type: 'error', message: 'Msg Error', duration: 0 });
      useToastStore.getState().addToast({ type: 'warning', message: 'Msg Warning', duration: 0 });
      useToastStore.getState().addToast({ type: 'success', message: 'Msg Success', duration: 0 });
      useToastStore.getState().addToast({ type: 'info', message: 'Msg Info', duration: 0 });
    });

    const statuses = screen.getAllByRole('status');
    expect(statuses).toHaveLength(4);
    expect(statuses[0].className).toMatch(/red/);
    expect(statuses[1].className).toMatch(/amber|yellow/);
    expect(statuses[2].className).toMatch(/emerald/);
    expect(statuses[3].className).toMatch(/blue/);
  });

  it('auto-removes toast after duration', () => {
    vi.useFakeTimers();
    render(<ToastContainer />);

    act(() => {
      useToastStore.getState().addToast({
        type: 'success',
        message: 'Guardado temporal',
        duration: 3000,
      });
    });

    expect(screen.getByText('Guardado temporal')).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(3000);
    });

    expect(screen.queryByText('Guardado temporal')).not.toBeInTheDocument();
  });

  it('clearToasts removes all active toasts', () => {
    render(<ToastContainer />);

    act(() => {
      useToastStore.getState().addToast({ type: 'info', message: 'Uno', duration: 0 });
      useToastStore.getState().addToast({ type: 'info', message: 'Dos', duration: 0 });
    });

    expect(screen.getAllByRole('status')).toHaveLength(2);

    act(() => {
      useToastStore.getState().clearToasts();
    });

    expect(screen.queryAllByRole('status')).toHaveLength(0);
  });
});

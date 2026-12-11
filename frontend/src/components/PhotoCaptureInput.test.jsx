import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import PhotoCaptureInput from './PhotoCaptureInput';
import * as api from '../utils/api';

describe('PhotoCaptureInput', () => {
  const originalMediaDevices = navigator.mediaDevices;

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    Object.defineProperty(navigator, 'mediaDevices', {
      value: originalMediaDevices,
      configurable: true,
    });
  });

  it('renders camera and file upload controls with a mounted file input', () => {
    render(<PhotoCaptureInput value="" onChange={vi.fn()} />);
    expect(screen.getByRole('button', { name: /tomar foto/i })).toBeInTheDocument();
    expect(screen.getByText(/subir fotografía/i)).toBeInTheDocument();
    expect(document.querySelector('input[type="file"]')).toBeInTheDocument();
  });

  it('requests camera permission via getUserMedia and stops tracks when cancelled', async () => {
    const stopMock = vi.fn();
    const getUserMediaMock = vi.fn().mockResolvedValue({
      getTracks: () => [{ stop: stopMock }],
    });
    Object.defineProperty(navigator, 'mediaDevices', {
      value: { getUserMedia: getUserMediaMock },
      configurable: true,
    });

    render(<PhotoCaptureInput value="" onChange={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: /tomar foto/i }));

    await waitFor(() => {
      expect(getUserMediaMock).toHaveBeenCalledWith(
        expect.objectContaining({ video: expect.any(Object) })
      );
      expect(screen.getByRole('button', { name: /capturar/i })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /cancelar/i }));
    expect(stopMock).toHaveBeenCalled();
  });

  it('shows clear message when camera permission is denied', async () => {
    const getUserMediaMock = vi.fn().mockRejectedValue(
      Object.assign(new Error('Permission denied'), { name: 'NotAllowedError' })
    );
    Object.defineProperty(navigator, 'mediaDevices', {
      value: { getUserMedia: getUserMediaMock },
      configurable: true,
    });

    const onError = vi.fn();
    render(<PhotoCaptureInput value="" onChange={vi.fn()} onError={onError} />);
    fireEvent.click(screen.getByRole('button', { name: /tomar foto/i }));

    await waitFor(() => {
      expect(onError).toHaveBeenCalledWith(
        expect.stringMatching(/permiso.*cámara/i)
      );
    });
  });

  it('reports HTTP 413 error message instead of generic connection error', async () => {
    vi.spyOn(api, 'fetchAuth').mockResolvedValue({
      ok: false,
      status: 413,
      json: async () => ({ detail: 'La imagen supera el límite máximo permitido de 10 MB' }),
    });

    const onError = vi.fn();
    render(<PhotoCaptureInput value="" onChange={vi.fn()} onError={onError} />);

    const input = document.querySelector('input[type="file"]');
    const file = new File(['img'], 'big.jpg', { type: 'image/jpeg' });
    fireEvent.change(input, { target: { files: [file] } });

    await waitFor(() => {
      expect(onError).toHaveBeenCalledWith(
        expect.stringMatching(/supera el límite|demasiado grande/i)
      );
    });
  });
});

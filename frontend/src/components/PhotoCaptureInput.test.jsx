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

  it('keeps uploadLabel when multiple=true and tolerates partial upload failures', async () => {
    vi.spyOn(api, 'fetchAuth').mockImplementation(async (_url, opts) => {
      const file = opts.body?.get('file');
      if (file?.name === 'fail.jpg') {
        return { ok: false, status: 413, json: async () => ({ detail: 'Demasiado grande' }) };
      }
      return { ok: true, json: async () => ({ url: `/uploads/${file?.name}.webp` }) };
    });

    const onChange = vi.fn();
    const onError = vi.fn();
    render(
      <PhotoCaptureInput
        multiple
        value="/uploads/existing.webp"
        uploadLabel="Subir Fotos"
        changeLabel="Cambiar Foto"
        onChange={onChange}
        onError={onError}
      />
    );

    expect(screen.getByText('Subir Fotos')).toBeInTheDocument();
    expect(screen.queryByText('Cambiar Foto')).not.toBeInTheDocument();

    const input = document.querySelector('input[type="file"][multiple]');
    expect(input).toBeInTheDocument();
    fireEvent.change(input, {
      target: {
        files: [
          new File(['1'], 'ok1.jpg', { type: 'image/jpeg' }),
          new File(['2'], 'fail.jpg', { type: 'image/jpeg' }),
          new File(['3'], 'ok2.jpg', { type: 'image/jpeg' }),
        ],
      },
    });

    await waitFor(() => {
      expect(onChange).toHaveBeenCalledWith('/uploads/ok1.jpg.webp');
      expect(onChange).toHaveBeenCalledWith('/uploads/ok2.jpg.webp');
      expect(onError).toHaveBeenCalledTimes(1);
    });
  });

  it('explicitly accepts .heic and .heif files in file inputs and uploads raw HEIC files', async () => {
    const fetchSpy = vi.spyOn(api, 'fetchAuth').mockResolvedValue({
      ok: true,
      json: async () => ({ url: '/uploads/converted_iphone.webp' }),
    });

    const onChange = vi.fn();
    render(<PhotoCaptureInput value="" onChange={onChange} />);

    const inputs = Array.from(document.querySelectorAll('input[type="file"]'));
    expect(inputs.length).toBeGreaterThanOrEqual(2);
    inputs.forEach((inp) => {
      expect(inp.getAttribute('accept')).toBe('image/*,.heic,.heif');
    });

    const heicFile = new File(['heic-binary'], 'IMG_0099.HEIC', { type: 'application/octet-stream' });
    fireEvent.change(inputs[0], { target: { files: [heicFile] } });

    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledWith(
        '/upload/image',
        expect.objectContaining({ method: 'POST', body: expect.any(FormData) })
      );
      expect(onChange).toHaveBeenCalledWith('/uploads/converted_iphone.webp');
    });
  });
});

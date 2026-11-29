import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import Login from './Login';
import { useAuthStore } from '../store/useAuthStore';

const mockNavigate = vi.fn();
vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual('react-router-dom');
  return { ...actual, useNavigate: () => mockNavigate };
});

describe('Login component', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    mockNavigate.mockReset();
    localStorage.clear();
    useAuthStore.getState().logout();
  });

  it('renders username and password inputs', () => {
    render(
      <MemoryRouter>
        <Login />
      </MemoryRouter>
    );
    expect(screen.getByPlaceholderText('Ej. admin')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /continuar/i })).toBeInTheDocument();
  });

  it('logs in successfully and navigates to /', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        access_token: 'tok-123',
        user: { username: 'admin', rol: 'Administrador' },
      }),
    });

    render(
      <MemoryRouter>
        <Login />
      </MemoryRouter>
    );

    fireEvent.change(screen.getByPlaceholderText('Ej. admin'), { target: { value: 'admin' } });
    fireEvent.change(document.querySelector('input[type="password"]'), { target: { value: 'secret' } });
    fireEvent.click(screen.getByRole('button', { name: /continuar/i }));

    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith('/');
      expect(useAuthStore.getState().token).toBe('tok-123');
    });
  });

  it('transitions to step 2 when 2FA_REQUIRED is returned', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 403,
      json: async () => ({ detail: '2FA_REQUIRED' }),
    });

    render(
      <MemoryRouter>
        <Login />
      </MemoryRouter>
    );

    fireEvent.change(screen.getByPlaceholderText('Ej. admin'), { target: { value: 'admin' } });
    fireEvent.change(document.querySelector('input[type="password"]'), { target: { value: 'secret' } });
    fireEvent.click(screen.getByRole('button', { name: /continuar/i }));

    await waitFor(() => {
      expect(screen.getByText(/código de 6 dígitos/i)).toBeInTheDocument();
    });
  });
});

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { fetchAuth } from './api';
import { useAuthStore } from '../store/useAuthStore';

describe('fetchAuth', () => {
  const originalLocation = window.location;

  beforeEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
    useAuthStore.setState({ token: null, user: null });
    delete window.location;
    window.location = { href: '', pathname: '/' };
    globalThis.alert = vi.fn();
  });

  afterEach(() => {
    window.location = originalLocation;
  });

  it('injects Bearer token, Content-Type JSON, and prefixes /api on relative URLs', async () => {
    useAuthStore.setState({ token: 'test-jwt' });
    const mockFetch = vi.fn().mockResolvedValue({ status: 200, ok: true });
    globalThis.fetch = mockFetch;

    await fetchAuth('/lotes/');

    expect(mockFetch).toHaveBeenCalledWith('/api/lotes/', {
      headers: {
        Authorization: 'Bearer test-jwt',
        'Content-Type': 'application/json',
      },
    });
  });

  it('does not override Content-Type when body is FormData', async () => {
    useAuthStore.setState({ token: 'test-jwt' });
    const mockFetch = vi.fn().mockResolvedValue({ status: 200, ok: true });
    globalThis.fetch = mockFetch;
    const formData = new FormData();

    await fetchAuth('/api/upload', { method: 'POST', body: formData });

    const [, fetchOptions] = mockFetch.mock.calls[0];
    expect(fetchOptions.headers['Content-Type']).toBeUndefined();
    expect(mockFetch.mock.calls[0][0]).toBe('/api/upload');
  });

  it('logs out and redirects to /login on 401 response', async () => {
    const logoutSpy = vi.fn();
    useAuthStore.setState({ token: 'expired', logout: logoutSpy });
    globalThis.fetch = vi.fn().mockResolvedValue({ status: 401 });

    await fetchAuth('/piedras/1');

    expect(logoutSpy).toHaveBeenCalledTimes(1);
    expect(window.location.href).toBe('/login');
  });

  it('throws 2FA_REQUIRED on 403 with detail 2FA_REQUIRED', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      status: 403,
      clone: () => ({
        json: async () => ({ detail: '2FA_REQUIRED' }),
      }),
    });

    await expect(fetchAuth('/dashboard/stats')).rejects.toThrow('2FA_REQUIRED');
  });
});

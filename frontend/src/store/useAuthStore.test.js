import { describe, it, expect, beforeEach } from 'vitest';
import { useAuthStore } from './useAuthStore';

describe('useAuthStore', () => {
  beforeEach(() => {
    localStorage.clear();
    useAuthStore.getState().logout();
  });

  it('sets token, user, isAuthenticated, and isAdmin for Administrador', () => {
    useAuthStore.getState().setAuth('jwt-123', { username: 'admin', rol: 'Administrador' });

    const state = useAuthStore.getState();
    expect(state.token).toBe('jwt-123');
    expect(state.user).toEqual({ username: 'admin', rol: 'Administrador' });
    expect(state.isAuthenticated).toBe(true);
    expect(state.isAdmin).toBe(true);
    expect(localStorage.getItem('token')).toBe('jwt-123');
  });

  it('sets isAdmin to false for Operador role', () => {
    useAuthStore.getState().setAuth('jwt-456', { username: 'op1', rol: 'Operador' });

    const state = useAuthStore.getState();
    expect(state.isAuthenticated).toBe(true);
    expect(state.isAdmin).toBe(false);
  });

  it('clears state and localStorage on logout', () => {
    useAuthStore.getState().setAuth('jwt-123', { username: 'admin', rol: 'Administrador' });
    useAuthStore.getState().logout();

    const state = useAuthStore.getState();
    expect(state.token).toBeNull();
    expect(state.user).toBeNull();
    expect(state.isAuthenticated).toBe(false);
    expect(state.isAdmin).toBe(false);
    expect(localStorage.getItem('token')).toBeNull();
  });
});

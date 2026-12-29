import { describe, it, expect } from 'vitest';
import { resolveAppBaseUrl, isLocalhostOrigin } from './appUrl';

describe('appUrl', () => {
  it('detects localhost and 127.0.0.1 origins', () => {
    expect(isLocalhostOrigin('http://localhost:5173')).toBe(true);
    expect(isLocalhostOrigin('http://127.0.0.1:8000')).toBe(true);
    expect(isLocalhostOrigin('http://192.168.1.50:5173')).toBe(false);
    expect(isLocalhostOrigin('https://app.midominio.com')).toBe(false);
  });

  it('prefers explicit non-localhost VITE_APP_URL', () => {
    const result = resolveAppBaseUrl({
      viteAppUrl: 'https://tracker.empresa.com',
      origin: 'http://localhost:5173',
      lanIp: '192.168.1.50',
    });
    expect(result).toBe('https://tracker.empresa.com');
  });

  it('keeps window.location.origin when already accessed via LAN IP or domain', () => {
    const result = resolveAppBaseUrl({
      viteAppUrl: 'http://localhost:5173',
      origin: 'http://192.168.1.88:5173',
      lanIp: '192.168.1.50',
    });
    expect(result).toBe('http://192.168.1.88:5173');
  });

  it('replaces localhost with detected LAN IP while preserving protocol and port', () => {
    const result = resolveAppBaseUrl({
      viteAppUrl: 'http://localhost:5173',
      origin: 'http://localhost:5173',
      lanIp: '192.168.1.50',
    });
    expect(result).toBe('http://192.168.1.50:5173');
  });

  it('replaces 127.0.0.1 with detected LAN IP when port is default 80', () => {
    const result = resolveAppBaseUrl({
      viteAppUrl: '',
      origin: 'http://127.0.0.1',
      lanIp: '10.0.0.12',
    });
    expect(result).toBe('http://10.0.0.12');
  });

  it('falls back to origin if no LAN IP is available', () => {
    const result = resolveAppBaseUrl({
      viteAppUrl: 'http://localhost:5173',
      origin: 'http://localhost:5173',
      lanIp: null,
    });
    expect(result).toBe('http://localhost:5173');
  });
});

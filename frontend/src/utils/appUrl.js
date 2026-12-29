import { useEffect, useState } from 'react';
import { fetchAuth } from './api';

/* global __DEV_LAN_IP__ */

let cachedLanIp = null;
let pendingLanIpPromise = null;

export function isLocalhostOrigin(urlOrOrigin) {
  if (!urlOrOrigin || typeof urlOrOrigin !== 'string') return false;
  try {
    const parsed = new URL(urlOrOrigin);
    return parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1';
  } catch {
    return urlOrOrigin.includes('localhost') || urlOrOrigin.includes('127.0.0.1');
  }
}

export function resolveAppBaseUrl({ viteAppUrl, origin, lanIp }) {
  const cleanViteUrl = viteAppUrl ? viteAppUrl.trim().replace(/\/+$/, '') : '';
  if (cleanViteUrl && !isLocalhostOrigin(cleanViteUrl)) {
    return cleanViteUrl;
  }

  const safeOrigin = (origin || (typeof window !== 'undefined' ? window.location.origin : '')).replace(/\/+$/, '');
  if (!safeOrigin || !isLocalhostOrigin(safeOrigin)) {
    return safeOrigin;
  }

  if (lanIp && !isLocalhostOrigin(`http://${lanIp}`)) {
    try {
      const parsed = new URL(safeOrigin);
      parsed.hostname = lanIp;
      return parsed.origin;
    } catch {
      return safeOrigin;
    }
  }

  return safeOrigin;
}

function getBuildDevLanIp() {
  return typeof __DEV_LAN_IP__ !== 'undefined' && __DEV_LAN_IP__ ? __DEV_LAN_IP__ : null;
}

async function fetchLanIpOnce() {
  if (cachedLanIp) return cachedLanIp;
  if (!pendingLanIpPromise) {
    pendingLanIpPromise = fetchAuth('/system/lan-info')
      .then((res) => (res && res.ok ? res.json() : null))
      .then((data) => {
        if (data && data.lan_ip && !data.lan_ip.startsWith('127.')) {
          cachedLanIp = data.lan_ip;
        }
        return cachedLanIp;
      })
      .catch(() => null)
      .finally(() => {
        pendingLanIpPromise = null;
      });
  }
  return pendingLanIpPromise;
}

export function useAppBaseUrl() {
  const viteAppUrl = import.meta.env.VITE_APP_URL;
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const initialLanIp = cachedLanIp || getBuildDevLanIp();

  const [appBaseUrl, setAppBaseUrl] = useState(() =>
    resolveAppBaseUrl({ viteAppUrl, origin, lanIp: initialLanIp })
  );

  useEffect(() => {
    const resolved = resolveAppBaseUrl({
      viteAppUrl,
      origin,
      lanIp: cachedLanIp || getBuildDevLanIp(),
    });
    if (!isLocalhostOrigin(resolved) || import.meta.env.MODE === 'test') {
      setAppBaseUrl(resolved);
      return;
    }

    let cancelled = false;
    fetchLanIpOnce().then((lanIp) => {
      if (!cancelled && lanIp) {
        setAppBaseUrl(resolveAppBaseUrl({ viteAppUrl, origin, lanIp }));
      }
    });
    return () => {
      cancelled = true;
    };
  }, [viteAppUrl, origin]);

  return appBaseUrl;
}

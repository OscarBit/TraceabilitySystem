import { fetchAuth } from './api';

const MAX_CLIENT_DIMENSION = 1280;
const CLIENT_QUALITY = 0.82;

export const IMAGE_INPUT_ACCEPT = 'image/*,.heic,.heif';

export function isHeicFile(file) {
  if (!file) return false;
  const mime = String(file.type || '').toLowerCase();
  if (
    mime === 'image/heic' ||
    mime === 'image/heif' ||
    mime === 'image/heic-sequence' ||
    mime === 'image/heif-sequence'
  ) {
    return true;
  }
  const name = String(file.name || '').toLowerCase();
  return name.endsWith('.heic') || name.endsWith('.heif');
}

/**
 * Compresses and resizes an image file in the browser using Canvas when supported.
 * Falls back to the original file in non-browser/test environments or unsupported formats (e.g. HEIC/HEIF).
 */
export async function compressImageForUpload(file, { maxDim = MAX_CLIENT_DIMENSION, quality = CLIENT_QUALITY } = {}) {
  if (
    !file ||
    isHeicFile(file) ||
    typeof document === 'undefined' ||
    typeof URL?.createObjectURL !== 'function' ||
    (typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent))
  ) {
    return file;
  }

  let objectUrl = null;
  try {
    objectUrl = URL.createObjectURL(file);
    const img = await new Promise((resolve, reject) => {
      const el = new Image();
      const timer = setTimeout(() => reject(new Error('Image decode timeout')), 3000);
      el.onload = () => {
        clearTimeout(timer);
        resolve(el);
      };
      el.onerror = (err) => {
        clearTimeout(timer);
        reject(err);
      };
      el.src = objectUrl;
    });

    const width = img.naturalWidth || img.width;
    const height = img.naturalHeight || img.height;
    if (!width || !height) return file;

    const scale = Math.min(1, maxDim / Math.max(width, height));
    const targetW = Math.max(1, Math.round(width * scale));
    const targetH = Math.max(1, Math.round(height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext?.('2d');
    if (!ctx) return file;

    ctx.drawImage(img, 0, 0, targetW, targetH);

    const blob = await new Promise((resolve) => {
      canvas.toBlob(
        (b) => resolve(b),
        'image/webp',
        quality
      );
    });

    if (!blob || blob.size === 0 || (blob.size >= file.size && scale === 1)) {
      return file;
    }

    const baseName = (file.name || 'photo').replace(/\.[^.]+$/, '');
    return new File([blob], `${baseName}.webp`, { type: blob.type || 'image/webp' });
  } catch {
    return file;
  } finally {
    if (objectUrl && typeof URL?.revokeObjectURL === 'function') {
      URL.revokeObjectURL(objectUrl);
    }
  }
}

/**
 * Uploads an image file to /upload/image and throws actionable errors on failure.
 */
export async function uploadImageFile(file) {
  const preparedFile = await compressImageForUpload(file);
  const formPayload = new FormData();
  formPayload.append('file', preparedFile);

  let res;
  try {
    res = await fetchAuth('/upload/image', {
      method: 'POST',
      body: formPayload,
    });
  } catch (err) {
    if (err?.message === '2FA_REQUIRED') {
      throw err;
    }
    throw new Error('Error de conexión con el servidor al subir la imagen');
  }

  if (!res.ok) {
    const errData = await res.json().catch(() => ({}));
    if (res.status === 413) {
      throw new Error(errData.detail || 'La imagen es demasiado grande (supera el límite permitido)');
    }
    if (res.status === 403) {
      throw new Error(errData.detail || 'No tienes permisos para subir imágenes');
    }
    throw new Error(errData.detail || 'Error al subir la fotografía');
  }

  const data = await res.json();
  return data.url;
}

import { supabase } from './supabaseClient';
import { isLocalMockModeEnabled } from './supabaseService';

const ALLOWED_IMAGE_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
]);

const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

export function validateMediaUploadFile(file: File): { ok: boolean; error?: string } {
  if (!file) {
    return { ok: false, error: 'No file selected.' };
  }
  if (!ALLOWED_IMAGE_MIME_TYPES.has(file.type)) {
    return {
      ok: false,
      error: 'Unsupported image format. Only JPEG, PNG, and WebP images are allowed.',
    };
  }
  if (file.size <= 0 || file.size > MAX_UPLOAD_BYTES) {
    return {
      ok: false,
      error: 'Image size must be greater than 0 bytes and under 5 MB.',
    };
  }
  return { ok: true };
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Failed to encode image file.'));
      }
    };
    reader.onerror = () => reject(new Error('Could not read selected image file.'));
    reader.readAsDataURL(file);
  });
}

export async function uploadMediaToStorage(
  file: File,
  folder: 'products' | 'categories' | 'site' | 'promos'
): Promise<string> {
  const check = validateMediaUploadFile(file);
  if (!check.ok) {
    throw new Error(check.error || 'Invalid image upload.');
  }

  let token = '';
  if (supabase) {
    const { data } = await supabase.auth.getSession();
    token = data.session?.access_token || '';
  }

  if (token) {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('folder', folder);

    const res = await fetch('/api/admin/media/upload', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
      },
      body: formData,
    });
    const payload = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      publicUrl?: string;
      url?: string;
      error?: string;
    };
    if (!res.ok) {
      throw new Error(payload.error || 'Media upload failed on server.');
    }
    const resolved = payload.publicUrl || payload.url;
    if (resolved) return resolved;
  }

  // TODO: REMOVE BEFORE PRODUCTION — Local mock preview DataURL fallback
  if (isLocalMockModeEnabled()) {
    return readFileAsDataUrl(file);
  }

  throw new Error('Admin Supabase authentication is required to upload media assets.');
}

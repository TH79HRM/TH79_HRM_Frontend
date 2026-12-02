const rawBase = String(import.meta.env.VITE_API_URL || '').trim().replace(/\/+$/, '');
const CACHE_TTL_MS = 15_000;
const getCache = new Map();
const inflightGet = new Map();

// VITE_API_URL chỉ chứa origin backend, ví dụ https://api.hrm.daututh79.com
// Local dev để trống => Vite proxy /api -> http://localhost:5000.
export const API_ORIGIN = rawBase;
 
export function apiUrl(path = '') {
  const cleanPath = String(path || '');
  const normalized = cleanPath.startsWith('/') ? cleanPath : `/${cleanPath}`;
  return `${API_ORIGIN}/api${normalized}`;
}

export async function api(path, options = {}) {
  const cleanPath = String(path || '');
  if (!cleanPath.startsWith('/')) throw new Error('Đường dẫn API không hợp lệ.');
  if (/\/(?:undefined|null)(?:\/|$|\?)/i.test(cleanPath)) {
    throw new Error('Thiếu mã định danh dữ liệu. Vui lòng tải lại danh sách trước khi mở chi tiết.');
  }

  const method = String(options.method || 'GET').toUpperCase();
  const isGet = method === 'GET' && !options.noCache;
  if (!isGet && method !== 'GET') getCache.clear();

  if (isGet) {
    const hit = getCache.get(cleanPath);
    if (hit && Date.now() - hit.ts < CACHE_TTL_MS) return hit.data;
    if (inflightGet.has(cleanPath)) return inflightGet.get(cleanPath);
  }

  const storedToken = typeof window !== 'undefined' ? localStorage.getItem('th79_token') : null;
  const isForm = options.body instanceof FormData;
  const run = (async () => {
    const res = await fetch(apiUrl(cleanPath), {
      credentials: 'include',
      ...options,
      headers: {
        ...(isForm ? {} : { 'Content-Type': 'application/json' }),
        ...(storedToken ? { Authorization: `Bearer ${storedToken}` } : {}),
        ...(options.headers || {})
      }
    });

    if (res.status === 204) return null;
    const type = res.headers.get('content-type') || '';
    if (!res.ok) {
      let payload = {};
      try {
        payload = type.includes('json') ? await res.json() : { message: await res.text() };
      } catch {}
      const err = new Error(payload.message || `HTTP ${res.status}`);
      err.status = res.status;
      err.payload = payload;
      throw err;
    }
    const data = type.includes('json') ? await res.json() : await res.blob();
    if (isGet && type.includes('json')) getCache.set(cleanPath, { ts: Date.now(), data });
    return data;
  })();

  if (!isGet) return run;
  inflightGet.set(cleanPath, run);
  try {
    return await run;
  } finally {
    inflightGet.delete(cleanPath);
  }
}

export const qs = params => {
  const p = new URLSearchParams();
  Object.entries(params || {}).forEach(([k, v]) => {
    if (v !== '' && v !== null && v !== undefined) p.set(k, v);
  });
  return p.toString() ? `?${p}` : '';
};

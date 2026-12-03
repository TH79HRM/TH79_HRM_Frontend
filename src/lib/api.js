const rawBase = String(import.meta.env.VITE_API_URL || '').trim().replace(/\/+$/, '');
const CACHE_TTL_MS = 15_000;
const AUTH_NO_REFRESH_PATHS = new Set(['/auth/login', '/auth/refresh', '/auth/logout', '/auth/session']);

const getCache = new Map();
const inflightGet = new Map();
const activeGetControllers = new Set();

let currentUserKey = 'anon';
let refreshPromise = null;
let unauthorizedHandler = null;

// VITE_API_URL chỉ chứa origin backend, ví dụ https://api.hrm.daututh79.com
// Local dev để trống => Vite proxy /api -> http://localhost:5000.
export const API_ORIGIN = rawBase;

export function apiUrl(path = '') {
  const cleanPath = String(path || '');
  const normalized = cleanPath.startsWith('/') ? cleanPath : `/${cleanPath}`;
  return `${API_ORIGIN}/api${normalized}`;
}

function clearStoredAuth() {
  if (typeof window === 'undefined') return;
  try {
    localStorage.removeItem('th79_token');
    localStorage.removeItem('th79_user');
  } catch {}
}

export function setApiUserKey(user) {
  const next = user?.id ?? user?._id ?? user?.username ?? 'anon';
  const normalized = String(next || 'anon');
  if (normalized !== currentUserKey) {
    clearApiCache();
    currentUserKey = normalized;
  }
}

export function setUnauthorizedHandler(handler) {
  unauthorizedHandler = typeof handler === 'function' ? handler : null;
  return () => {
    if (unauthorizedHandler === handler) unauthorizedHandler = null;
  };
}

export function clearApiCache() {
  getCache.clear();
  inflightGet.clear();
  for (const controller of activeGetControllers) {
    try { controller.abort(); } catch {}
  }
  activeGetControllers.clear();
}

function notifyUnauthorized() {
  clearStoredAuth();
  currentUserKey = 'anon';
  clearApiCache();
  try {
    unauthorizedHandler?.();
  } catch {}
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('th79:unauthorized'));
  }
}

async function refreshSession() {
  if (!refreshPromise) {
    refreshPromise = fetch(apiUrl('/auth/refresh'), {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' }
    })
      .then(res => res.ok)
      .catch(() => false)
      .finally(() => {
        refreshPromise = null;
      });
  }
  return refreshPromise;
}

async function executeFetch(cleanPath, options = {}, isGet = false) {
  const { noCache: _noCache, _retried = false, signal: callerSignal, ...restOptions } = options;
  const isForm = restOptions.body instanceof FormData;
  const controller = isGet ? new AbortController() : null;

  let onCallerAbort = null;
  if (controller) {
    activeGetControllers.add(controller);
    if (callerSignal) {
      if (callerSignal.aborted) {
        controller.abort();
      } else {
        onCallerAbort = () => controller.abort();
        callerSignal.addEventListener('abort', onCallerAbort, { once: true });
      }
    }
  }

  try {
    const res = await fetch(apiUrl(cleanPath), {
      credentials: 'include',
      ...restOptions,
      signal: controller ? controller.signal : callerSignal,
      headers: {
        ...(isForm ? {} : { 'Content-Type': 'application/json' }),
        ...(restOptions.headers || {})
      }
    });

    const basePath = cleanPath.split('?')[0];
    if (res.status === 401 && !AUTH_NO_REFRESH_PATHS.has(basePath)) {
      if (!_retried) {
        const refreshed = await refreshSession();
        if (refreshed) {
          return executeFetch(cleanPath, { ...options, _retried: true }, isGet);
        }
      }
      notifyUnauthorized();
    }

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
    const cacheKey = `${currentUserKey}::${cleanPath}`;
    if (isGet && type.includes('json')) getCache.set(cacheKey, { ts: Date.now(), data });
    return data;
  } finally {
    if (controller) {
      activeGetControllers.delete(controller);
      if (callerSignal && onCallerAbort) {
        callerSignal.removeEventListener('abort', onCallerAbort);
      }
    }
  }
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

  const cacheKey = `${currentUserKey}::${cleanPath}`;
  if (isGet) {
    const hit = getCache.get(cacheKey);
    if (hit && Date.now() - hit.ts < CACHE_TTL_MS) return hit.data;
    if (inflightGet.has(cacheKey)) return inflightGet.get(cacheKey);
  }

  const run = executeFetch(cleanPath, options, isGet);
  if (!isGet) return run;

  inflightGet.set(cacheKey, run);
  try {
    return await run;
  } finally {
    if (inflightGet.get(cacheKey) === run) {
      inflightGet.delete(cacheKey);
    }
  }
}

export const qs = params => {
  const p = new URLSearchParams();
  Object.entries(params || {}).forEach(([k, v]) => {
    if (v !== '' && v !== null && v !== undefined) p.set(k, v);
  });
  return p.toString() ? `?${p}` : '';
};

import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, clearApiCache, setApiUserKey } from '../lib/api';

const AuthContext = createContext(null);
const IDLE_TIMEOUT_MS = 30 * 60 * 1000;
const IDLE_THROTTLE_MS = 5000;

// React.StrictMode mounts effects twice in development. Reuse one bootstrap
// request so the app does not call the session endpoint twice.
let bootstrapSessionPromise = null;
function loadBootstrapSession() {
  if (!bootstrapSessionPromise) {
    bootstrapSessionPromise = api('/auth/session', { noCache: true }).catch(error => {
      bootstrapSessionPromise = null;
      throw error;
    });
  }
  return bootstrapSessionPromise;
}

function clearLegacyToken() {
  if (typeof window === 'undefined') return;
  try {
    localStorage.removeItem('th79_token');
  } catch {}
}

export function AuthProvider({ children }) {
  const navigate = useNavigate();
  const [user, setUserState] = useState(null);
  const [loading, setLoading] = useState(true);
  const lastActivityRef = useRef(Date.now());
  const idleTimerRef = useRef(null);
  const idleLogoutBusyRef = useRef(false);

  const applyUser = useCallback(nextUser => {
    setApiUserKey(nextUser);
    setUserState(nextUser || null);
    if (typeof window !== 'undefined') {
      try {
        localStorage.removeItem('th79_token');
        if (nextUser) localStorage.setItem('th79_user', JSON.stringify(nextUser));
        else localStorage.removeItem('th79_user');
      } catch {}
    }
  }, []);

  useEffect(() => {
    let active = true;
    clearLegacyToken();

    loadBootstrapSession()
      .then(result => {
        if (!active) return;
        if (result?.authenticated && result?.user) {
          applyUser(result.user);
        } else {
          clearApiCache();
          applyUser(null);
        }
      })
      .catch(() => {
        if (!active) return;
        clearApiCache();
        applyUser(null);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [applyUser]);

  const verifySession = useCallback(async () => {
    try {
      const result = await api('/auth/session', { noCache: true });
      if (result?.authenticated && result?.user) {
        applyUser(result.user);
        bootstrapSessionPromise = Promise.resolve({ authenticated: true, user: result.user });
        return true;
      }
    } catch {}
    clearApiCache();
    applyUser(null);
    bootstrapSessionPromise = Promise.resolve({ authenticated: false, user: null });
    return false;
  }, [applyUser]);

  const login = async (loginValue, password) => {
    clearApiCache();
    clearLegacyToken();
    const result = await api('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ login: loginValue, password })
    });
    if (result?.user) {
      applyUser(result.user);
      bootstrapSessionPromise = Promise.resolve({ authenticated: true, user: result.user });
    }
    return result;
  };

  const logout = useCallback(async () => {
    try {
      await api('/auth/logout', { method: 'POST' });
    } catch {
      // Ignore server errors during logout so local session is always cleared
    } finally {
      clearApiCache();
      applyUser(null);
      bootstrapSessionPromise = Promise.resolve({ authenticated: false, user: null });
    }
  }, [applyUser]);

  useEffect(() => {
    const onUnauthorized = () => {
      applyUser(null);
      bootstrapSessionPromise = Promise.resolve({ authenticated: false, user: null });
      navigate('/login', { replace: true });
    };
    window.addEventListener('th79:unauthorized', onUnauthorized);
    return () => window.removeEventListener('th79:unauthorized', onUnauthorized);
  }, [applyUser, navigate]);

  useEffect(() => {
    if (!user) {
      if (idleTimerRef.current) {
        clearTimeout(idleTimerRef.current);
        idleTimerRef.current = null;
      }
      return undefined;
    }

    lastActivityRef.current = Date.now();
    idleLogoutBusyRef.current = false;
    let lastThrottle = 0;

    const triggerIdleLogout = () => {
      if (idleLogoutBusyRef.current) return;
      idleLogoutBusyRef.current = true;
      logout().finally(() => {
        navigate('/login?reason=idle', { replace: true });
      });
    };

    const scheduleTimer = () => {
      if (idleTimerRef.current) clearTimeout(idleTimerRef.current);
      const remaining = IDLE_TIMEOUT_MS - (Date.now() - lastActivityRef.current);
      if (remaining <= 0) {
        triggerIdleLogout();
        return;
      }
      idleTimerRef.current = setTimeout(triggerIdleLogout, remaining);
    };

    const onActivity = () => {
      const now = Date.now();
      if (now - lastThrottle < IDLE_THROTTLE_MS) return;
      lastThrottle = now;
      lastActivityRef.current = now;
      scheduleTimer();
    };

    const onVisibilityOrFocus = () => {
      if (document.visibilityState === 'hidden') return;
      if (Date.now() - lastActivityRef.current >= IDLE_TIMEOUT_MS) {
        triggerIdleLogout();
      } else {
        scheduleTimer();
      }
    };

    scheduleTimer();
    const events = ['mousemove', 'keydown', 'click', 'scroll', 'touchstart'];
    events.forEach(ev => window.addEventListener(ev, onActivity, { passive: true }));
    document.addEventListener('visibilitychange', onVisibilityOrFocus);
    window.addEventListener('focus', onVisibilityOrFocus);

    return () => {
      if (idleTimerRef.current) {
        clearTimeout(idleTimerRef.current);
        idleTimerRef.current = null;
      }
      events.forEach(ev => window.removeEventListener(ev, onActivity));
      document.removeEventListener('visibilitychange', onVisibilityOrFocus);
      window.removeEventListener('focus', onVisibilityOrFocus);
    };
  }, [user, logout, navigate]);

  const has = permission => Boolean(
    user?.isSuperAdmin ||
    user?.permissions?.includes('*') ||
    user?.permissions?.includes(permission)
  );

  return (
    <AuthContext.Provider value={{ user, setUser: applyUser, loading, login, logout, verifySession, has }}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);

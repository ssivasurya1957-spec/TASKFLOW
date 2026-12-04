import { localApi } from './localStore';

const TOKEN_KEY = 'taskflow_auth_token';

export function getStoredToken() {
  return localStorage.getItem(TOKEN_KEY);
}

export function setStoredToken(token) {
  if (token) {
    localStorage.setItem(TOKEN_KEY, token);
  } else {
    localStorage.removeItem(TOKEN_KEY);
  }
}

let backendModePromise = null;

export async function isStaticMode() {
  if (!backendModePromise) {
    backendModePromise = (async () => {
      if (typeof window !== 'undefined' && window.location.hostname.endsWith('github.io')) {
        return true;
      }
      try {
        const res = await fetch('/api/health', { credentials: 'include' });
        const contentType = res.headers.get('content-type') || '';
        if (!res.ok || !contentType.includes('application/json')) {
          return true;
        }
        const data = await res.json();
        return data?.status !== 'ok';
      } catch {
        return true;
      }
    })();
  }
  return backendModePromise;
}

async function request(path, options = {}) {
  const token = getStoredToken();
  const headers = {
    'Content-Type': 'application/json',
    ...(options.headers || {}),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(path, {
    ...options,
    headers,
    credentials: 'include',
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || `Request failed (${res.status})`);
    err.status = res.status;
    throw err;
  }
  return data;
}

async function withBackend(remoteFn, localFn) {
  if (await isStaticMode()) {
    return localFn();
  }
  return remoteFn();
}

export const api = {
  getMe: () => withBackend(() => request('/api/auth/me'), () => localApi.getMe()),
  login: (payload) =>
    withBackend(
      () =>
        request('/api/auth/login', {
          method: 'POST',
          body: JSON.stringify(payload),
        }),
      () => localApi.login(payload)
    ),
  register: (payload) =>
    withBackend(
      () =>
        request('/api/auth/register', {
          method: 'POST',
          body: JSON.stringify(payload),
        }),
      () => localApi.register(payload)
    ),
  logout: () =>
    withBackend(
      () =>
        request('/api/auth/logout', {
          method: 'POST',
        }),
      () => localApi.logout()
    ),
  getUsers: () => withBackend(() => request('/api/users'), () => localApi.getUsers()),
  getTasks: (params = {}) =>
    withBackend(
      () => {
        const qs = new URLSearchParams();
        Object.entries(params).forEach(([k, v]) => {
          if (v && v !== 'all') qs.set(k, v);
          if (k === 'scope' && v) qs.set(k, v);
        });
        const suffix = qs.toString() ? `?${qs.toString()}` : '';
        return request(`/api/tasks${suffix}`);
      },
      () => localApi.getTasks(params)
    ),
  getTaskDetails: (id) =>
    withBackend(() => request(`/api/tasks/${id}`), () => localApi.getTaskDetails(id)),
  createTask: (payload) =>
    withBackend(
      () =>
        request('/api/tasks', {
          method: 'POST',
          body: JSON.stringify(payload),
        }),
      () => localApi.createTask(payload)
    ),
  updateTask: (id, payload) =>
    withBackend(
      () =>
        request(`/api/tasks/${id}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        }),
      () => localApi.updateTask(id, payload)
    ),
  deleteTask: (id) =>
    withBackend(
      () =>
        request(`/api/tasks/${id}`, {
          method: 'DELETE',
        }),
      () => localApi.deleteTask(id)
    ),
};

export const STATUS_META = {
  todo: { label: 'To Do', color: '#64748b', bg: 'rgba(100, 116, 139, 0.12)' },
  in_progress: { label: 'In Progress', color: '#4f46e5', bg: 'rgba(79, 70, 229, 0.12)' },
  review: { label: 'In Review', color: '#d97706', bg: 'rgba(217, 119, 6, 0.12)' },
  done: { label: 'Done', color: '#059669', bg: 'rgba(5, 150, 105, 0.12)' },
};

export const PRIORITY_META = {
  urgent: { label: 'Urgent', color: '#dc2626', bg: 'rgba(220, 38, 38, 0.12)' },
  high: { label: 'High', color: '#ea580c', bg: 'rgba(234, 88, 12, 0.12)' },
  medium: { label: 'Medium', color: '#2563eb', bg: 'rgba(37, 99, 235, 0.12)' },
  low: { label: 'Low', color: '#64748b', bg: 'rgba(100, 116, 139, 0.12)' },
};

export const STATUS_ORDER = ['todo', 'in_progress', 'review', 'done'];

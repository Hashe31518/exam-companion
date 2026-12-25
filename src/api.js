const API_BASE = '/api';

export function getStoredToken() {
  return localStorage.getItem('ec_token') || '';
}

export function setStoredToken(token) {
  if (token) localStorage.setItem('ec_token', token);
  else localStorage.removeItem('ec_token');
}

export async function api(path, options = {}) {
  const token = getStoredToken();
  const isFormData = options.body instanceof FormData;
  const headers = {
    ...(isFormData ? {} : { 'Content-Type': 'application/json' }),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(options.headers || {})
  };

  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
    credentials: 'include'
  });

  const contentType = res.headers.get('content-type') || '';
  const data = contentType.includes('application/json') ? await res.json() : await res.text();

  if (!res.ok) {
    const err = new Error(typeof data === 'object' ? (data.error || 'حدث خطأ في الاتصال') : 'حدث خطأ غير متوقع');
    err.status = res.status;
    err.code = data?.code;
    throw err;
  }
  return data;
}

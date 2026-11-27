// API 클라이언트 (동일 서버 /api 만 호출 — 외부 전송 없음)
const KEY = 'plantec.token';

function readToken(): string | null {
  try { return localStorage.getItem(KEY); } catch { return null; }
}
let token: string | null = readToken();

export function setToken(t: string | null) {
  token = t;
  try { if (t) localStorage.setItem(KEY, t); else localStorage.removeItem(KEY); } catch { /* storage 차단 시 메모리만 */ }
}
export const getToken = () => token;

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) { super(message); this.status = status; }
}

let onUnauthorized: () => void = () => {};
export function setUnauthorizedHandler(fn: () => void) { onUnauthorized = fn; }

async function request<T = any>(method: string, url: string, body?: unknown): Promise<T> {
  const isForm = body instanceof FormData;
  const res = await fetch(`/api${url}`, {
    method,
    headers: { ...(isForm || body === undefined ? {} : { 'Content-Type': 'application/json' }), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : isForm ? body : JSON.stringify(body),
  });
  if (res.status === 401 && !url.startsWith('/auth/login')) onUnauthorized();
  const ct = res.headers.get('content-type') || '';
  const data = ct.includes('json') ? await res.json() : await res.text();
  if (!res.ok) throw new ApiError(res.status, (data && data.error) || `요청 실패 (${res.status})`);
  return data as T;
}

export const api = {
  get: <T = any>(u: string) => request<T>('GET', u),
  post: <T = any>(u: string, b?: unknown) => request<T>('POST', u, b ?? {}),
  put: <T = any>(u: string, b?: unknown) => request<T>('PUT', u, b ?? {}),
  del: <T = any>(u: string) => request<T>('DELETE', u),
  upload: <T = any>(u: string, file: File, fields: Record<string, any> = {}) => {
    const fd = new FormData();
    fd.append('file', file);
    for (const [k, v] of Object.entries(fields)) if (v !== undefined && v !== null) fd.append(k, String(v));
    return request<T>('POST', u, fd);
  },
};

/** 인증 포함 다운로드 URL (사내 서버 파일) */
export const fileUrl = (path: string, inline = false) => `/api${path}${path.includes('?') ? '&' : '?'}token=${encodeURIComponent(token || '')}${inline ? '&inline=1' : ''}`;

export function download(path: string) {
  const a = document.createElement('a');
  a.href = fileUrl(path);
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
}

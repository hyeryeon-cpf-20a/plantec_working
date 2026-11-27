import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../api';

/* ------------------------------ routing (hash) ------------------------------ */
export function useHashPath() {
  const [path, setPath] = useState(() => window.location.hash.slice(1) || '/');
  useEffect(() => {
    const on = () => setPath(window.location.hash.slice(1) || '/');
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return path;
}
export const navigate = (p: string) => { window.location.hash = p; };
export function queryParam(name: string): string | null {
  const h = window.location.hash;
  const i = h.indexOf('?');
  if (i < 0) return null;
  return new URLSearchParams(h.slice(i + 1)).get(name);
}

/* ------------------------------ data hook ------------------------------ */
export function useData<T = any>(fn: () => Promise<T>, deps: any[] = []) {
  const [data, setData] = useState<T | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const seq = useRef(0);
  const load = useCallback(() => {
    const n = ++seq.current;
    setLoading(true);
    fn().then((d) => { if (n === seq.current) { setData(d); setError(null); } })
      .catch((e) => { if (n === seq.current) setError(e.message); })
      .finally(() => { if (n === seq.current) setLoading(false); });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  useEffect(() => { load(); }, [load]);
  return { data, error, loading, reload: load, setData };
}

/* ------------------------------ toast ------------------------------ */
type Toast = { id: number; msg: string; kind: 'info' | 'error' | 'ok' };
const ToastCtx = createContext<(msg: string, kind?: Toast['kind']) => void>(() => {});
export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [list, setList] = useState<Toast[]>([]);
  const push = useCallback((msg: string, kind: Toast['kind'] = 'info') => {
    const id = Date.now() + Math.random();
    setList((l) => [...l, { id, msg, kind }]);
    setTimeout(() => setList((l) => l.filter((t) => t.id !== id)), kind === 'error' ? 7000 : 3500);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="toasts">{list.map((t) => <div key={t.id} className={`toast ${t.kind}`}>{t.msg}</div>)}</div>
    </ToastCtx.Provider>
  );
}
export const useToast = () => useContext(ToastCtx);

/** 비동기 작업 실행 + 오류 토스트 */
export function useRun() {
  const toast = useToast();
  return useCallback(async <T,>(fn: () => Promise<T>, ok?: string): Promise<T | undefined> => {
    try {
      const r = await fn();
      if (ok) toast(ok, 'ok');
      return r;
    } catch (e: any) {
      toast(e.message || String(e), 'error');
      return undefined;
    }
  }, [toast]);
}

/* ------------------------------ modal ------------------------------ */
export function Modal({ title, onClose, children, footer, size }: { title: React.ReactNode; onClose: () => void; children: React.ReactNode; footer?: React.ReactNode; size?: 'wide' | 'narrow' }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  return (
    <div className="modal-bg" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className={`modal ${size || ''}`} role="dialog">
        <div className="mh"><h2>{title}</h2><button className="btn ghost" onClick={onClose} aria-label="닫기">✕</button></div>
        <div className="mb">{children}</div>
        {footer && <div className="mf">{footer}</div>}
      </div>
    </div>
  );
}

export function confirmBox(msg: string) { return window.confirm(msg); }

/* ------------------------------ badges ------------------------------ */
const TONE: Record<string, string> = {
  // 완료 = 녹색
  '승인 완료': 'green', '검사 완료': 'green', '종료': 'green', '완료': 'green', '최종 접수': 'green', '내부 검토 완료': 'green', '작성 완료': 'green', '제출 완료': 'blue', '보완 완료': 'green', '적합': 'green', 'SYNCED': 'green', OK: 'green', '검증 완료': 'green', '구축 완료': 'green', '적용': 'blue', '조건부 적합': 'orange',
  // 진행 중 = 파랑
  '서류 준비 중': 'blue', '내부 검토 중': 'blue', '기관 심사 중': 'blue', '사전협의 중': 'blue', '대상 여부 검토 중': 'blue', '작성 중': 'blue', '검사 진행 중': 'blue', '검사 대기': 'blue', '보완서 제출 완료': 'blue', '보완 중': 'orange', '계획': 'blue', '신청 완료': 'blue', '검증 중': 'blue', '조사 중': 'blue', '구축 중': 'blue', '접수': 'blue',
  // 임박/주의 = 주황
  '기한 임박': 'orange', '보완 요청': 'orange', '추가 보완 요청': 'orange', '추가 정보 필요': 'orange', '전문 검토 필요': 'orange', '관할기관 협의 필요': 'orange', '일부 산정': 'orange', '재검사': 'orange', 'DESIGN_CHANGED': 'orange', '내부 목표 초과': 'orange', UNKNOWN: 'orange',
  // 지연/부적합 = 빨강
  '기한 초과': 'red', '불허': 'red', '검사 부적합': 'red', '부적합': 'red', '법령 DB 미구축': 'red', CONFLICT: 'red', 'DESIGN_DELETED': 'red', '산정 불가': 'red',
  // 미착수 = 회색
  '미검토': 'gray', '미착수': 'gray', '미작성': 'gray', '미실시': 'gray', '미계획': 'gray', '해당 없음': 'gray', '적용 비대상': 'gray', '미검증': 'gray', '미조사': 'gray', '폐기': 'gray', FALSE: 'gray',
  '적용 대상': 'blue', '적용 제외': 'gray', '면제': 'gray', '의제처리 검토': 'purple', TRUE: 'green', OPEN: 'orange',
  '계획값 미입력': 'orange', '착공일 조정 필요': 'red', '선행 절차 조정 필요': 'red', '내부 일정 재조정 필요': 'orange', '선후행 충돌': 'red',
};
export function Badge({ s, tone, plain }: { s?: string | null; tone?: string; plain?: boolean }) {
  if (!s) return <span className="muted">-</span>;
  const t = tone || TONE[s] || (s.startsWith('공정일 조정 필요') ? 'red' : 'gray');
  return <span className={`badge ${t} ${plain ? 'plain' : ''}`}>{s}</span>;
}
export function TestBadge({ dc }: { dc?: string | null }) {
  if (dc === 'UNVERIFIED') return <span className="badge orange plain" title="검증 완료되지 않은 REAL 법령 데이터 포함 — 운영 판정에 사용 금지">미검증 포함</span>;
  if (dc !== 'TEST' && dc !== 'MIXED') return null;
  return <span className="badge test plain" title="테스트 데이터 기반 — 실제 법령 아님">{dc === 'MIXED' ? 'TEST 포함' : 'TEST'}</span>;
}

/* ------------------------------ misc ------------------------------ */
export const fmtDate = (s?: string | null) => (s ? String(s).slice(0, 10) : '');
export const fmtDT = (s?: string | null) => (s ? String(s).slice(0, 16).replace('T', ' ') : '');
export function fmtSize(n?: number | null) {
  if (n == null) return '';
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}
export function Loading() { return <div className="muted" style={{ padding: 16 }}>불러오는 중…</div>; }
export function ErrorBox({ error }: { error: string }) { return <div className="banner danger">{error}</div>; }

export function Tabs({ tabs, value, onChange }: { tabs: { key: string; label: React.ReactNode; count?: number }[]; value: string; onChange: (k: string) => void }) {
  return (
    <div className="tabs">
      {tabs.map((t) => (
        <button key={t.key} className={value === t.key ? 'on' : ''} onClick={() => onChange(t.key)}>
          {t.label}{t.count != null && <span className="cnt">{t.count}</span>}
        </button>
      ))}
    </div>
  );
}

export function Progress({ pct }: { pct: number | null | undefined }) {
  if (pct == null) return <span className="muted small">-</span>;
  return <div className="row" style={{ gap: 4, flexWrap: 'nowrap' }}><div className="progress" style={{ flex: 1 }}><i style={{ width: `${pct}%`, background: pct >= 100 ? 'var(--green)' : pct >= 50 ? 'var(--blue)' : 'var(--orange)' }} /></div><span className="small nowrap">{pct}%</span></div>;
}

/* ------------------------------ lookup cache ------------------------------ */
const lookupCache = new Map<string, Promise<any[]>>();
export function useLookup(table?: string | null) {
  const [list, setList] = useState<any[]>([]);
  useEffect(() => {
    if (!table) return;
    if (!lookupCache.has(table)) lookupCache.set(table, api.get(`/master/lookup/${table}`).catch(() => []));
    let alive = true;
    lookupCache.get(table)!.then((l) => { if (alive) setList(l); });
    return () => { alive = false; };
  }, [table]);
  return list;
}
export function clearLookupCache() { lookupCache.clear(); }

/* ------------------------------ file drop ------------------------------ */
export function FileDrop({ onFiles, label = '파일을 끌어다 놓거나 클릭하여 선택', multiple = true, accept }: { onFiles: (f: File[]) => void; label?: string; multiple?: boolean; accept?: string }) {
  const [over, setOver] = useState(false);
  const ref = useRef<HTMLInputElement>(null);
  return (
    <div
      className={`drop ${over ? 'over' : ''}`}
      onClick={() => ref.current?.click()}
      onDragOver={(e) => { e.preventDefault(); setOver(true); }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => { e.preventDefault(); setOver(false); const fs = Array.from(e.dataTransfer.files); if (fs.length) onFiles(multiple ? fs : fs.slice(0, 1)); }}
    >
      {label}
      <input ref={ref} type="file" hidden multiple={multiple} accept={accept} onChange={(e) => { const fs = Array.from(e.target.files || []); if (fs.length) onFiles(fs); e.target.value = ''; }} />
    </div>
  );
}

export function useSessionState<T>(key: string, init: T): [T, (v: T) => void] {
  const [v, setV] = useState<T>(() => {
    try { const s = sessionStorage.getItem(key); return s ? JSON.parse(s) : init; } catch { return init; }
  });
  const set = useCallback((nv: T) => { setV(nv); try { sessionStorage.setItem(key, JSON.stringify(nv)); } catch { /* ignore */ } }, [key]);
  return [v, set];
}

export function useMemoSort<T>(rows: T[], key: string | null, dir: 1 | -1) {
  return useMemo(() => {
    if (!key) return rows;
    return [...rows].sort((a: any, b: any) => {
      const x = a[key]; const y = b[key];
      if (x == null && y == null) return 0;
      if (x == null) return 1;
      if (y == null) return -1;
      if (typeof x === 'number' && typeof y === 'number') return (x - y) * dir;
      return String(x).localeCompare(String(y), 'ko') * dir;
    });
  }, [rows, key, dir]);
}

export const SCHEDULE_FIELD_LABEL: Record<string, string> = {
  milestone_date: '기준 공정일', legal_deadline: '법정 제출기한', approval_required_date: '승인 필요일', legal_processing_days: '법정 처리기간',
  internal_target_submit: '내부 목표 제출일', approval_target: '승인 예상일', internal_target_approval: '내부 목표 승인일', prep_start: '서류 준비 시작',
  review_start: '내부 검토 시작', schedule_status: '산정 상태', planned_date: '검사 예정일', apply_deadline: '검사 신청기한',
};
export const fieldLabel = (f: string) => SCHEDULE_FIELD_LABEL[f] || f;

/** 기간 표기: 숫자 + (일/영업일/개월/년) */
export function periodLabel(n?: number | null, unitOrType?: string | null, dayType?: string | null) {
  if (n == null) return '-';
  if (unitOrType === 'MONTH') return `${n}개월`;
  if (unitOrType === 'YEAR') return `${n}년`;
  const t = unitOrType === 'BUSINESS' || unitOrType === 'CALENDAR' ? unitOrType : dayType;
  return `${n}${t === 'BUSINESS' ? '영업일' : '일'}`;
}

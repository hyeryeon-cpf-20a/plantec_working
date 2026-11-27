import React, { useMemo, useState } from 'react';
import { useMemoSort } from './core';

export type Col<T = any> = {
  key: string;
  label: React.ReactNode;
  render?: (row: T) => React.ReactNode;
  width?: number | string;
  num?: boolean;
  sort?: boolean;
  filter?: boolean;      // 열 값 기준 필터 드롭다운
  text?: (row: T) => string; // 검색/필터용 문자열
};

export function DataTable<T extends Record<string, any>>({
  rows, cols, onRow, rowKey = 'id', search = true, toolbar, empty = '데이터가 없습니다.', selected, maxHeight, rowClass, selectable, selection, onSelection,
}: {
  rows: T[]; cols: Col<T>[]; onRow?: (r: T) => void; rowKey?: string; search?: boolean; toolbar?: React.ReactNode; empty?: string;
  selected?: any; maxHeight?: number; rowClass?: (r: T) => string; selectable?: boolean; selection?: any[]; onSelection?: (keys: any[]) => void;
}) {
  const [q, setQ] = useState('');
  const [sortKey, setSortKey] = useState<string | null>(null);
  const [dir, setDir] = useState<1 | -1>(1);
  const [filters, setFilters] = useState<Record<string, string>>({});
  const textOf = (c: Col<T>, r: T) => (c.text ? c.text(r) : r[c.key] == null ? '' : String(r[c.key]));
  const filtered = useMemo(() => {
    let out = rows;
    for (const [k, v] of Object.entries(filters)) {
      if (!v) continue;
      const c = cols.find((x) => x.key === k)!;
      out = out.filter((r) => textOf(c, r) === v);
    }
    if (q.trim()) {
      const s = q.trim().toLowerCase();
      out = out.filter((r) => cols.some((c) => textOf(c, r).toLowerCase().includes(s)) || Object.values(r).some((v) => typeof v === 'string' && v.toLowerCase().includes(s)));
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, q, filters, cols]);
  const sorted = useMemoSort(filtered, sortKey, dir);
  const filterCols = cols.filter((c) => c.filter);
  const sel = new Set(selection || []);
  const allSel = selectable && sorted.length > 0 && sorted.every((r) => sel.has(r[rowKey]));
  return (
    <div>
      {(search || toolbar || filterCols.length > 0) && (
        <div className="row no-print" style={{ padding: '8px 10px', borderBottom: '1px solid var(--line)' }}>
          {search && <input className="search" placeholder="검색…" value={q} onChange={(e) => setQ(e.target.value)} />}
          {filterCols.map((c) => {
            const vals = [...new Set(rows.map((r) => textOf(c, r)).filter(Boolean))].sort();
            return (
              <select key={c.key} className="inp" style={{ width: 'auto', minWidth: 110 }} value={filters[c.key] || ''} onChange={(e) => setFilters({ ...filters, [c.key]: e.target.value })}>
                <option value="">{typeof c.label === 'string' ? c.label : c.key}: 전체</option>
                {vals.map((v) => <option key={v} value={v}>{v}</option>)}
              </select>
            );
          })}
          <span className="muted small">{sorted.length} / {rows.length}건</span>
          <div style={{ flex: 1 }} />
          {toolbar}
        </div>
      )}
      <div className="tbl-wrap" style={maxHeight ? { maxHeight } : undefined}>
        <table className="tbl">
          <thead>
            <tr>
              {selectable && <th style={{ width: 26 }}><input type="checkbox" checked={!!allSel} onChange={() => onSelection?.(allSel ? [] : sorted.map((r) => r[rowKey]))} /></th>}
              {cols.map((c) => (
                <th key={c.key} style={{ width: c.width }} className={c.sort !== false ? 'sortable' : ''}
                  onClick={() => { if (c.sort === false) return; if (sortKey === c.key) setDir(dir === 1 ? -1 : 1); else { setSortKey(c.key); setDir(1); } }}>
                  {c.label}{sortKey === c.key ? (dir === 1 ? ' ▲' : ' ▼') : ''}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sorted.length === 0 && <tr><td className="empty" colSpan={cols.length + (selectable ? 1 : 0)}>{empty}</td></tr>}
            {sorted.map((r, i) => (
              <tr key={r[rowKey] ?? i} className={`${onRow ? 'clickable' : ''} ${selected != null && selected === r[rowKey] ? 'sel' : ''} ${rowClass ? rowClass(r) : ''}`} onClick={() => onRow?.(r)}>
                {selectable && <td onClick={(e) => e.stopPropagation()}><input type="checkbox" checked={sel.has(r[rowKey])} onChange={() => { const n = new Set(sel); if (n.has(r[rowKey])) n.delete(r[rowKey]); else n.add(r[rowKey]); onSelection?.([...n]); }} /></td>}
                {cols.map((c) => <td key={c.key} className={c.num ? 'num' : ''}>{c.render ? c.render(r) : (r[c.key] ?? '')}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

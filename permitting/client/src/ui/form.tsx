import React from 'react';
import { useLookup } from './core';
// @ts-ignore shared JS
import { validate as validateExpr } from '../../../shared/expr.js';

export type FieldDef = {
  name: string; label: string; type: string; enum?: string[]; ref?: string; refLine?: string; unit?: string; required?: boolean;
  readonly?: boolean; desc?: string; group?: string; kind?: string; default?: any; meta?: boolean;
};

function RefSelect({ table, value, onChange, disabled }: { table: string; value: any; onChange: (v: any) => void; disabled?: boolean }) {
  const list = useLookup(table);
  const known = list.some((x) => x.key === value);
  return (
    <select className="inp" value={value ?? ''} onChange={(e) => onChange(e.target.value || null)} disabled={disabled}>
      <option value="">(선택 안 함)</option>
      {value && !known && <option value={value}>{value} (DB 미등록)</option>}
      {list.map((x) => <option key={x.key} value={x.key}>{x.key} — {x.label}{x.data_class === 'TEST' ? ' [TEST]' : ''}</option>)}
    </select>
  );
}

export function FieldInput({ f, value, onChange, options, kind }: { f: FieldDef; value: any; onChange: (v: any) => void; options?: { value: any; label: string }[]; kind?: string }) {
  const ro = f.readonly;
  switch (f.type) {
    case 'longtext':
      return <textarea className="inp" value={value ?? ''} readOnly={ro} onChange={(e) => onChange(e.target.value)} rows={2} />;
    case 'expr': {
      const err = value ? validateExpr(value) : null;
      return (
        <>
          <textarea className={`inp mono ${err ? 'err' : ''}`} value={value ?? ''} readOnly={ro} onChange={(e) => onChange(e.target.value)} rows={2} spellCheck={false} />
          {err && <div className="hint" style={{ color: 'var(--red)' }}>조건식 오류: {err}</div>}
        </>
      );
    }
    case 'int': case 'num':
      return <input className="inp" type="number" step={f.type === 'int' ? 1 : 'any'} value={value ?? ''} readOnly={ro} onChange={(e) => onChange(e.target.value === '' ? null : Number(e.target.value))} />;
    case 'date':
      return <input className="inp" type="date" value={value ? String(value).slice(0, 10) : ''} readOnly={ro} onChange={(e) => onChange(e.target.value || null)} />;
    case 'bool':
      return (
        <select className="inp" value={value == null ? '' : value ? '1' : '0'} disabled={ro} onChange={(e) => onChange(e.target.value === '' ? null : e.target.value === '1' ? 1 : 0)}>
          <option value="">(미입력)</option><option value="1">예 (Y)</option><option value="0">아니오 (N)</option>
        </select>
      );
    case 'enum':
      return (
        <select className="inp" value={value ?? ''} disabled={ro} onChange={(e) => onChange(e.target.value || null)}>
          {!f.enum?.includes('') && <option value="">(선택)</option>}
          {value && !f.enum?.includes(value) && <option value={value}>{value}</option>}
          {f.enum?.map((v) => <option key={v} value={v}>{v || '(없음)'}</option>)}
        </select>
      );
    case 'ref':
      return <RefSelect table={(kind === 'LINE' && f.refLine) || f.ref!} value={value} onChange={onChange} disabled={ro} />;
    case 'fluid':
      return (
        <select className="inp" value={value ?? ''} onChange={(e) => onChange(e.target.value ? Number(e.target.value) : null)}>
          <option value="">(유체 미지정)</option>
          {options?.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      );
    case 'multi': {
      const set = new Set(String(value || '').split(',').map((s) => s.trim()).filter(Boolean));
      return (
        <div className="checks">
          {f.enum?.map((v) => (
            <label key={v}><input type="checkbox" checked={set.has(v)} onChange={() => { if (set.has(v)) set.delete(v); else set.add(v); onChange([...set].join(',')); }} />{v}</label>
          ))}
        </div>
      );
    }
    default:
      return <input className="inp" value={value ?? ''} readOnly={ro} onChange={(e) => onChange(e.target.value)} />;
  }
}

export function Form({ fields, value, onChange, options, kind, highlight, groups = true }: {
  fields: FieldDef[]; value: Record<string, any>; onChange: (v: Record<string, any>) => void;
  options?: Record<string, { value: any; label: string }[]>; kind?: string; highlight?: Record<string, string[]>; groups?: boolean;
}) {
  const visible = fields.filter((f) => !f.kind || !kind || f.kind === kind);
  let lastGroup: string | undefined;
  const out: React.ReactNode[] = [];
  for (const f of visible) {
    if (groups && f.group && f.group !== lastGroup) { out.push(<div key={`g-${f.group}`} className="fgroup">{f.group}</div>); lastGroup = f.group; }
    if (groups && f.meta && lastGroup !== '__meta') { out.push(<div key="g-meta" className="fgroup">데이터 구분 · 검증 · 출처</div>); lastGroup = '__meta'; }
    const wide = f.type === 'longtext' || f.type === 'expr' || f.type === 'multi';
    const hl = highlight?.[f.name];
    out.push(
      <div key={f.name} className={`field ${wide ? 'full' : ''} ${hl ? 'hl' : ''}`}>
        <label>{f.label}{f.unit ? ` [${f.unit}]` : ''}{f.required && <span className="req">*</span>}{hl ? ' ●' : ''}</label>
        <FieldInput f={f} value={value[f.name]} onChange={(v) => onChange({ ...value, [f.name]: v })} options={options?.[f.name]} kind={kind} />
        {(f.desc || hl) && <div className="hint">{hl ? `필요: ${hl.join(', ')}` : f.desc}</div>}
      </div>,
    );
  }
  return <div className="form">{out}</div>;
}

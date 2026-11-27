import React from 'react';
import { useLookup } from './core';
import { FieldInput } from './form';

/** Variable DB(VARIABLE_DEF)에 등록된 추가 판정 변수 입력란 */
export function ExtFields({ targets, value, onChange, readonly }: { targets: string[]; value: Record<string, any> | null | undefined; onChange: (v: Record<string, any>) => void; readonly?: boolean }) {
  const defs = useLookup('VARIABLE_DEF').map((x) => x.row).filter((d: any) => targets.includes(d.target)).sort((a: any, b: any) => (a.sort_order ?? 999) - (b.sort_order ?? 999));
  if (!defs.length) return null;
  const v = value || {};
  const groups = new Map<string, any[]>();
  for (const d of defs) { const g = d.ui_group || '추가 판정 변수'; if (!groups.has(g)) groups.set(g, []); groups.get(g)!.push(d); }
  return (
    <div className="form" style={{ marginTop: 6 }}>
      {[...groups.entries()].map(([g, list]) => (
        <React.Fragment key={g}>
          <div className="fgroup">{g} <span className="small muted" style={{ fontWeight: 400 }}>· Variable DB 항목</span></div>
          {list.map((d: any) => {
            const f = {
              name: d.var_name, label: d.label, unit: d.unit, readonly,
              type: d.data_type === 'int' ? 'int' : d.data_type === 'num' ? 'num' : d.data_type,
              enum: d.allowed_values ? String(d.allowed_values).split(',').map((s: string) => s.trim()).filter(Boolean) : undefined,
            };
            if (f.type === 'enum' && !f.enum?.length) f.type = 'text';
            const val = d.data_type === 'bool' ? (v[d.var_name] == null ? null : v[d.var_name] ? 1 : 0) : d.data_type === 'multi' && Array.isArray(v[d.var_name]) ? v[d.var_name].join(',') : v[d.var_name];
            return (
              <div key={d.var_name} className={`field ${d.data_type === 'multi' ? 'full' : ''}`}>
                <label>{d.label}{d.unit ? ` [${d.unit}]` : ''}</label>
                <FieldInput f={f as any} value={val} onChange={(nv) => onChange({ ...v, [d.var_name]: d.data_type === 'bool' ? (nv == null ? null : !!nv) : d.data_type === 'multi' ? String(nv || '').split(',').filter(Boolean) : nv })} />
                <div className="hint mono">{['ASSET', 'EQUIPMENT', 'LINE'].includes(d.target) ? 'asset' : d.target === 'FLUID' ? 'pf' : 'project'}.{d.var_name}{d.description ? ` — ${d.description}` : ''}</div>
              </div>
            );
          })}
        </React.Fragment>
      ))}
    </div>
  );
}

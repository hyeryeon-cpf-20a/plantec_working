import React, { useMemo } from 'react';
// @ts-ignore shared JS
import { parseDate, fmt, addCalendarDays, today as todayStr } from '../../../../shared/dates.js';

type Scale = 'month' | 'week' | 'day';
const PX: Record<Scale, number> = { month: 2.4, week: 7, day: 26 };
const dayIdx = (s: string, origin: number) => Math.round(((parseDate(s) as Date).getTime() - origin) / 86400000);

export function Gantt({ permits, inspections, wps, scale, onPermit, showWpRows = true }: { permits: any[]; inspections: any[]; wps: any[]; scale: Scale; onPermit: (id: number) => void; showWpRows?: boolean }) {
  const range = useMemo(() => {
    const dates: string[] = [];
    for (const p of permits) for (const k of ['prep_start', 'review_start', 'internal_target_submit', 'legal_deadline', 'approval_required_date', 'approval_target', 'actual_submit', 'actual_approval', 'milestone_date']) if (p[k]) dates.push(p[k]);
    for (const i of inspections) if (i.planned_date) dates.push(i.planned_date);
    for (const w of wps) for (const k of ['start_date', 'completion_date', 'use_start_date']) if (w[k]) dates.push(w[k]);
    dates.sort();
    const t = todayStr();
    const a = dates[0] || t; const b = dates[dates.length - 1] || addCalendarDays(t, 90);
    const start = parseDate(addCalendarDays(a < t ? a : t, -14)) as Date;
    if (scale !== 'day') start.setUTCDate(1);
    const end = parseDate(addCalendarDays(b, 30)) as Date;
    return { start, end, days: Math.round((end.getTime() - start.getTime()) / 86400000) };
  }, [permits, inspections, wps, scale]);
  const px = PX[scale];
  const width = Math.max(600, range.days * px);
  const origin = range.start.getTime();
  const X = (s?: string | null) => (s ? dayIdx(s, origin) * px : null);

  const cells = useMemo(() => {
    const out: { x: number; w: number; label: string }[] = [];
    const d = new Date(range.start);
    if (scale === 'month') {
      while (d < range.end) {
        const n = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1));
        out.push({ x: dayIdx(fmt(d), origin) * px, w: ((n.getTime() - d.getTime()) / 86400000) * px, label: `${d.getUTCFullYear()}.${String(d.getUTCMonth() + 1).padStart(2, '0')}` });
        d.setTime(n.getTime());
      }
    } else if (scale === 'week') {
      while (d.getUTCDay() !== 1) d.setUTCDate(d.getUTCDate() - 1);
      while (d < range.end) { out.push({ x: dayIdx(fmt(d), origin) * px, w: 7 * px, label: `${String(d.getUTCMonth() + 1).padStart(2, '0')}/${String(d.getUTCDate()).padStart(2, '0')}` }); d.setUTCDate(d.getUTCDate() + 7); }
    } else {
      while (d < range.end) { const wd = d.getUTCDay(); out.push({ x: dayIdx(fmt(d), origin) * px, w: px, label: d.getUTCDate() === 1 ? `${d.getUTCMonth() + 1}/1` : String(d.getUTCDate()) + (wd === 0 || wd === 6 ? '' : '') }); d.setUTCDate(d.getUTCDate() + 1); }
    }
    return out;
  }, [range, scale, px, origin]);

  const tx = X(todayStr());
  const bar = (cls: string, a?: string | null, b?: string | null, title?: string, onClick?: () => void, label?: string) => {
    const x1 = X(a); const x2 = X(b);
    if (x1 == null || x2 == null || x2 < x1) return null;
    return <div className={`g-bar ${cls}`} style={{ left: x1, width: Math.max(3, x2 - x1) }} title={title} onClick={onClick}>{label}</div>;
  };
  const ms = (cls: string, d?: string | null, title?: string, onClick?: () => void) => {
    const x = X(d);
    if (x == null) return null;
    return <div className={`g-ms ${cls}`} style={{ left: x }} title={`${title} ${d}`} onClick={onClick} />;
  };
  const inspOf = (pid: number) => inspections.filter((i) => i.permit_id === pid);

  return (
    <div className="gantt">
      <div className="gantt-scroll">
        <div style={{ width: width + 340 }}>
          <div className="g-row head g-head" style={{ height: 24 }}>
            <div className="g-label"><b>인허가 / 적용 공사</b></div>
            <div className="g-track" style={{ width, height: 24 }}>{cells.map((c, i) => <div key={i} className="g-cell" style={{ left: c.x, width: c.w }}>{c.label}</div>)}</div>
          </div>
          {showWpRows && wps.map((w) => (
            <div key={`wp${w.id}`} className="g-row wp">
              <div className="g-label"><span>{w.wp_code} {w.name}</span><span className="small muted" style={{ fontWeight: 400 }}>착공 {w.start_date || '미입력'} · 완료 {w.completion_date || '-'} · 사용개시 {w.use_start_date || '-'}</span></div>
              <div className="g-track" style={{ width }}>
                {cells.map((c, i) => <div key={i} className="g-grid" style={{ left: c.x }} />)}
                {tx != null && <div className="g-today" style={{ left: tx }} />}
                {bar('review', w.start_date, w.completion_date, `${w.wp_code} 공사기간 ${w.start_date} ~ ${w.completion_date}`, undefined, '공사')}
                {ms('start', w.start_date, `${w.wp_code} 인허가 대상 공사 착공일`)}
                {ms('approve', w.use_start_date, `${w.wp_code} 사용개시`)}
              </div>
            </div>
          ))}
          {permits.map((p) => {
            const submit = p.actual_submit || p.internal_target_submit;
            const approve = p.actual_approval || p.approval_target;
            const na = p.schedule_status === '산정 불가' || p.schedule_status === '해당 없음';
            return (
              <div key={p.id} className="g-row">
                <div className="g-label" style={{ cursor: 'pointer' }} onClick={() => onPermit(p.id)}>
                  <span><b className="mono">{p.permit_uid}</b> {p.name}</span>
                  <span className="small muted">{p.wps?.map((w: any) => w.wp_code).join(', ') || 'WP 미연결'} · {p.status}{p.flag ? ` · ${p.flag.flag}` : ''}{p.data_class === 'TEST' ? ' · TEST' : ''}</span>
                </div>
                <div className="g-track" style={{ width }}>
                  {cells.map((c, i) => <div key={i} className="g-grid" style={{ left: c.x }} />)}
                  {tx != null && <div className="g-today" style={{ left: tx }} />}
                  {na && <div className="small" style={{ position: 'absolute', left: 8, top: 7, color: p.schedule_status === '해당 없음' ? 'var(--gray)' : 'var(--red)' }}>{p.schedule_status === '해당 없음' ? `일정 대상 아님 (${p.applicability})` : '일정 산정 불가 — 법정 기준일/기한 DB 없음'}</div>}
                  {bar('prep', p.prep_start, p.review_start, `서류 준비 ${p.prep_start} ~ ${p.review_start}`, () => onPermit(p.id))}
                  {bar('review', p.review_start, p.internal_target_submit, `내부 검토 ${p.review_start} ~ ${p.internal_target_submit}`, () => onPermit(p.id))}
                  {bar('proc', submit, approve, `심사(법정 처리기간 ${p.legal_processing_days ?? '?'}일) ${submit} ~ ${approve}`, () => onPermit(p.id), '심사')}
                  {ms('target', p.internal_target_submit, '내부 목표 제출일', () => onPermit(p.id))}
                  {ms('deadline', p.legal_deadline, '법정 제출기한', () => onPermit(p.id))}
                  {ms('approval-req', p.approval_required_date, '승인 필요일 (법정)', () => onPermit(p.id))}
                  {ms('submit', p.actual_submit, '실제 제출일', () => onPermit(p.id))}
                  {ms('approve', p.actual_approval || p.approval_target, p.actual_approval ? '실제 승인일' : '승인 예상일', () => onPermit(p.id))}
                  {ms('start', p.milestone_date, p.milestone_label || '기준 공정일')}
                  {inspOf(p.id).map((i) => ms(`insp ${i.hold_point ? 'hold' : ''}`, i.actual_date || i.planned_date, `${i.name}${i.hold_point ? ' (Hold Point)' : ''}`, () => onPermit(p.id)))}
                </div>
              </div>
            );
          })}
          {!permits.length && <div className="muted" style={{ padding: 16 }}>표시할 인허가가 없습니다.</div>}
        </div>
      </div>
      <div className="legend">
        <span><i style={{ background: '#b9c3d0' }} />서류 준비(내부)</span><span><i style={{ background: '#8e9bb0' }} />내부 검토 / 공사기간</span><span><i style={{ background: '#4c83d9' }} />기관 심사(법정 처리기간)</span>
        <span><i className="d" style={{ background: '#2a65c7' }} />내부 목표 제출일</span><span><i className="d" style={{ background: '#d43b3b' }} />법정 제출기한</span><span><i className="d" style={{ background: '#d97706' }} />승인 필요일</span>
        <span><i className="d" style={{ background: '#1f2a37' }} />실제 제출</span><span><i className="d" style={{ background: '#1d8a4e' }} />승인(예상/실제)·사용개시</span><span><i style={{ background: '#6b46c1', width: 3 }} />착공일/기준 공정</span>
        <span><i style={{ background: '#0f766e', borderRadius: '50%' }} />검사</span><span><i style={{ background: '#c62f2f', borderRadius: '50%' }} />Hold Point 검사</span><span><i style={{ background: '#e5484d', width: 2 }} />오늘</span>
      </div>
    </div>
  );
}

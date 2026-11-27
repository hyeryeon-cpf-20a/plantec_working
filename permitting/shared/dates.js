// 날짜 계산 (YYYY-MM-DD, 시간대 영향 없도록 UTC 기준)

export function parseDate(s) {
  if (!s) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(s));
  if (!m) return null;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return Number.isNaN(d.getTime()) ? null : d;
}

export function fmt(d) {
  if (!d) return null;
  return d.toISOString().slice(0, 10);
}

export function isValidDate(s) {
  const d = parseDate(s);
  return !!d && fmt(d) === String(s).slice(0, 10);
}

export function today() {
  const n = new Date();
  return fmt(new Date(Date.UTC(n.getFullYear(), n.getMonth(), n.getDate())));
}

export function addCalendarDays(s, n) {
  const d = parseDate(s);
  if (!d) return null;
  d.setUTCDate(d.getUTCDate() + n);
  return fmt(d);
}

export function isBusinessDay(s, holidays) {
  const d = parseDate(s);
  const wd = d.getUTCDay();
  if (wd === 0 || wd === 6) return false;
  return !holidays.has(s);
}

/** n 영업일 이동 (n<0 이면 이전). 주말 및 holidays(Set<'YYYY-MM-DD'>) 제외 */
export function addBusinessDays(s, n, holidays = new Set()) {
  let cur = s;
  const step = n >= 0 ? 1 : -1;
  let left = Math.abs(n);
  while (left > 0) {
    cur = addCalendarDays(cur, step);
    if (isBusinessDay(cur, holidays)) left--;
  }
  return cur;
}

export function addDays(s, n, dayType = 'CALENDAR', holidays) {
  if (!s) return null;
  return dayType === 'BUSINESS' ? addBusinessDays(s, n, holidays) : addCalendarDays(s, n);
}

export function diffDays(a, b) {
  const x = parseDate(a); const y = parseDate(b);
  if (!x || !y) return null;
  return Math.round((x - y) / 86400000);
}

export function minDate(...ds) {
  const v = ds.filter(Boolean).sort();
  return v[0] || null;
}
export function maxDate(...ds) {
  const v = ds.filter(Boolean).sort();
  return v[v.length - 1] || null;
}

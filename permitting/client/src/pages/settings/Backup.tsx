import React from 'react';
import { api, download } from '../../api';
import { useUser } from '../../App';
import { useData, useRun, FileDrop, fmtDT, fmtSize } from '../../ui/core';

export default function Backup() {
  const me = useUser();
  const { data, reload } = useData(() => (me.role === 'ADMIN' ? api.get('/backups') : Promise.resolve([])), []);
  const run = useRun();
  if (me.role !== 'ADMIN') return <div className="banner warn">백업 및 복구는 시스템 관리자만 가능합니다.</div>;
  const restore = async (body: any, file?: File) => {
    if (!confirm('복구하면 현재 데이터가 백업 시점으로 교체됩니다. (복구 직전 자동 백업 생성) 계속할까요?')) return;
    const r = await run(() => (file ? api.upload('/backups/restore', file) : api.post('/backups/restore', body)));
    if (r) { alert(`${r.message}\n복구 전 자동 백업: ${r.pre_restore_backup}`); window.location.reload(); }
  };
  return (
    <div>
      <div className="page-head"><h1>백업 및 복구</h1><span className="sub">DB(프로젝트·Master·이력) + 첨부파일 원본 + 법령 버전 스냅샷을 하나의 ZIP으로 백업</span><div className="grow" />
        <button className="btn primary" onClick={async () => { await run(() => api.post('/backups'), '백업 생성'); reload(); }}>지금 백업</button></div>
      <div className="panel"><div className="ph"><h3>서버 백업 목록</h3></div>
        <table className="tbl"><thead><tr><th>파일</th><th>크기</th><th>생성일시</th><th /></tr></thead>
          <tbody>{(data || []).map((b: any) => <tr key={b.name}><td className="mono">{b.name}</td><td>{fmtSize(b.size)}</td><td>{fmtDT(b.created_at)}</td>
            <td><button className="btn sm" onClick={() => download(`/backups/${encodeURIComponent(b.name)}`)}>다운로드</button> <button className="btn sm danger" onClick={() => restore({ name: b.name })}>이 백업으로 복구</button></td></tr>)}
            {data && !data.length && <tr><td className="empty" colSpan={4}>백업 없음</td></tr>}</tbody></table></div>
      <div className="panel"><div className="ph"><h3>백업 파일 업로드 복구</h3></div><div className="pb"><FileDrop multiple={false} accept=".zip" label="PLANTEC 백업 ZIP 파일" onFiles={(f) => restore(null, f[0])} /></div></div>
    </div>
  );
}

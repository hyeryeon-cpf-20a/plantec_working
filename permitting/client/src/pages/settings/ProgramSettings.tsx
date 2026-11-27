import React, { useEffect, useState } from 'react';
import { api } from '../../api';
import { useUser } from '../../App';
import { useData, useRun } from '../../ui/core';

const KEYS = [['company_name', '회사명'], ['default_internal_buffer_days', '신규 프로젝트 기본 내부 여유일'], ['notice', '로그인 후 공지 문구']];

export default function ProgramSettings() {
  const me = useUser();
  const { data } = useData(() => api.get('/settings'), []);
  const { data: info } = useData(() => api.get('/app-info'), []);
  const { data: srv } = useData(() => (me.role === 'ADMIN' ? api.get('/server-info') : Promise.resolve(null)), []);
  const [v, setV] = useState<any>({});
  useEffect(() => { if (data) setV(data); }, [data]);
  const run = useRun();
  return (
    <div>
      <div className="page-head"><h1>프로그램 설정</h1></div>
      <div className="panel"><div className="ph"><h3>일반</h3>{me.role === 'ADMIN' && <button className="btn primary" onClick={() => run(() => api.put('/settings', v), '저장됨')}>저장</button>}</div>
        <div className="pb form">{KEYS.map(([k, l]) => <div key={k} className="field"><label>{l}</label><input className="inp" value={v[k] || ''} readOnly={me.role !== 'ADMIN'} onChange={(e) => setV({ ...v, [k]: e.target.value })} /></div>)}</div></div>
      {srv && <div className="panel"><div className="ph"><h3>서버 · 접속 정보</h3></div><div className="pb kv">
        <span className="k">직원 접속 주소</span><span>{srv.urls.map((u: string) => <div key={u}><b className="mono">{u}</b></div>)}{!srv.lan_shared && <div className="small" style={{ color: 'var(--orange)' }}>현재 이 서버 PC에서만 접속 가능 — 사내 공유는 config.env 에서 HOST=0.0.0.0 후 재시작</div>}</span>
        <span className="k">데이터 위치</span><span className="mono">{srv.data_dir}</span>
        <span className="k">자동 백업</span><span>{srv.backup_hour !== '' ? `매일 ${srv.backup_hour}시 · 최근 ${srv.backup_keep}개 보관` : '꺼짐 (config.env 의 PLANTEC_BACKUP_HOUR)'}</span>
        <span className="k">활성 사용자</span><span>{srv.users}명</span>
        <span className="k">Node.js</span><span>{srv.node}</span>
      </div></div>}
      <div className="panel"><div className="ph"><h3>운영 환경 · 보안</h3></div><div className="pb small">
        <ul>
          <li>{info?.name} {info?.version} — {info?.name_ko}</li>
          <li>사내망 또는 로컬 서버에서 실행되며, 프로젝트 데이터·첨부파일을 외부로 자동 전송하지 않습니다. 외부 AI 서비스·외부 API를 호출하지 않습니다.</li>
          <li>인터넷 연결 없이 DB 조회·판정·일정 산정이 가능합니다.</li>
          <li>데이터 저장 위치: 서버 <span className="mono">data/</span> 폴더 (plantec.db, files/, backups/). <span className="mono">PLANTEC_DATA_DIR</span> 환경변수로 사내 저장소 경로 지정 가능.</li>
          <li>사용자 권한(ADMIN/DB_ADMIN/USER/VIEWER) 및 프로젝트별 접근권한(OWNER/EDITOR/VIEWER)으로 관리됩니다. 모든 변경은 이력으로 기록됩니다.</li>
        </ul></div></div>
    </div>
  );
}

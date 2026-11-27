import React, { useState } from 'react';
import { api } from '../../api';
import { useProject } from '../../App';
import { useData } from '../../ui/core';
import { DataTable } from '../../ui/table';
import { AssetModal } from './Assets';

export default function EnvironmentPage() {
  const { project, canEdit } = useProject();
  const pid = encodeURIComponent(project.id);
  const { data, reload } = useData(() => api.get(`/projects/${pid}/eng/assets`), [pid]);
  const [edit, setEdit] = useState<any>(null);
  return (
    <div>
      <div className="page-head"><h1>설치환경</h1><span className="sub">사업소 내외 구분, 설치환경, 매설깊이, 인접 건축물·매설물 등 — 안전거리/방폭/매설배관 요구조건 판정 입력값</span></div>
      <div className="panel">
        <DataTable rows={data || []} onRow={(r) => setEdit(r)} cols={[
          { key: 'asset_kind', label: '구분', filter: true, render: (r) => r.asset_kind === 'LINE' ? '배관' : '설비', text: (r) => r.asset_kind === 'LINE' ? '배관' : '설비' },
          { key: 'tag_no', label: 'Tag / Line No.' }, { key: 'name', label: '명칭' },
          { key: 'inside_site', label: '사업소', render: (r) => r.inside_site == null ? <span className="muted">미입력</span> : r.inside_site ? '내' : '외' },
          { key: 'install_env', label: '설치환경', filter: true }, { key: 'install_location', label: '설치 위치' }, { key: 'pipe_install', label: '배관 설치 형태' },
          { key: 'burial_depth_m', label: '계획 매설깊이(m)', num: true }, { key: 'near_building_m', label: '인접 건축물(m)', num: true },
          { key: 'adjacent_utilities', label: '인접 매설물' },
          { key: 'buried', label: '매설 조건 (Variable DB)', render: (r) => <span className="small">{Object.entries(r.ext || {}).map(([k, val]: any) => `${k}=${Array.isArray(val) ? val.join('/') : val === true ? 'Y' : val === false ? 'N' : val}`).join(' · ')}</span> },
          { key: 'env_notes', label: '비고' },
        ]} />
      </div>
      {edit && <AssetModal module="eng" pid={pid} value={edit} fluids={[]} canEdit={canEdit} groups={['설치환경', '배관']} onClose={() => setEdit(null)} onDone={() => { setEdit(null); reload(); }} />}
    </div>
  );
}

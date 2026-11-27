import React, { useState } from 'react';
import { api, fileUrl } from '../../api';
import { useProject } from '../../App';
import { useData, useRun, Modal, FileDrop, fmtDT, fmtSize, Badge, Loading } from '../../ui/core';
import { DataTable } from '../../ui/table';
import { COMMON_DOC_TYPES } from '../../shared';

export default function CommonDocs() {
  const { project, canEdit } = useProject();
  const pid = encodeURIComponent(project.id);
  const { data, reload } = useData(() => api.get(`/projects/${pid}/documents?common=1`), [pid]);
  const [add, setAdd] = useState(false);
  const [open, setOpen] = useState<number | null>(null);
  return (
    <div>
      <div className="page-head"><h1>공통 문서함</h1><span className="sub">P&ID, Plot Plan, Equipment List, Line List 등 여러 인허가에서 공통으로 요구되는 문서를 한 번만 등록하고 각 제출서류에 연결합니다.</span><div className="grow" />{canEdit && <button className="btn primary" onClick={() => setAdd(true)}>+ 문서 등록</button>}</div>
      <div className="panel">
        <DataTable rows={data || []} onRow={(d) => setOpen(d.id)} cols={[
          { key: 'doc_uid', label: 'Doc ID' }, { key: 'title', label: '문서명' }, { key: 'doc_type', label: '유형', filter: true }, { key: 'doc_no', label: '문서번호' },
          { key: 'current_revision', label: 'Rev' }, { key: 'current_file', label: '파일', render: (d) => d.current_rev_id ? <a href={fileUrl(`/files/${d.current_rev_id}`)} onClick={(e) => e.stopPropagation()}>{d.current_file}</a> : '-' },
          { key: 'current_size', label: '크기', render: (d) => fmtSize(d.current_size) }, { key: 'current_uploaded_by', label: '업로드' }, { key: 'current_uploaded_at', label: '업로드일', render: (d) => fmtDT(d.current_uploaded_at) },
          { key: 'link_count', label: '연결 인허가 서류', num: true },
        ]} />
      </div>
      {add && <AddDoc pid={pid} onClose={() => setAdd(false)} onDone={() => { setAdd(false); reload(); }} />}
      {open != null && <DocDetail pid={pid} id={open} canEdit={canEdit} onClose={() => { setOpen(null); reload(); }} />}
    </div>
  );
}

function AddDoc({ pid, onClose, onDone }: any) {
  const run = useRun();
  const [v, setV] = useState<any>({ revision: '0', doc_type: 'P&ID' });
  const [file, setFile] = useState<File | null>(null);
  return (
    <Modal title="공통 문서 등록" onClose={onClose} size="narrow" footer={<><button className="btn" onClick={onClose}>취소</button><button className="btn primary" disabled={!file} onClick={async () => { const r = await run(() => api.upload(`/projects/${pid}/documents`, file!, { ...v, is_common: 1 }), '등록됨'); if (r) onDone(); }}>등록</button></>}>
      <div className="form" style={{ gridTemplateColumns: '1fr 1fr' }}>
        <div className="field full"><label>문서명</label><input className="inp" value={v.title || ''} onChange={(e) => setV({ ...v, title: e.target.value })} placeholder="비우면 파일명" /></div>
        <div className="field"><label>문서 유형</label><select className="inp" value={v.doc_type} onChange={(e) => setV({ ...v, doc_type: e.target.value })}>{COMMON_DOC_TYPES.map((t: string) => <option key={t}>{t}</option>)}</select></div>
        <div className="field"><label>문서번호</label><input className="inp" value={v.doc_no || ''} onChange={(e) => setV({ ...v, doc_no: e.target.value })} /></div>
        <div className="field"><label>Revision</label><input className="inp" value={v.revision} onChange={(e) => setV({ ...v, revision: e.target.value })} /></div>
        <div className="field"><label>비고</label><input className="inp" value={v.note || ''} onChange={(e) => setV({ ...v, note: e.target.value })} /></div>
        <div className="field full"><FileDrop multiple={false} onFiles={(f) => setFile(f[0])} label={file ? `선택: ${file.name} (${fmtSize(file.size)})` : '파일 끌어다 놓기 / 클릭'} /></div>
      </div>
      <p className="small muted">문서 유형이 인허가 서류 DB의 "공통 문서 유형"과 같으면 신규 판정 반영 시 자동으로 연결 후보가 됩니다.</p>
    </Modal>
  );
}

export function DocDetail({ pid, id, canEdit, onClose }: any) {
  const run = useRun();
  const { data, reload } = useData(() => api.get(`/projects/${pid}/documents/${id}`), [id]);
  const [file, setFile] = useState<File | null>(null);
  const [rev, setRev] = useState('');
  const [note, setNote] = useState('');
  const [affected, setAffected] = useState<any[] | null>(null);
  if (!data) return <Modal title="문서" onClose={onClose}><Loading /></Modal>;
  return (
    <Modal title={`${data.doc_uid} ${data.title}`} onClose={onClose} size="wide">
      <div className="grid g2">
        <div>
          <h3>Revision 이력</h3>
          <table className="tbl"><thead><tr><th>Rev</th><th>파일</th><th>크기</th><th>업로드</th><th>일시</th><th>내용</th><th /></tr></thead>
            <tbody>{data.revisions.map((r: any) => (
              <tr key={r.id}><td>{r.revision}{r.id === data.current_rev_id && <span className="badge green plain" style={{ marginLeft: 4 }}>현재</span>}</td>
                <td><a href={fileUrl(`/files/${r.id}`)}>{r.file_name}</a>{/^(application\/pdf|image\/)/.test(r.mime || '') && <> · <a href={fileUrl(`/files/${r.id}`, true)} target="_blank" rel="noreferrer">미리보기</a></>}</td>
                <td>{fmtSize(r.size)}</td><td>{r.uploaded_by}</td><td className="small">{fmtDT(r.uploaded_at)}</td><td className="small">{r.note}</td>
                <td>{canEdit && <button className="btn sm danger" onClick={async () => { if (confirm('이 Revision을 삭제할까요?')) { await run(() => api.del(`/projects/${pid}/revisions/${r.id}`), '삭제됨'); reload(); } }}>삭제</button>}</td></tr>))}</tbody></table>
          {canEdit && <div className="panel" style={{ marginTop: 10 }}><div className="ph"><h3>개정본 업로드</h3></div><div className="pb">
            <div className="row"><input className="inp" style={{ width: 100 }} placeholder="Rev" value={rev} onChange={(e) => setRev(e.target.value)} /><input className="inp" style={{ flex: 1, width: 'auto' }} placeholder="개정 내용" value={note} onChange={(e) => setNote(e.target.value)} /></div>
            <div style={{ marginTop: 6 }}><FileDrop multiple={false} onFiles={(f) => setFile(f[0])} label={file ? `선택: ${file.name}` : '개정 파일 선택'} /></div>
            <button className="btn primary" style={{ marginTop: 6 }} disabled={!file} onClick={async () => { const r = await run(() => api.upload(`/projects/${pid}/documents/${id}/revisions`, file!, { revision: rev, note }), '개정본 등록'); if (r) { setAffected(r.affected); setFile(null); setRev(''); setNote(''); reload(); } }}>개정 등록</button>
          </div></div>}
          {affected && <div className="banner warn" style={{ marginTop: 8 }}>개정으로 재검토가 필요한 인허가 서류 {affected.length}건{affected.length > 0 && <ul>{affected.map((a, i) => <li key={i}>{a.permit_uid} {a.permit_name} — {a.doc_uid} {a.name}{a.submitted ? ' (제출본 Revision 별도 보존)' : ''}</li>)}</ul>}</div>}
        </div>
        <div>
          <h3>연결된 인허가 항목</h3>
          <table className="tbl"><thead><tr><th>인허가</th><th>항목</th><th>연결 Rev</th><th>제출 Rev</th><th>상태</th></tr></thead>
            <tbody>{data.links.map((l: any) => (
              <tr key={l.id}><td>{l.permit_uid} {l.permit_name}</td><td>{l.entity_type === 'DOC_ITEM' ? '제출서류' : l.entity_type} · {l.label}</td><td>{l.linked_revision}</td><td>{l.submitted_revision || '-'}</td><td>{l.outdated ? <Badge s="재검토 필요" tone="orange" /> : <Badge s="최신" tone="green" />}</td></tr>))}
              {!data.links.length && <tr><td className="empty" colSpan={5}>연결 없음</td></tr>}</tbody></table>
        </div>
      </div>
    </Modal>
  );
}

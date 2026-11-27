import React, { useState } from 'react';
import { api, fileUrl } from '../api';
import { FileDrop, Modal, fmtDT, fmtSize, useData, useRun, Badge } from './core';

/** 항목(제출서류·검사·보완·증명서)별 첨부파일: 업로드, 다운로드, 교체(Revision), 공통 문서 연결, 연결 해제 */
export function Attachments({ pid, entityType, entityId, links, onChange, readonly }: {
  pid: string; entityType: string; entityId: number; links: any[]; onChange: () => void; readonly?: boolean;
}) {
  const run = useRun();
  const [pick, setPick] = useState(false);
  const [replace, setReplace] = useState<any>(null);
  const upload = async (files: File[]) => {
    for (const f of files) await run(() => api.upload(`/projects/${pid}/attach/${entityType}/${entityId}`, f), `첨부 완료: ${f.name}`);
    onChange();
  };
  return (
    <div>
      <ul className="filelist">
        {links.map((l) => (
          <li key={l.id}>
            <span className="tag">{l.doc_uid}</span>
            {l.is_common ? <span className="badge purple plain" title="공통 문서함">공통</span> : null}
            <span className="fn" title={l.current_file}>
              {l.current_rev_id ? <a href={fileUrl(`/files/${l.current_rev_id}`)}>{l.current_file || l.title}</a> : l.title}
            </span>
            <span className="small muted">Rev {l.current_revision ?? '-'} · {fmtSize(l.current_size)}</span>
            {l.linked_rev_id !== l.current_rev_id && <Badge s={`연결 후 개정 (Rev ${l.linked_revision ?? '-'}→${l.current_revision})`} tone="orange" />}
            {l.submitted_rev_id && <span className="badge green plain" title="제출 당시 Revision 보존">제출본 Rev {l.submitted_revision} {l.submitted_rev_id !== l.current_rev_id && <a href={fileUrl(`/files/${l.submitted_rev_id}`)}>↓</a>}</span>}
            {!readonly && <button className="btn sm" onClick={() => setReplace(l)} title="새 Revision으로 교체">교체</button>}
            {!readonly && !l.submitted_rev_id && <button className="btn sm danger" onClick={async () => { if (window.confirm('첨부 연결을 해제할까요? (파일 이력은 보존)')) { await run(() => api.del(`/projects/${pid}/links/${l.id}`)); onChange(); } }}>해제</button>}
          </li>
        ))}
        {!links.length && <li className="muted small">첨부파일 없음 (파일 첨부는 제출/승인 완료를 의미하지 않음)</li>}
      </ul>
      {!readonly && (
        <div className="row" style={{ marginTop: 6 }}>
          <div style={{ flex: 1 }}><FileDrop onFiles={upload} label="파일 끌어다 놓기 / 클릭 (PDF·Excel·Word·HWP·DWG·DXF·이미지·ZIP 등)" /></div>
          <button className="btn" onClick={() => setPick(true)}>공통 문서함에서 연결</button>
        </div>
      )}
      {pick && <CommonDocPicker pid={pid} onClose={() => setPick(false)} onPick={async (doc) => { await run(() => api.post(`/projects/${pid}/links`, { entity_type: entityType, entity_id: entityId, document_id: doc.id }), '연결됨'); setPick(false); onChange(); }} />}
      {replace && <ReplaceModal pid={pid} entityType={entityType} entityId={entityId} link={replace} onClose={() => setReplace(null)} onDone={() => { setReplace(null); onChange(); }} />}
    </div>
  );
}

function ReplaceModal({ pid, entityType, entityId, link, onClose, onDone }: any) {
  const run = useRun();
  const [rev, setRev] = useState('');
  const [note, setNote] = useState('');
  const [file, setFile] = useState<File | null>(null);
  return (
    <Modal title={`파일 교체 — ${link.doc_uid} ${link.title}`} onClose={onClose} size="narrow"
      footer={<><button className="btn" onClick={onClose}>취소</button><button className="btn primary" disabled={!file} onClick={async () => {
        const r = await run(() => api.upload(`/projects/${pid}/attach/${entityType}/${entityId}`, file!, { document_id: link.document_id, revision: rev, note }), '새 Revision 등록');
        if (r) onDone();
      }}>등록</button></>}>
      <p className="small muted">기존 Revision은 삭제되지 않고 이력으로 보존됩니다.{link.is_common ? ' 공통 문서이므로 이 문서를 사용하는 다른 인허가 서류에 재검토 표시가 됩니다.' : ''}</p>
      <div className="form">
        <div className="field"><label>새 Revision</label><input className="inp" value={rev} onChange={(e) => setRev(e.target.value)} placeholder="비우면 자동 증가" /></div>
        <div className="field"><label>변경 내용</label><input className="inp" value={note} onChange={(e) => setNote(e.target.value)} /></div>
        <div className="field full"><FileDrop multiple={false} onFiles={(f) => setFile(f[0])} label={file ? `선택: ${file.name}` : '파일 선택'} /></div>
      </div>
    </Modal>
  );
}

export function CommonDocPicker({ pid, onClose, onPick }: { pid: string; onClose: () => void; onPick: (d: any) => void }) {
  const { data } = useData(() => api.get(`/projects/${pid}/documents?common=1`), [pid]);
  return (
    <Modal title="공통 문서함에서 선택" onClose={onClose}>
      <table className="tbl">
        <thead><tr><th>Doc ID</th><th>문서명</th><th>유형</th><th>문서번호</th><th>Rev</th><th>파일</th><th>등록</th><th /></tr></thead>
        <tbody>
          {(data || []).map((d: any) => (
            <tr key={d.id}><td>{d.doc_uid}</td><td>{d.title}</td><td>{d.doc_type}</td><td>{d.doc_no}</td><td>{d.current_revision}</td><td className="small">{d.current_file}</td><td className="small">{fmtDT(d.current_uploaded_at)}</td>
              <td><button className="btn sm primary" onClick={() => onPick(d)}>연결</button></td></tr>
          ))}
          {data && !data.length && <tr><td className="empty" colSpan={8}>공통 문서함이 비어 있습니다. Project → 공통 문서함에서 먼저 등록하세요.</td></tr>}
        </tbody>
      </table>
    </Modal>
  );
}

'use client';

import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import {
  ALLOWED_CONTENT_TYPES, DOCUMENT_KINDS, MAX_UPLOAD_BYTES, documentCreateSchema, type DocumentDto,
} from '@mimic/shared';
import { api } from '@/lib/api';
import { label } from '@/lib/labels';

interface CreatedDocument {
  document: DocumentDto;
  upload: { url: string; method: 'PUT'; headers: Record<string, string> };
}

const fmtSize = (n: number) => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

export function DocumentsSection({
  clientId, documents, canDelete,
}: { clientId: string; documents: DocumentDto[]; canDelete: boolean }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onUpload(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const data = new FormData(form);
    const file = data.get('file') as File | null;
    if (!file || file.size === 0) return setError('请选择文件');

    // 1) 前端先用共享 schema 校验类型/大小，省一次无谓的请求；后端仍会再校验一次
    const meta = documentCreateSchema.safeParse({
      kind: data.get('kind'), filename: file.name, contentType: file.type, sizeBytes: file.size,
    });
    if (!meta.success) {
      return setError(`文件不符合要求：仅支持 ${ALLOWED_CONTENT_TYPES.join(' / ')}，且不超过 ${MAX_UPLOAD_BYTES / 1048576}MB`);
    }
    setBusy(true);
    setError(null);
    try {
      // 2) 向 api 登记，换取预签名上传 URL
      const created = await api<CreatedDocument>('POST', `/clients/${clientId}/documents`, meta.data);
      if (!created.ok) return setError(created.error);
      // 3) 浏览器把文件直接 PUT 到对象存储（不经过 api / Next）
      const put = await fetch(created.data.upload.url, {
        method: 'PUT', headers: created.data.upload.headers, body: file,
      });
      if (!put.ok) return setError(`上传失败（${put.status}）`);
      // 4) 通知 api 确认，由服务端核对文件真的在、大小类型一致
      const done = await api('POST', `/documents/${created.data.document.id}/complete`);
      if (!done.ok) return setError(done.error);
      form.reset();
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function download(id: string) {
    const res = await api<{ url: string }>('GET', `/documents/${id}/download-url`);
    if (!res.ok) return setError(res.error);
    window.open(res.data.url, '_blank');
  }

  async function remove(id: string) {
    const res = await api('DELETE', `/documents/${id}`);
    if (!res.ok) return setError(res.error);
    router.refresh();
  }

  return (
    <section className="card">
      <h2>文档</h2>
      {documents.length === 0 ? (
        <p className="muted">暂无文档</p>
      ) : (
        <table>
          <thead>
            <tr><th>类型</th><th>文件名</th><th>大小</th><th>状态</th><th /></tr>
          </thead>
          <tbody>
            {documents.map((d) => (
              <tr key={d.id}>
                <td>{label(d.kind)}</td>
                <td>{d.filename}</td>
                <td>{fmtSize(d.sizeBytes)}</td>
                <td><span className={`badge ${d.status === 'UPLOADED' ? 'ok' : ''}`}>{label(d.status)}</span>
                  {d.contentVerified === true && <span className="badge ok" title={`SHA-256 ${d.sha256}`}>已校验</span>}
                  {d.contentVerified === false && <span className="badge warn" title="文件内容与声明的类型不一致">⚠ 内容与类型不符</span>}
                </td>
                <td className="actions">
                  {d.status === 'UPLOADED' && <button onClick={() => download(d.id)}>下载</button>}
                  {canDelete && <button onClick={() => remove(d.id)}>删除</button>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <form onSubmit={onUpload} onChange={() => error && setError(null)} className="row top-gap">
        <select name="kind" defaultValue="ID" aria-label="文档类型">
          {DOCUMENT_KINDS.map((k) => <option key={k} value={k}>{label(k)}</option>)}
        </select>
        <input name="file" type="file" accept={ALLOWED_CONTENT_TYPES.join(',')} />
        <button disabled={busy}>{busy ? '上传中…' : '上传'}</button>
        {error && <span className="error">{error}</span>}
      </form>
    </section>
  );
}

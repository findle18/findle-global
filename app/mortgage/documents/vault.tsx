// DocumentVault — the per-client document vault (client component).
// Renders the 3-category checklist (self-employed items only when the
// client is self-employed), an upload control per item, status
// missing / uploaded / verified, an extracted-text preview, and verify
// + delete actions. Uploads POST multipart to
// /api/mortgage/clients/[id]/documents; verify/delete hit
// /api/mortgage/documents/[id]. A stored file with no readable text
// shows "couldn't read — ask for a clearer copy" (scanned-photo OCR is
// Phase 2; nothing is guessed).
'use client';

import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { NovaButton } from '../../components/nova-kit/NovaKit';
import type { MortgageDocumentRow } from '../../../lib/mortgage-crm';
import type { ChecklistCategoryDef } from '../../../lib/mortgage-documents';

const PILL: React.CSSProperties = {
  display: 'inline-block',
  padding: '2px 10px',
  borderRadius: 999,
  fontSize: 12,
  fontWeight: 700,
};

function statusPill(status: string): React.ReactNode {
  if (status === 'verified') {
    return <span style={{ ...PILL, background: '#dcfce7', color: '#166534' }}>Verified</span>;
  }
  if (status === 'uploaded') {
    return <span style={{ ...PILL, background: '#dbeafe', color: '#1d4ed8' }}>Uploaded</span>;
  }
  return <span style={{ ...PILL, background: '#f1f5f9', color: '#475569' }}>Missing</span>;
}

export default function DocumentVault({
  clientId,
  clientName,
  checklist,
  documents,
}: {
  clientId: string;
  clientName: string;
  checklist: ChecklistCategoryDef[];
  documents: MortgageDocumentRow[];
}) {
  const router = useRouter();
  const [uploadingKey, setUploadingKey] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [previewId, setPreviewId] = useState<string | null>(null);
  const fileRefs = useRef<Record<string, HTMLInputElement | null>>({});

  async function upload(checklistKey: string, category: string, file: File | undefined) {
    if (!file) return;
    setUploadingKey(checklistKey);
    setError('');
    setMessage('');
    const form = new FormData();
    form.append('file', file);
    form.append('category', category);
    form.append('checklistKey', checklistKey);
    try {
      const res = await fetch(`/api/mortgage/clients/${clientId}/documents`, {
        method: 'POST',
        body: form,
      });
      const data = (await res.json()) as { error?: string; needsClearerCopy?: boolean };
      if (!res.ok) {
        setError(data.error ?? 'Could not upload the document.');
      } else if (data.needsClearerCopy) {
        setMessage('Uploaded — but the file could not be read. Ask for a clearer copy (a PDF with a text layer, not a photo of a page). Scanned-photo reading arrives in Phase 2.');
      } else {
        setMessage('Document uploaded.');
      }
      router.refresh();
    } catch {
      setError('Could not upload the document. Check your connection and try again.');
    } finally {
      setUploadingKey('');
    }
  }

  async function verify(docId: string) {
    setError('');
    try {
      const res = await fetch(`/api/mortgage/documents/${docId}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ status: 'verified' }),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        setError(data.error ?? 'Could not verify the document.');
        return;
      }
      router.refresh();
    } catch {
      setError('Could not verify the document. Check your connection and try again.');
    }
  }

  async function remove(docId: string, fileName: string | null) {
    if (!window.confirm(`Delete ${fileName ?? 'this document'}? The file will be removed from the vault.`)) return;
    setError('');
    try {
      const res = await fetch(`/api/mortgage/documents/${docId}`, { method: 'DELETE' });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        setError(data.error ?? 'Could not delete the document.');
        return;
      }
      router.refresh();
    } catch {
      setError('Could not delete the document. Check your connection and try again.');
    }
  }

  return (
    <div>
      {message ? (
        <p role="status" style={{ background: '#dcfce7', color: '#166534', padding: '10px 14px', borderRadius: 8, fontSize: 13 }}>
          {message}
        </p>
      ) : null}
      {error ? (
        <p role="alert" style={{ background: '#fee2e2', color: '#991b1b', padding: '10px 14px', borderRadius: 8, fontSize: 13 }}>
          {error}
        </p>
      ) : null}
      {checklist.map((cat) => (
        <section key={cat.key} className="nova-card" style={{ padding: 20, marginBottom: 16 }}>
          <h3 className="nova-card__title" style={{ marginBottom: 4 }}>{cat.title}</h3>
          <p className="nova-card__sub" style={{ marginBottom: 12 }}>
            {documents.filter((d) => d.category === cat.key).length} file
            {documents.filter((d) => d.category === cat.key).length === 1 ? '' : 's'} for {clientName}
          </p>
          <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
            {cat.items.map((item) => {
              const rows = documents.filter(
                (d) => d.category === cat.key && d.checklistKey === item.key,
              );
              const uploaded = rows.length > 0;
              return (
                <li key={item.key} style={{ borderTop: '1px solid #eef1f6', padding: '12px 0' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                    <span style={{ flex: 1, minWidth: 200, fontSize: 14, fontWeight: 600, color: '#0f1e3d' }}>
                      {item.label}
                      {item.optional ? (
                        <span style={{ fontWeight: 400, color: '#64748b', fontSize: 12 }}> · optional</span>
                      ) : null}
                    </span>
                    {uploaded ? statusPill(rows.some((r) => r.status === 'verified') ? 'verified' : 'uploaded') : statusPill('missing')}
                    <input
                      ref={(el) => {
                        fileRefs.current[item.key] = el;
                      }}
                      type="file"
                      accept=".pdf,.jpg,.jpeg,.png"
                      style={{ display: 'none' }}
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        e.target.value = '';
                        void upload(item.key, cat.key, f);
                      }}
                    />
                    <NovaButton
                      variant="secondary"
                      size="sm"
                      onClick={() => fileRefs.current[item.key]?.click()}
                      disabled={uploadingKey === item.key}
                    >
                      {uploadingKey === item.key ? 'Uploading…' : uploaded ? 'Upload another' : 'Upload'}
                    </NovaButton>
                  </div>
                  {rows.map((row) => (
                    <div key={row.id} style={{ marginTop: 10, paddingLeft: 8, borderLeft: '3px solid #e6e9f0' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                        <span style={{ fontSize: 13, fontWeight: 600, color: '#33415e' }}>{row.fileName ?? 'Unnamed file'}</span>
                        {statusPill(row.status)}
                        {row.extractedText ? (
                          <button
                            type="button"
                            onClick={() => setPreviewId(previewId === row.id ? null : row.id)}
                            style={{ background: 'none', border: 'none', color: '#2563eb', fontSize: 12, fontWeight: 700, cursor: 'pointer', padding: 0 }}
                          >
                            {previewId === row.id ? 'Hide text' : 'Preview text'}
                          </button>
                        ) : (
                          <span style={{ fontSize: 12, color: '#b45309' }}>
                            Couldn&apos;t read — ask for a clearer copy.
                          </span>
                        )}
                        {row.status !== 'verified' ? (
                          <button
                            type="button"
                            onClick={() => void verify(row.id)}
                            style={{ background: 'none', border: 'none', color: '#15803d', fontSize: 12, fontWeight: 700, cursor: 'pointer', padding: 0 }}
                          >
                            Mark verified
                          </button>
                        ) : null}
                        <button
                          type="button"
                          onClick={() => void remove(row.id, row.fileName)}
                          style={{ background: 'none', border: 'none', color: '#dc2626', fontSize: 12, fontWeight: 700, cursor: 'pointer', padding: 0 }}
                        >
                          Delete
                        </button>
                      </div>
                      {previewId === row.id && row.extractedText ? (
                        <pre
                          style={{
                            margin: '8px 0 0',
                            padding: 12,
                            background: '#f8fafc',
                            borderRadius: 8,
                            fontSize: 12,
                            whiteSpace: 'pre-wrap',
                            wordBreak: 'break-word',
                            maxHeight: 240,
                            overflow: 'auto',
                            color: '#33415e',
                          }}
                        >
                          {row.extractedText.slice(0, 4000)}
                        </pre>
                      ) : null}
                    </div>
                  ))}
                </li>
              );
            })}
          </ul>
        </section>
      ))}
      <p style={{ fontSize: 12, color: '#64748b' }}>
        Files are stored privately — only this broker can open them. PDFs are read automatically; photos and scans
        are stored as uploaded until scanned-photo reading arrives in Phase 2.{' '}
        <Link href={`/mortgage/clients/${clientId}`} style={{ color: '#2563eb' }}>
          Back to {clientName}&apos;s file
        </Link>
      </p>
    </div>
  );
}

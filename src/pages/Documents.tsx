import { useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { Copy, Edit3, FileText, Link2Off, Plus, RefreshCw, Star, Trash2 } from 'lucide-react';
import { useDb } from '../lib/store';
import { scopedAssetIds, useCan, useCurrentUser } from '../lib/session';
import { deleteDoc, upsert } from '../lib/actions';
import { nameOf } from '../lib/compute';
import { daysUntil, fileSize, fmtDate, fmtDateTime } from '../lib/utils';
import { DataTable } from '../components/ui/DataTable';
import { Badge, Empty, PageHeader, RouteTabs, RowMenu } from '../components/ui/Misc';
import { ConfirmDialog } from '../components/ui/Modal';
import { useToast } from '../components/ui/Toast';
import { DateCell, Guard } from '../components/common';
import { useEditors } from '../components/editors/Editors';
import { DocViewer } from './assets/Asset360';
import { DOC_CATEGORIES } from '../data/masters';
import type { Doc } from '../lib/types';

export function DocumentsPage() {
  const { tab } = useParams();
  const db = useDb();
  const can = useCan();
  const { open } = useEditors();
  return (
    <Guard module="documents">
      <PageHeader title="Documents" subtitle="Every document belongs to an asset, vendor, branch, compliance item or employee — this is a filtered view over all of them."
        actions={can('documents', 'create') && <button className="btn btn-primary" onClick={() => open({ kind: 'document' })}><Plus size={15} /> Add document</button>} />
      <RouteTabs tabs={[
        { to: '/documents', label: 'All documents' },
        { to: '/documents/shared', label: 'Shared links', count: db.shareLinks.filter((s) => !s.revoked).length },
        { to: '/documents/versions', label: 'Version history' },
      ]} />
      {!tab && <AllDocs />}
      {tab === 'shared' && <SharedLinks />}
      {tab === 'versions' && <Versions />}
    </Guard>
  );
}

function ownerLabel(db: ReturnType<typeof useDb>, d: Doc) {
  switch (d.ownerType) {
    case 'asset': return nameOf.asset(db, d.ownerId);
    case 'vendor': return nameOf.vendor(db, d.ownerId);
    case 'branch': return nameOf.branch(db, d.ownerId);
    case 'user': return nameOf.user(db, d.ownerId);
    default: return db.compliance.find((c) => c.id === d.ownerId)?.licenceType ?? '—';
  }
}

export function useVisibleDocs() {
  const db = useDb();
  const user = useCurrentUser();
  const ids = scopedAssetIds(db, user);
  return db.docs.filter((d) => d.ownerType !== 'asset' || ids.has(d.ownerId)).filter((d) => user?.role !== 'employee' || (d.ownerType === 'asset' && ids.has(d.ownerId)) || (d.ownerType === 'user' && d.ownerId === user.id));
}

function AllDocs() {
  const db = useDb();
  const can = useCan();
  const toast = useToast();
  const { open } = useEditors();
  const [params] = useSearchParams();
  const [view, setView] = useState<Doc | null>(null);
  const [del, setDel] = useState<Doc | null>(null);
  const rows = useVisibleDocs();
  return (
    <>
      <DataTable rows={rows} rowKey={(d) => d.id} onRowClick={setView} exportName="documents" initialQuery={params.get('q') ?? undefined}
        search={(d) => [d.title, d.number, d.issuer, d.category, ...d.tags, ownerLabel(db, d)].join(' ')} searchPlaceholder="Title, number, tag, owner…"
        filters={[
          { key: 'owner', label: 'Belongs to', options: [{ value: 'asset', label: 'Assets' }, { value: 'vendor', label: 'Vendors' }, { value: 'branch', label: 'Branches' }, { value: 'compliance', label: 'Compliance' }, { value: 'user', label: 'Employees' }], test: (d, v) => d.ownerType === v },
          { key: 'cat', label: 'Category', options: DOC_CATEGORIES.map((c) => ({ value: c, label: c })), test: (d, v) => d.category === v },
          { key: 'exp', label: 'Expiry', options: [{ value: '30', label: 'Expiring in 30 days' }, { value: '60', label: 'In 60 days' }, { value: '90', label: 'In 90 days' }, { value: 'expired', label: 'Expired' }, { value: 'starred', label: 'Starred' }], test: (d, v) => {
            if (v === 'starred') return !!d.starred;
            if (!d.expiryDate) return false;
            const n = daysUntil(d.expiryDate);
            return v === 'expired' ? n < 0 : n >= 0 && n <= Number(v);
          } },
        ]}
        initialSort={{ key: 'added', dir: 'desc' }}
        empty={<Empty icon={<FileText size={20} />} title="No documents yet">{can('documents', 'create') && <button className="btn btn-primary btn-sm" onClick={() => open({ kind: 'document' })}><Plus size={14} /> Upload</button>}</Empty>}
        columns={[
          { key: 'star', header: '', render: (d) => (
            <button className="btn btn-ghost btn-xs btn-icon" aria-label={d.starred ? 'Unstar' : 'Star'} onClick={(e) => { e.stopPropagation(); upsert('docs', { ...d, starred: !d.starred }, 'Document', d.title); }}>
              <Star size={14} fill={d.starred ? 'var(--accent)' : 'none'} color={d.starred ? 'var(--accent)' : 'currentColor'} />
            </button>
          ) },
          { key: 'title', header: 'Document', render: (d) => <span><b className="small">{d.title}</b><span className="cell-sub" style={{ display: 'block' }}>{d.versions.at(-1)?.fileName} · {fileSize(d.versions.at(-1)?.size ?? 0)}{d.versions.length > 1 ? ` · v${d.versions.length}` : ''}</span></span>, sort: (d) => d.title, exportValue: (d) => d.title },
          { key: 'cat', header: 'Category', render: (d) => <Badge>{d.category}</Badge>, sort: (d) => d.category, exportValue: (d) => d.category },
          { key: 'owner', header: 'Belongs to', render: (d) => <span className="small">{ownerLabel(db, d)}<span className="cell-sub" style={{ display: 'block' }}>{d.ownerType}</span></span>, sort: (d) => ownerLabel(db, d), exportValue: (d) => ownerLabel(db, d) },
          { key: 'num', header: 'Number', render: (d) => <span className="mono small">{d.number ?? '—'}</span>, exportValue: (d) => d.number },
          { key: 'exp', header: 'Expiry', render: (d) => <DateCell d={d.expiryDate} warnDays={30} />, sort: (d) => d.expiryDate ?? '9999', exportValue: (d) => d.expiryDate },
          { key: 'added', header: 'Added', render: (d) => <span className="small">{fmtDate(d.createdAt)}<span className="cell-sub" style={{ display: 'block' }}>{nameOf.user(db, d.createdBy)}</span></span>, sort: (d) => d.createdAt, exportValue: (d) => d.createdAt.slice(0, 10) },
          { key: 'a', header: '', className: 'actions', render: (d) => (
            <RowMenu items={[
              { label: 'Open', icon: <FileText size={14} />, onClick: () => setView(d) },
              { label: 'New version', icon: <RefreshCw size={14} />, onClick: () => open({ kind: 'docVersion', doc: d }), hidden: !can('documents', 'edit') },
              { label: 'Edit details', icon: <Edit3 size={14} />, onClick: () => open({ kind: 'document', doc: d }), hidden: !can('documents', 'edit') },
              { label: 'Delete', icon: <Trash2 size={14} />, danger: true, divider: true, onClick: () => setDel(d), hidden: !can('documents', 'delete') },
            ]} />
          ) },
        ]}
      />
      <DocViewer doc={view} onClose={() => setView(null)} onDelete={(d) => { setView(null); setDel(d); }} />
      <ConfirmDialog open={!!del} title="Delete document?" message={del ? `“${del.title}”, all its versions and share links are deleted — it also disappears from ${del.ownerType === 'asset' ? `the asset ${db.assets.find((a) => a.id === del.ownerId)?.code ?? ''} (Documents section)` : del.ownerType === 'vendor' ? 'the vendor' : del.ownerType === 'branch' ? 'the branch' : del.ownerType === 'compliance' ? 'the compliance item' : 'the employee record'}. The ${del.ownerType === 'user' ? 'employee' : del.ownerType} itself and its other records stay as they are.${db.obligations.some((o) => o.docId === del.id && o.status === 'open') ? ' Its expiry reminder is cancelled too.' : ''} This can’t be undone.` : ''}
        onConfirm={() => { if (del) { deleteDoc(del.id); toast({ type: 'success', title: 'Document deleted' }); } }} onClose={() => setDel(null)} />
    </>
  );
}

function SharedLinks() {
  const db = useDb();
  const can = useCan();
  const toast = useToast();
  return (
    <DataTable rows={db.shareLinks} rowKey={(s) => s.id} search={(s) => `${s.sharedWith} ${db.docs.find((d) => d.id === s.docId)?.title}`}
      empty={<Empty icon={<Link2Off size={20} />} title="No shared links"><p className="small">Open a document and choose “Share link”.</p></Empty>}
      columns={[
        { key: 'doc', header: 'Document', render: (s) => <b className="small">{db.docs.find((d) => d.id === s.docId)?.title ?? 'Deleted document'}</b> },
        { key: 'with', header: 'Shared with', render: (s) => s.sharedWith },
        { key: 'dl', header: 'Download', render: (s) => (s.allowDownload ? 'Allowed' : 'View only') },
        { key: 'exp', header: 'Expires', render: (s) => <DateCell d={s.expiresAt} warnDays={2} />, sort: (s) => s.expiresAt },
        { key: 'st', header: 'Status', render: (s) => <Badge tone={s.revoked ? 'neutral' : daysUntil(s.expiresAt) < 0 ? 'danger' : 'success'}>{s.revoked ? 'Revoked' : daysUntil(s.expiresAt) < 0 ? 'Expired' : 'Active'}</Badge> },
        { key: 'by', header: 'Created', render: (s) => <span className="small">{fmtDateTime(s.createdAt)}</span> },
        { key: 'a', header: '', className: 'actions', render: (s) => (
          <div className="row" style={{ justifyContent: 'flex-end' }}>
            <button className="btn btn-sm" onClick={() => { navigator.clipboard?.writeText(`${window.location.origin}${import.meta.env.BASE_URL}s/${s.token}`).catch(() => {}); toast({ type: 'success', title: 'Link copied' }); }}><Copy size={13} /> Copy</button>
            {can('documents', 'edit') && !s.revoked && <button className="btn btn-sm btn-danger-outline" onClick={() => { upsert('shareLinks', { ...s, revoked: true }, 'Share link', 'revoked'); toast({ type: 'success', title: 'Link revoked' }); }}>Revoke</button>}
          </div>
        ) },
      ]} />
  );
}

function Versions() {
  const db = useDb();
  const docs = useVisibleDocs();
  const rows = docs.flatMap((d) => d.versions.map((v) => ({ d, v })));
  return (
    <DataTable rows={rows} rowKey={(r) => `${r.d.id}_${r.v.version}`} search={(r) => `${r.d.title} ${r.v.fileName}`} initialSort={{ key: 'at', dir: 'desc' }}
      columns={[
        { key: 'doc', header: 'Document', render: (r) => <b className="small">{r.d.title}</b>, sort: (r) => r.d.title },
        { key: 'v', header: 'Version', render: (r) => <Badge tone={r.v.version === r.d.versions.length ? 'brand' : 'neutral'}>v{r.v.version}{r.v.version === r.d.versions.length ? ' · current' : ''}</Badge> },
        { key: 'f', header: 'File', render: (r) => <span className="small">{r.v.fileName} · {fileSize(r.v.size)}</span> },
        { key: 'by', header: 'Uploaded by', render: (r) => nameOf.user(db, r.v.uploadedBy) },
        { key: 'at', header: 'When', render: (r) => fmtDateTime(r.v.uploadedAt), sort: (r) => r.v.uploadedAt },
      ]} />
  );
}

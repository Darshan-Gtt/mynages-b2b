import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { ArrowLeftRight, Bell, Check, LogIn, LogOut, UserCheck, X } from 'lucide-react';
import { useDb } from '../lib/store';
import { scopedAssetIds, scopedAssets, useCan, useCurrentUser } from '../lib/session';
import { respondAck } from '../lib/actions';
import { nameOf, userWithRole } from '../lib/compute';
import { daysUntil, fmtDate, fmtDateTime } from '../lib/utils';
import { DataTable } from '../components/ui/DataTable';
import { Badge, Empty, PageHeader, RouteTabs } from '../components/ui/Misc';
import { Modal } from '../components/ui/Modal';
import { Field, Textarea } from '../components/ui/Form';
import { useToast } from '../components/ui/Toast';
import { AssetCell, AssetLink, Guard } from '../components/common';
import { useEditors } from '../components/editors/Editors';
import { opt } from '../components/editors/options';
import type { Acknowledgement } from '../lib/types';

export function CustodyPage() {
  const { tab = 'assignments' } = useParams();
  const db = useDb();
  const user = useCurrentUser()!;
  const can = useCan();
  const { open } = useEditors();
  const emp = user.role === 'employee';
  const myAcks = db.acks.filter((k) => k.status === 'pending' && (emp ? k.userId === user.id : true)).length;
  const t = emp ? 'acknowledgements' : tab;
  return (
    <Guard module="custody">
      <PageHeader title="Asset Custody" subtitle="Who holds what — assignments, check-out / check-in, transfers and acknowledgements."
        actions={can('custody', 'create') && !emp && <><button className="btn" onClick={() => open({ kind: 'checkout' })}><LogOut size={15} /> Check out</button><button className="btn btn-primary" onClick={() => open({ kind: 'transfer' })}><ArrowLeftRight size={15} /> New transfer</button></>} />
      <RouteTabs tabs={[
        { to: '/custody/assignments', label: 'Assignments', hidden: emp },
        { to: '/custody/checkouts', label: 'Check-out / check-in', count: db.checkouts.filter((c) => c.status === 'out').length, hidden: emp },
        { to: '/custody/transfers', label: 'Transfers', count: db.transfers.filter((x) => x.status === 'pending').length || undefined, hidden: emp },
        { to: '/custody/history', label: 'Custody history', hidden: emp },
        { to: '/custody/acknowledgements', label: 'Acknowledgements', count: myAcks },
      ]} />
      {t === 'assignments' && <Assignments />}
      {t === 'checkouts' && <Checkouts />}
      {t === 'transfers' && <Transfers />}
      {t === 'history' && <History />}
      {t === 'acknowledgements' && <Acks />}
    </Guard>
  );
}

function Assignments() {
  const db = useDb();
  const user = useCurrentUser();
  const can = useCan();
  const { open } = useEditors();
  const rows = scopedAssets(db, user).filter((a) => !/dispos|sold/i.test(nameOf.status(db, a.statusId)));
  return (
    <DataTable rows={rows} rowKey={(a) => a.id} exportName="custody-assignments" search={(a) => `${a.code} ${a.name} ${nameOf.user(db, a.custodianId)}`}
      initialFilters={{}}
      filters={[
        { key: 'st', label: 'Custody', options: [{ value: 'assigned', label: 'Assigned' }, { value: 'store', label: 'In store' }, { value: 'pending', label: 'Acknowledgement pending' }], test: (a, v) => v === 'assigned' ? !!a.custodianId : v === 'store' ? !a.custodianId : db.acks.some((k) => k.assetId === a.id && k.status === 'pending') },
        { key: 'u', label: 'Custodian', options: opt.users(db), test: (a, v) => a.custodianId === v },
        { key: 'b', label: 'Branch', options: opt.branches(db), test: (a, v) => a.branchId === v },
      ]}
      columns={[
        { key: 'a', header: 'Asset', render: (a) => <AssetCell a={a} />, sort: (a) => a.name, exportValue: (a) => `${a.code} ${a.name}` },
        { key: 'c', header: 'Custodian', render: (a) => (a.custodianId ? <span className="small">{userWithRole(db, a.custodianId)}</span> : <Badge>In store</Badge>), sort: (a) => nameOf.user(db, a.custodianId), exportValue: (a) => nameOf.user(db, a.custodianId) },
        { key: 'k', header: 'Acknowledgement', render: (a) => { const k = db.acks.filter((x) => x.assetId === a.id).sort((x, y) => y.createdAt.localeCompare(x.createdAt))[0]; return a.custodianId && k ? <Badge tone={k.status === 'accepted' ? 'success' : k.status === 'rejected' ? 'danger' : 'warning'}>{k.status}</Badge> : <span className="muted">—</span>; } },
        { key: 'w', header: 'Where', render: (a) => <span className="small">{nameOf.branch(db, a.branchId)} · {nameOf.location(db, a.locationId)}</span> },
        { key: 'x', header: '', className: 'actions', render: (a) => can('custody', 'create') && <button className="btn btn-sm" onClick={(e) => { e.stopPropagation(); open({ kind: 'assign', assetId: a.id }); }}><UserCheck size={13} /> {a.custodianId ? 'Reassign / return' : 'Assign'}</button> },
      ]} />
  );
}

function Checkouts() {
  const db = useDb();
  const user = useCurrentUser();
  const can = useCan();
  const { open } = useEditors();
  const ids = scopedAssetIds(db, user);
  const rows = db.checkouts.filter((c) => ids.has(c.assetId));
  return (
    <DataTable rows={rows} rowKey={(c) => c.id} exportName="checkouts" initialSort={{ key: 'out', dir: 'desc' }} search={(c) => `${nameOf.asset(db, c.assetId)} ${nameOf.user(db, c.userId)}`}
      initialFilters={{ s: 'out' }}
      filters={[{ key: 's', label: 'Status', options: [{ value: 'out', label: 'Out' }, { value: 'overdue', label: 'Overdue' }, { value: 'returned', label: 'Returned' }], test: (c, v) => (v === 'overdue' ? c.status === 'out' && daysUntil(c.expectedReturn) < 0 : c.status === v) }]}
      empty={<Empty icon={<LogOut size={20} />} title="Nothing checked out">{can('custody', 'create') && <button className="btn btn-sm btn-primary" onClick={() => open({ kind: 'checkout' })}>Check out an asset</button>}</Empty>}
      columns={[
        { key: 'a', header: 'Asset', render: (c) => <AssetLink id={c.assetId} />, exportValue: (c) => nameOf.asset(db, c.assetId) },
        { key: 'u', header: 'Borrower', render: (c) => nameOf.user(db, c.userId), exportValue: (c) => nameOf.user(db, c.userId) },
        { key: 'out', header: 'Out', render: (c) => fmtDateTime(c.outAt), sort: (c) => c.outAt, exportValue: (c) => c.outAt },
        { key: 'due', header: 'Due back', render: (c) => <span className={c.status === 'out' && daysUntil(c.expectedReturn) < 0 ? 'text-danger' : ''}>{fmtDate(c.expectedReturn)}</span>, sort: (c) => c.expectedReturn, exportValue: (c) => c.expectedReturn },
        { key: 'in', header: 'Returned', render: (c) => (c.inAt ? <span className="small">{fmtDate(c.inAt)} · {c.condition?.replace('_', ' ')}</span> : '—') },
        { key: 's', header: 'Status', render: (c) => <Badge tone={c.status === 'returned' ? 'success' : daysUntil(c.expectedReturn) < 0 ? 'danger' : 'warning'}>{c.status === 'returned' ? 'Returned' : daysUntil(c.expectedReturn) < 0 ? `Overdue ${-daysUntil(c.expectedReturn)}d` : 'Out'}</Badge> },
        { key: 'n', header: 'Notes', render: (c) => <span className="small muted">{c.notes ?? ''}</span> },
        { key: 'x', header: '', className: 'actions', render: (c) => c.status === 'out' && can('custody', 'edit') && <button className="btn btn-sm" onClick={() => open({ kind: 'checkin', checkout: c })}><LogIn size={13} /> Check in</button> },
      ]} />
  );
}

function Transfers() {
  const db = useDb();
  const user = useCurrentUser();
  const ids = scopedAssetIds(db, user);
  const rows = db.transfers.filter((x) => ids.has(x.assetId));
  return (
    <DataTable rows={rows} rowKey={(x) => x.id} exportName="transfers" initialSort={{ key: 'd', dir: 'desc' }} search={(x) => `${x.no} ${nameOf.asset(db, x.assetId)} ${x.reason ?? ''}`}
      filters={[
        { key: 's', label: 'Status', options: [{ value: 'pending', label: 'Pending approval' }, { value: 'completed', label: 'Completed' }, { value: 'rejected', label: 'Rejected' }], test: (x, v) => x.status === v },
        { key: 'sc', label: 'Scope', options: [{ value: 'inter_unit', label: 'Inter-unit' }, { value: 'intra_unit', label: 'Intra-unit' }], test: (x, v) => x.scope === v },
      ]}
      columns={[
        { key: 'no', header: 'No.', render: (x) => <span className="mono small">{x.no}</span>, sort: (x) => x.no, exportValue: (x) => x.no },
        { key: 'a', header: 'Asset', render: (x) => <AssetLink id={x.assetId} />, exportValue: (x) => nameOf.asset(db, x.assetId) },
        { key: 'f', header: 'From → to', render: (x) => <span className="small">{nameOf.branch(db, x.fromBranchId)} · {nameOf.location(db, x.fromLocationId)}<br />→ {nameOf.branch(db, x.toBranchId)} · {nameOf.location(db, x.toLocationId)}</span>, exportValue: (x) => `${nameOf.branch(db, x.fromBranchId)} -> ${nameOf.branch(db, x.toBranchId)}` },
        { key: 'c', header: 'Custodian', render: (x) => <span className="small">{x.fromCustodianId !== x.toCustodianId ? `${nameOf.user(db, x.fromCustodianId)} → ${nameOf.user(db, x.toCustodianId)}` : 'Unchanged'}</span> },
        { key: 'sc', header: 'Scope', render: (x) => <Badge tone={x.scope === 'inter_unit' ? 'info' : 'neutral'}>{x.scope === 'inter_unit' ? 'Inter-unit' : 'Intra-unit'}</Badge>, exportValue: (x) => x.scope },
        { key: 'src', header: 'Source', render: (x) => <span className="small">{x.source.replace('_', ' ')}</span> },
        { key: 'd', header: 'Date', render: (x) => fmtDate(x.date), sort: (x) => x.date, exportValue: (x) => x.date },
        { key: 's', header: 'Status', render: (x) => <Badge tone={x.status === 'completed' ? 'success' : x.status === 'pending' ? 'warning' : 'danger'}>{x.status}{x.requestId ? ` · ${db.requests.find((r) => r.id === x.requestId)?.no ?? ''}` : ''}</Badge>, exportValue: (x) => x.status },
      ]} />
  );
}

function History() {
  const db = useDb();
  const user = useCurrentUser();
  const ids = scopedAssetIds(db, user);
  const rows = [
    ...db.transfers.filter((x) => ids.has(x.assetId) && x.status === 'completed').map((x) => ({ id: x.id, at: x.createdAt, assetId: x.assetId, what: x.source === 'assignment' ? (x.toCustodianId ? `Assigned to ${nameOf.user(db, x.toCustodianId)}` : 'Returned to store') : `${x.scope === 'inter_unit' ? 'Inter-unit' : 'Intra-unit'} transfer ${x.no}`, who: x.toCustodianId ?? x.fromCustodianId, by: x.createdBy })),
    ...db.checkouts.filter((c) => ids.has(c.assetId)).flatMap((c) => [{ id: c.id + 'o', at: c.outAt, assetId: c.assetId, what: 'Checked out', who: c.userId, by: c.userId }, ...(c.inAt ? [{ id: c.id + 'i', at: c.inAt, assetId: c.assetId, what: `Checked in (${c.condition?.replace('_', ' ')})`, who: c.userId, by: c.userId }] : [])]),
    ...db.acks.filter((k) => ids.has(k.assetId) && k.respondedAt).map((k) => ({ id: k.id, at: k.respondedAt!, assetId: k.assetId, what: `Custody ${k.status}`, who: k.userId, by: k.userId })),
  ];
  return (
    <DataTable rows={rows} rowKey={(r) => r.id} initialSort={{ key: 'at', dir: 'desc' }} exportName="custody-history" search={(r) => `${r.what} ${nameOf.asset(db, r.assetId)} ${nameOf.user(db, r.who)}`}
      filters={[{ key: 'u', label: 'Person', options: opt.users(db), test: (r, v) => r.who === v }]}
      columns={[
        { key: 'at', header: 'When', render: (r) => fmtDateTime(r.at), sort: (r) => r.at, exportValue: (r) => r.at },
        { key: 'a', header: 'Asset', render: (r) => <AssetLink id={r.assetId} />, exportValue: (r) => nameOf.asset(db, r.assetId) },
        { key: 'w', header: 'Event', render: (r) => r.what, exportValue: (r) => r.what },
        { key: 'p', header: 'Person', render: (r) => nameOf.user(db, r.who), exportValue: (r) => nameOf.user(db, r.who) },
        { key: 'b', header: 'Recorded by', render: (r) => <span className="small muted">{nameOf.user(db, r.by)}</span> },
      ]} />
  );
}

function Acks() {
  const db = useDb();
  const user = useCurrentUser()!;
  const toast = useToast();
  const [resp, setResp] = useState<null | { k: Acknowledgement; accept: boolean }>(null);
  const [remarks, setRemarks] = useState('');
  const emp = user.role === 'employee';
  const ids = scopedAssetIds(db, user);
  const rows = db.acks.filter((k) => (emp ? k.userId === user.id : ids.has(k.assetId) || k.userId === user.id));
  return (
    <>
      <DataTable rows={rows} rowKey={(k) => k.id} initialSort={{ key: 'c', dir: 'desc' }} initialFilters={{ s: 'pending' }} search={(k) => `${nameOf.asset(db, k.assetId)} ${nameOf.user(db, k.userId)}`}
        filters={[{ key: 's', label: 'Status', options: [{ value: 'pending', label: 'Pending' }, { value: 'accepted', label: 'Accepted' }, { value: 'rejected', label: 'Rejected' }], test: (k, v) => k.status === v }]}
        empty={<Empty icon={<UserCheck size={20} />} title="No acknowledgements" />}
        columns={[
          { key: 'a', header: 'Asset', render: (k) => <AssetCell a={db.assets.find((x) => x.id === k.assetId)} />, exportValue: (k) => nameOf.asset(db, k.assetId) },
          { key: 'u', header: 'Custodian', render: (k) => nameOf.user(db, k.userId) },
          { key: 'c', header: 'Requested', render: (k) => fmtDate(k.createdAt), sort: (k) => k.createdAt },
          { key: 's', header: 'Status', render: (k) => <span><Badge tone={k.status === 'accepted' ? 'success' : k.status === 'rejected' ? 'danger' : 'warning'}>{k.status}</Badge>{k.remarks && <span className="cell-sub" style={{ display: 'block' }}>{k.remarks}</span>}</span> },
          { key: 'x', header: '', className: 'actions', render: (k) => k.status === 'pending' && (k.userId === user.id ? (
            <div className="row" style={{ justifyContent: 'flex-end' }}>
              <button className="btn btn-sm btn-primary" onClick={() => { setResp({ k, accept: true }); setRemarks(''); }}><Check size={13} /> Accept</button>
              <button className="btn btn-sm btn-danger-outline" onClick={() => { setResp({ k, accept: false }); setRemarks(''); }}><X size={13} /> Reject</button>
            </div>
          ) : <button className="btn btn-sm" onClick={() => toast({ type: 'success', title: 'Reminder sent', message: `${nameOf.user(db, k.userId)} was reminded to acknowledge` })}><Bell size={13} /> Remind</button>) },
        ]} />
      <Modal open={!!resp} onClose={() => setResp(null)} title={resp?.accept ? 'Accept custody' : 'Reject custody'} subtitle={resp ? nameOf.asset(db, resp.k.assetId) : ''} size="sm"
        footer={<><button className="btn" onClick={() => setResp(null)}>Cancel</button><button className={resp?.accept ? 'btn btn-primary' : 'btn btn-danger'} onClick={() => {
          if (!resp) return;
          if (!resp.accept && !remarks.trim()) { toast({ type: 'error', title: 'Tell us why you are rejecting' }); return; }
          respondAck(resp.k.id, resp.accept, remarks.trim());
          toast({ type: 'success', title: resp.accept ? 'Custody acknowledged' : 'Custody rejected', message: 'Your admin has been notified' });
          setResp(null);
        }}>{resp?.accept ? 'I have received it' : 'Reject'}</button></>}>
        <p className="small" style={{ marginBottom: 10 }}>{resp?.accept ? 'By accepting, you confirm you have received this asset in working condition and will take reasonable care of it.' : 'Tell your admin what is wrong (not received, damaged, wrong item).'}</p>
        <Field label="Remarks" optional={resp?.accept}><Textarea value={remarks} maxLength={500} onChange={(e) => setRemarks(e.target.value)} placeholder={resp?.accept ? 'e.g. Received with charger and bag' : 'e.g. Screen has a crack'} /></Field>
      </Modal>
    </>
  );
}

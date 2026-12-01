import { useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { ArrowDown, Check, CheckCircle2, CircleDashed, ClipboardCheck, Edit3, GitBranch, Plus, Send, Trash2, X, XCircle } from 'lucide-react';
import { useDb } from '../lib/store';
import { scopedAssetIds, useCan, useCurrentUser } from '../lib/session';
import { actOnRequest, approversFor, canAct, cancelRequest, removeRow, upsert } from '../lib/actions';
import { nameOf } from '../lib/compute';
import { cx, fmtDate, fmtDateTime, inr, label, uid } from '../lib/utils';
import { DataTable } from '../components/ui/DataTable';
import { Badge, Empty, PageHeader, RouteTabs, RowMenu } from '../components/ui/Misc';
import { ConfirmDialog, Drawer, Modal } from '../components/ui/Modal';
import { Field, Input, Select, Textarea } from '../components/ui/Form';
import { useToast } from '../components/ui/Toast';
import { AssetLink, Guard } from '../components/common';
import { useEditors } from '../components/editors/Editors';
import type { Request, RequestType, Workflow, WorkflowLevel } from '../lib/types';

const TYPES: { value: RequestType; label: string }[] = [
  { value: 'asset_request', label: 'New asset' }, { value: 'repair', label: 'Repair' }, { value: 'transfer', label: 'Transfer' }, { value: 'disposal', label: 'Disposal' },
  { value: 'status_change', label: 'Status change' }, { value: 'addition', label: 'Capital addition' }, { value: 'return', label: 'Return to store' },
];
const tone = (s: Request['status']) => (s === 'approved' ? 'success' : s === 'rejected' ? 'danger' : s === 'pending' ? 'warning' : 'neutral');

export function RequestsPage() {
  const { tab } = useParams();
  const db = useDb();
  const user = useCurrentUser()!;
  const can = useCan();
  const { open } = useEditors();
  const inbox = db.requests.filter((r) => canAct(db, user, r)).length;
  const emp = user.role === 'employee';
  const t = tab ?? (emp ? 'mine' : 'inbox');
  return (
    <Guard module="requests">
      <PageHeader title="Requests & Approvals" subtitle="New assets, repairs, transfers, disposals and capital additions — routed through multi-level approval workflows."
        actions={can('requests', 'create') && <button className="btn btn-primary" onClick={() => open({ kind: 'request' })}><Send size={15} /> New request</button>} />
      <RouteTabs tabs={[
        { to: '/requests/inbox', label: 'Approval inbox', count: inbox, hidden: emp },
        { to: '/requests/mine', label: 'My requests', count: db.requests.filter((r) => r.requestedBy === user.id && r.status === 'pending').length },
        { to: '/requests/all', label: 'All requests', hidden: emp },
        { to: '/requests/workflows', label: 'Approval workflows', hidden: !can('settings', 'edit') && user.role !== 'admin' },
      ]} />
      {t === 'workflows' ? <Workflows /> : <RequestList mode={t as 'inbox' | 'mine' | 'all'} />}
    </Guard>
  );
}

function RequestList({ mode }: { mode: 'inbox' | 'mine' | 'all' }) {
  const db = useDb();
  const user = useCurrentUser()!;
  const toast = useToast();
  const [params] = useSearchParams();
  const [sel, setSel] = useState<Request | null>(null);
  const [act, setAct] = useState<null | { r: Request; approve: boolean }>(null);
  const [comment, setComment] = useState('');
  const [cancel, setCancel] = useState<Request | null>(null);
  const ids = scopedAssetIds(db, user);
  const rows = db.requests.filter((r) => (mode === 'inbox' ? canAct(db, user, r) : mode === 'mine' ? r.requestedBy === user.id : !r.assetId || ids.has(r.assetId)));
  const live = sel ? db.requests.find((r) => r.id === sel.id) ?? sel : null;
  const doAct = () => {
    if (!act) return;
    try {
      actOnRequest(act.r.id, act.approve, comment);
      const after = db.workflows.find((w) => w.id === act.r.workflowId);
      const final = !after || act.r.currentLevel >= Math.max(...after.levels.map((l) => l.level));
      toast({ type: 'success', title: act.approve ? (final ? `${act.r.no} approved` : `Approved — sent to level ${act.r.currentLevel + 1}`) : `${act.r.no} rejected`, message: act.approve && final ? 'The change has been applied' : undefined });
      setAct(null); setSel(null); setComment('');
    } catch (e) { toast({ type: 'error', title: e instanceof Error ? e.message : 'Could not complete' }); }
  };
  return (
    <>
      <DataTable rows={rows} rowKey={(r) => r.id} onRowClick={setSel} exportName={`requests-${mode}`} initialSort={{ key: 'c', dir: 'desc' }} initialQuery={params.get('q') ?? undefined}
        initialFilters={mode === 'all' ? {} : mode === 'mine' ? {} : undefined}
        search={(r) => `${r.no} ${r.title} ${nameOf.user(db, r.requestedBy)} ${nameOf.asset(db, r.assetId)}`}
        filters={[
          { key: 't', label: 'Type', options: TYPES, test: (r, v) => r.type === v },
          { key: 's', label: 'Status', options: ['pending', 'approved', 'rejected', 'cancelled'].map((s) => ({ value: s, label: label(s) })), test: (r, v) => r.status === v },
        ]}
        empty={<Empty icon={<ClipboardCheck size={20} />} title={mode === 'inbox' ? 'Nothing waiting for your approval' : 'No requests'} />}
        columns={[
          { key: 'no', header: 'Request', render: (r) => <span><b className="small">{r.no} · {r.title}</b><span className="cell-sub" style={{ display: 'block' }}>{TYPES.find((x) => x.value === r.type)?.label}{r.assetId ? ` · ${nameOf.asset(db, r.assetId)}` : ''}</span></span>, sort: (r) => r.no, exportValue: (r) => `${r.no} ${r.title}` },
          { key: 'by', header: 'Requested by', render: (r) => <span className="small">{nameOf.user(db, r.requestedBy)}<span className="cell-sub" style={{ display: 'block' }}>{fmtDate(r.createdAt)}</span></span>, exportValue: (r) => nameOf.user(db, r.requestedBy) },
          { key: 'v', header: 'Value', className: 'num', render: (r) => (r.estimatedValue ? inr(r.estimatedValue) : '—'), sort: (r) => r.estimatedValue ?? 0, exportValue: (r) => r.estimatedValue },
          { key: 'w', header: 'Workflow · level', render: (r) => { const wf = db.workflows.find((w) => w.id === r.workflowId); return <span className="small">{wf?.name ?? 'Default (Admin)'}<span className="cell-sub" style={{ display: 'block' }}>{r.status === 'pending' ? `Level ${r.currentLevel} of ${wf?.levels.length ?? 1} · ${approversFor(db, r, r.currentLevel).map((u) => u.name.split(' ')[0]).join(', ') || 'no approver'}` : '—'}</span></span>; } },
          { key: 's', header: 'Status', render: (r) => <Badge tone={tone(r.status)}>{r.status}</Badge>, exportValue: (r) => r.status },
          { key: 'c', header: 'Created', render: () => null, sort: (r) => r.createdAt, hidden: true },
          { key: 'x', header: '', className: 'actions', render: (r) => (
            <div className="row" style={{ justifyContent: 'flex-end', gap: 4 }} onClick={(e) => e.stopPropagation()}>
              {canAct(db, user, r) && <><button className="btn btn-sm btn-primary" onClick={() => { setAct({ r, approve: true }); setComment(''); }}><Check size={13} /> Approve</button><button className="btn btn-sm btn-danger-outline" onClick={() => { setAct({ r, approve: false }); setComment(''); }}><X size={13} /></button></>}
              {r.requestedBy === user.id && r.status === 'pending' && <button className="btn btn-sm" onClick={() => setCancel(r)}>Withdraw</button>}
            </div>
          ) },
        ]} />

      <Drawer open={!!live} onClose={() => setSel(null)} title={live ? `${live.no} · ${live.title}` : ''} icon={<span className="icon-tile sm"><ClipboardCheck size={17} /></span>}>
        {live && (() => {
          const wf = db.workflows.find((w) => w.id === live.workflowId);
          const levels = wf?.levels ?? [{ level: 1, approverType: 'role', approverId: 'admin' } as WorkflowLevel];
          return (
            <div className="stack-lg">
              <div className="row-wrap"><Badge tone={tone(live.status)}>{live.status}</Badge><Badge>{TYPES.find((x) => x.value === live.type)?.label}</Badge>{live.estimatedValue ? <Badge tone="brand">{inr(live.estimatedValue)}</Badge> : null}</div>
              <dl className="kv">
                <dt>Requested by</dt><dd>{nameOf.user(db, live.requestedBy)} · {fmtDateTime(live.createdAt)}</dd>
                {live.assetId && <><dt>Asset</dt><dd><AssetLink id={live.assetId} /></dd></>}
                {live.categoryId && <><dt>Category</dt><dd>{nameOf.category(db, live.categoryId)} × {live.quantity ?? 1}</dd></>}
                {live.neededBy && <><dt>Needed by</dt><dd>{fmtDate(live.neededBy)}</dd></>}
                <dt>Justification</dt><dd>{live.justification}</dd>
                <dt>Workflow</dt><dd>{wf?.name ?? 'Default — Admin approval'}</dd>
              </dl>
              <div>
                <h4 style={{ marginBottom: 10 }}>Approval trail</h4>
                <ol className="approval-trail">
                  <li><CheckCircle2 size={16} className="text-success" /> Submitted by {nameOf.user(db, live.requestedBy)} · {fmtDateTime(live.createdAt)}</li>
                  {levels.map((l) => {
                    const a = live.actions.find((x) => x.level === l.level && (x.action === 'approved' || x.action === 'rejected'));
                    const who = l.approverType === 'role' ? db.roles.find((r) => r.id === l.approverId)?.name : l.approverType === 'member' ? nameOf.user(db, l.approverId) : label(l.approverType);
                    return (
                      <li key={l.level} style={{ display: 'block' }}>
                        <span className="row" style={{ gap: 8 }}>
                          {a ? (a.action === 'approved' ? <CheckCircle2 size={16} className="text-success" /> : <XCircle size={16} className="text-danger" />) : <CircleDashed size={16} className={cx(live.status === 'pending' && live.currentLevel === l.level ? 'text-warning' : 'muted')} />}
                          <span>Level {l.level} · {who}{a ? ` — ${a.action} by ${nameOf.user(db, a.approverId)} · ${fmtDateTime(a.at)}` : live.status === 'pending' && live.currentLevel === l.level ? ` — waiting (${approversFor(db, live, l.level).map((u) => u.name).join(', ') || 'no approver assigned'})` : ''}</span>
                        </span>
                        {a?.comments && <p className="xs muted" style={{ marginLeft: 24 }}>“{a.comments}”</p>}
                      </li>
                    );
                  })}
                  {live.actions.filter((x) => x.action === 'cancelled').map((x, i) => <li key={i}><XCircle size={16} className="muted" /> Withdrawn by {nameOf.user(db, x.approverId)} · {fmtDateTime(x.at)}</li>)}
                </ol>
              </div>
              {canAct(db, user, live) && (
                <div className="row"><button className="btn btn-primary" onClick={() => { setAct({ r: live, approve: true }); setComment(''); }}><Check size={15} /> Approve</button><button className="btn btn-danger-outline" onClick={() => { setAct({ r: live, approve: false }); setComment(''); }}><X size={15} /> Reject</button></div>
              )}
            </div>
          );
        })()}
      </Drawer>

      <Modal open={!!act} onClose={() => setAct(null)} title={act?.approve ? `Approve ${act.r.no}` : `Reject ${act?.r.no}`} size="sm"
        footer={<><button className="btn" onClick={() => setAct(null)}>Cancel</button><button className={act?.approve ? 'btn btn-primary' : 'btn btn-danger'} onClick={doAct}>{act?.approve ? 'Approve' : 'Reject'}</button></>}>
        <p className="small" style={{ marginBottom: 10 }}>{act?.r.title}</p>
        <Field label="Comments" optional={act?.approve} hint={act?.approve ? undefined : 'Required — the requester sees this'}><Textarea value={comment} maxLength={500} onChange={(e) => setComment(e.target.value)} /></Field>
      </Modal>
      <ConfirmDialog open={!!cancel} title="Withdraw request?" message={`${cancel?.no} will be cancelled and approvers notified.`} confirmLabel="Withdraw"
        onConfirm={() => { if (cancel) { cancelRequest(cancel.id); toast({ type: 'success', title: 'Request withdrawn' }); } }} onClose={() => setCancel(null)} />
    </>
  );
}

function Workflows() {
  const db = useDb();
  const can = useCan();
  const toast = useToast();
  const [edit, setEdit] = useState<Workflow | null>(null);
  const [del, setDel] = useState<Workflow | null>(null);
  const blank: Workflow = { id: '', name: '', requestType: 'asset_request', levels: [{ level: 1, approverType: 'role', approverId: 'admin' }], priority: 1, isActive: true };
  const [err, setErr] = useState<string>();
  const save = () => {
    if (!edit) return;
    if (edit.name.trim().length < 3) { setErr(edit.name.trim() ? 'Name must be at least 3 characters' : 'Name is required'); return; }
    if (edit.priority < 1 || edit.priority > 99) { setErr('Rule order must be between 1 and 99'); return; }
    if (edit.levels.some((l) => l.approverType !== 'branch_manager' && l.approverType !== 'department_head' && !l.approverId)) { setErr('Every level needs an approver'); return; }
    if (edit.minValue !== undefined && edit.maxValue !== undefined && edit.maxValue < edit.minValue) { setErr('Max value must be more than min value'); return; }
    upsert('workflows', { ...edit, id: edit.id || uid('wf') }, 'Approval workflow', edit.name);
    toast({ type: 'success', title: 'Workflow saved' });
    setEdit(null);
  };
  const setLevel = (i: number, p: Partial<WorkflowLevel>) => edit && setEdit({ ...edit, levels: edit.levels.map((l, k) => (k === i ? { ...l, ...p } : l)) });
  return (
    <>
      <DataTable rows={db.workflows} rowKey={(w) => w.id} search={(w) => w.name}
        toolbar={can('requests', 'edit') && <button className="btn btn-primary btn-sm" onClick={() => { setEdit({ ...blank }); setErr(undefined); }}><Plus size={14} /> Add workflow</button>}
        columns={[
          { key: 'n', header: 'Workflow', render: (w) => <b className="small">{w.name}</b>, sort: (w) => w.name },
          { key: 't', header: 'Request type', render: (w) => TYPES.find((x) => x.value === w.requestType)?.label },
          { key: 'v', header: 'Value range', render: (w) => (w.minValue !== undefined || w.maxValue !== undefined ? `${inr(w.minValue ?? 0)} – ${w.maxValue !== undefined ? inr(w.maxValue) : 'no limit'}` : 'Any') },
          { key: 'l', header: 'Levels', render: (w) => <span className="small">{w.levels.map((l) => (l.approverType === 'role' ? db.roles.find((r) => r.id === l.approverId)?.name : l.approverType === 'member' ? nameOf.user(db, l.approverId) : label(l.approverType))).join(' → ')}</span> },
          { key: 's', header: 'Status', render: (w) => <Badge tone={w.isActive ? 'success' : 'neutral'}>{w.isActive ? 'Active' : 'Off'}</Badge> },
          { key: 'a', header: '', className: 'actions', render: (w) => <RowMenu items={[{ label: 'Edit', icon: <Edit3 size={14} />, onClick: () => { setEdit(structuredClone(w)); setErr(undefined); }, hidden: !can('requests', 'edit') }, { label: 'Delete', icon: <Trash2 size={14} />, danger: true, onClick: () => setDel(w), hidden: !can('requests', 'delete') }]} /> },
        ]} />
      <Drawer open={!!edit} onClose={() => setEdit(null)} title={edit?.id ? 'Edit workflow' : 'Add workflow'} icon={<span className="icon-tile sm"><GitBranch size={17} /></span>}>
        {edit && (
          <div className="stack">
            <div className="form-grid">
              <Field label="Name" required className="full"><Input value={edit.name} maxLength={60} onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></Field>
              <Field label="Request type" required><Select value={edit.requestType} onChange={(e) => setEdit({ ...edit, requestType: e.target.value as RequestType })}>{TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}</Select></Field>
              <Field label="Rule order" hint="Lower runs first when several match"><Input value={edit.priority} inputMode="numeric" maxLength={2} onChange={(e) => setEdit({ ...edit, priority: Number(e.target.value.replace(/\D/g, '')) || 1 })} /></Field>
              <Field label="Min value (₹)" optional><Input value={edit.minValue ?? ''} inputMode="numeric" maxLength={11} onChange={(e) => setEdit({ ...edit, minValue: e.target.value ? Number(e.target.value.replace(/\D/g, '')) : undefined })} /></Field>
              <Field label="Max value (₹)" optional><Input value={edit.maxValue ?? ''} inputMode="numeric" maxLength={11} onChange={(e) => setEdit({ ...edit, maxValue: e.target.value ? Number(e.target.value.replace(/\D/g, '')) : undefined })} /></Field>
            </div>
            <h4>Approval levels</h4>
            {edit.levels.map((l, i) => (
              <div key={i} className="stack-sm">
                {i > 0 && <ArrowDown size={14} className="muted" style={{ marginLeft: 10 }} />}
                <div className="level-row">
                  <Badge tone="brand">L{l.level}</Badge>
                  <Select value={l.approverType} onChange={(e) => setLevel(i, { approverType: e.target.value as WorkflowLevel['approverType'], approverId: undefined })} style={{ width: 170 }}>
                    <option value="role">Role</option><option value="member">Specific person</option><option value="branch_manager">Branch manager</option><option value="department_head">Department head</option>
                  </Select>
                  {l.approverType === 'role' && <Select value={l.approverId ?? ''} onChange={(e) => setLevel(i, { approverId: e.target.value })}><option value="">Choose role</option>{db.roles.filter((r) => r.id !== 'employee' && r.id !== 'viewer').map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</Select>}
                  {l.approverType === 'member' && <Select value={l.approverId ?? ''} onChange={(e) => setLevel(i, { approverId: e.target.value })}><option value="">Choose person</option>{db.users.filter((u) => u.status === 'active' && u.role !== 'employee').map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</Select>}
                  <span className="grow" />
                  {edit.levels.length > 1 && <button className="btn btn-ghost btn-sm btn-icon" aria-label="Remove level" onClick={() => setEdit({ ...edit, levels: edit.levels.filter((_, k) => k !== i).map((x, k) => ({ ...x, level: k + 1 })) })}><X size={14} /></button>}
                </div>
              </div>
            ))}
            {edit.levels.length < 4 && <button className="btn btn-sm" style={{ justifySelf: 'start' }} onClick={() => setEdit({ ...edit, levels: [...edit.levels, { level: edit.levels.length + 1, approverType: 'role', approverId: 'admin' }] })}><Plus size={14} /> Add level</button>}
            <label className="check"><input type="checkbox" checked={edit.isActive} onChange={(e) => setEdit({ ...edit, isActive: e.target.checked })} /> Active</label>
            {err && <div className="alert alert-danger small">{err}</div>}
            <div className="form-actions"><button className="btn" onClick={() => setEdit(null)}>Cancel</button><button className="btn btn-primary" onClick={save}>Save workflow</button></div>
          </div>
        )}
      </Drawer>
      <ConfirmDialog open={!!del} title="Delete workflow?" message={del ? `${del.name}. Pending requests using it fall back to Admin approval.` : ''} onConfirm={() => { if (del) { removeRow('workflows', del.id, 'Approval workflow', del.name); toast({ type: 'success', title: 'Workflow deleted' }); } }} onClose={() => setDel(null)} />
    </>
  );
}

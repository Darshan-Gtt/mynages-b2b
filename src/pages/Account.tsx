import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { Database, Download, FileText, HelpCircle, LifeBuoy, MessageSquare, ShieldAlert, Trash2 } from 'lucide-react';
import { getDb, useDb } from '../lib/store';
import { useCan, useCurrentUser } from '../lib/session';
import { upsert } from '../lib/actions';
import { nameOf } from '../lib/compute';
import { download, fmtDate, fmtDateTime, label, today, toCsv, uid } from '../lib/utils';
import { DataTable } from '../components/ui/DataTable';
import { Badge, PageHeader, RouteTabs, Stat } from '../components/ui/Misc';
import { ConfirmDialog } from '../components/ui/Modal';
import { EntityForm } from '../components/ui/EntityForm';
import { useToast } from '../components/ui/Toast';
import type { Feedback } from '../lib/types';

export function AccountPage() {
  const { tab } = useParams();
  const can = useCan();
  const admin = can('settings', 'edit');
  const t = tab ?? (admin ? 'audit-log' : 'help');
  return (
    <div>
      <PageHeader title="Account & Audit" subtitle="Audit trail, privacy and data, your plan and help." />
      <RouteTabs tabs={[
        { to: '/account/audit-log', label: 'Audit log', hidden: !can('audit') || !(admin || can('reports')) },
        { to: '/account/privacy', label: 'Privacy & data', hidden: !admin },
        { to: '/account/plan', label: 'Plan & usage', hidden: !admin },
        { to: '/account/help', label: 'Help & feedback' },
      ]} />
      {t === 'audit-log' && <AuditLog />}
      {t === 'privacy' && admin && <Privacy />}
      {t === 'plan' && admin && <Plan />}
      {t === 'help' && <Help />}
    </div>
  );
}

function AuditLog() {
  const db = useDb();
  return (
    <DataTable rows={db.auditLogs} rowKey={(l) => l.id} exportName="audit-log" initialSort={{ key: 'at', dir: 'desc' }} pageSize={25}
      search={(l) => `${l.action} ${l.entity} ${l.detail} ${nameOf.user(db, l.userId)}`}
      filters={[
        { key: 'u', label: 'User', options: db.users.map((u) => ({ value: u.id, label: u.name })), test: (l, v) => l.userId === v },
        { key: 'e', label: 'Entity', options: [...new Set(db.auditLogs.map((l) => l.entity))].sort().map((e) => ({ value: e, label: e })), test: (l, v) => l.entity === v },
      ]}
      empty={<div className="empty"><h4>No activity yet in this browser session</h4><p className="small">Every create, edit, delete, approval, sign-in and setting change is recorded here.</p></div>}
      columns={[
        { key: 'at', header: 'When', render: (l) => <span className="small nowrap">{fmtDateTime(l.at)}</span>, sort: (l) => l.at, exportValue: (l) => l.at },
        { key: 'u', header: 'User', render: (l) => nameOf.user(db, l.userId), exportValue: (l) => nameOf.user(db, l.userId) },
        { key: 'a', header: 'Action', render: (l) => <Badge>{l.action}</Badge>, exportValue: (l) => l.action },
        { key: 'e', header: 'Entity', render: (l) => <span className="small">{l.entity}</span>, exportValue: (l) => l.entity },
        { key: 'd', header: 'Detail', render: (l) => <span className="small">{l.detail}</span>, exportValue: (l) => l.detail },
      ]} />
  );
}

function Privacy() {
  const db = useDb();
  const user = useCurrentUser()!;
  const toast = useToast();
  const [confirm, setConfirm] = useState(false);
  return (
    <div className="grid-2" style={{ alignItems: 'start' }}>
      <div className="card card-pad stack">
        <div className="row"><span className="icon-tile"><Database size={18} /></span><div><b>Export all company data</b><p className="xs muted">A complete JSON export of this workspace — assets, documents index, ledger, users and settings.</p></div></div>
        <button className="btn" style={{ justifySelf: 'start' }} onClick={() => { download(`${db.settings.company.slug}-export-${today()}.json`, JSON.stringify(getDb(), null, 2), 'application/json'); toast({ type: 'success', title: 'Export downloaded' }); }}><Download size={15} /> Download export</button>
        <div className="row"><span className="icon-tile"><FileText size={18} /></span><div><b>User list (CSV)</b><p className="xs muted">For access reviews.</p></div></div>
        <button className="btn" style={{ justifySelf: 'start' }} onClick={() => download('users.csv', toCsv(db.users.map((u) => ({ name: u.name, email: u.email, role: u.role, status: u.status, last_active: u.lastActiveAt ?? '' }))))}><Download size={15} /> Download users</button>
      </div>
      <div className="card card-pad stack">
        <div className="row"><span className="icon-tile danger"><ShieldAlert size={18} /></span><div><b>Close workspace</b><p className="xs muted">Only the Owner can request closure. Data is kept for the retention period and can be exported before deletion.</p></div></div>
        <button className="btn btn-danger-outline" style={{ justifySelf: 'start' }} disabled={user.role !== 'owner'} onClick={() => setConfirm(true)}><Trash2 size={15} /> Request workspace closure</button>
        {user.role !== 'owner' && <p className="xs muted">Sign in as the Owner to request closure.</p>}
      </div>
      <ConfirmDialog open={confirm} title="Request workspace closure?" confirmLabel="Send request" message="Mynages Support will contact the Owner to confirm. Nothing is deleted until then, and you can export everything first."
        onConfirm={() => { upsert('feedback', { id: uid('fb'), type: 'question', subject: 'Workspace closure request', description: `Requested by ${user.name}`, at: new Date().toISOString(), by: user.id, status: 'open' } as Feedback, 'Privacy request', 'closure'); toast({ type: 'success', title: 'Closure request sent', message: 'Our team will confirm with you by email' }); }} onClose={() => setConfirm(false)} />
    </div>
  );
}

function Plan() {
  const db = useDb();
  const p = db.settings.plan;
  const usage = [
    { k: 'Users', used: db.users.filter((u) => u.status !== 'inactive').length, limit: p.limits.users },
    { k: 'Branches', used: db.branches.length, limit: p.limits.branches },
    { k: 'Assets', used: db.assets.length, limit: p.limits.assets },
    { k: 'Storage (GB)', used: Math.round((db.docs.reduce((s, d) => s + d.versions.reduce((x, v) => x + v.size, 0), 0) / 1024 ** 3) * 100) / 100, limit: p.limits.storageGb },
  ];
  return (
    <div className="stack">
      <div className="stats">
        <Stat label="Plan" value={p.name} sub="Assigned by contract" icon={<FileText size={19} />} />
        <Stat label="Contract" value={p.contractNo} sub={`Valid till ${fmtDate(p.validTill)}`} icon={<FileText size={19} />} tone="info" />
      </div>
      <div className="card">
        <div className="card-head"><h3>Usage vs limits</h3></div>
        <div className="card-body stack">
          {usage.map((u) => { const pct = Math.min(100, (u.used / Math.max(1, u.limit)) * 100); return (
            <div key={u.k} className="stack-sm"><div className="row between small"><b>{u.k}</b><span>{u.used.toLocaleString('en-IN')} / {u.limit.toLocaleString('en-IN')}</span></div><div className={`progress ${pct > 90 ? 'danger' : pct > 75 ? 'warn' : ''}`}><span style={{ width: `${pct}%` }} /></div></div>
          ); })}
          <p className="xs muted">Business plans are assigned by contract from the Mynages admin console. To change limits, contact your account manager or raise a billing question under Help.</p>
        </div>
      </div>
    </div>
  );
}

function Help() {
  const db = useDb();
  const user = useCurrentUser()!;
  const toast = useToast();
  const mine = db.feedback.filter((f) => f.by === user.id);
  const [k, setK] = useState(0);
  return (
    <div className="grid-2" style={{ alignItems: 'start' }}>
      <div className="card card-pad stack">
        <h3><MessageSquare size={16} style={{ display: 'inline', verticalAlign: -3 }} /> Send feedback or ask for help</h3>
        <EntityForm<Record<string, unknown>> key={k}
          fields={[
            { key: 'type', label: 'Type', type: 'select', required: true, options: ['question', 'bug', 'feedback', 'billing'].map((t) => ({ value: t, label: label(t) })) },
            { key: 'subject', label: 'Subject', type: 'text', required: true },
            { key: 'description', label: 'Details', type: 'textarea', required: true, validate: (v) => (String(v).trim().length < 10 ? 'Please add a little more detail' : undefined) },
          ]}
          initial={{ type: 'question' }} submitLabel="Send"
          onSubmit={(v) => { upsert('feedback', { id: uid('fb'), type: v.type as Feedback['type'], subject: String(v.subject), description: String(v.description), at: new Date().toISOString(), by: user.id, status: 'open' }, 'Support ticket', String(v.subject)); toast({ type: 'success', title: 'Sent to Mynages Support', message: 'We reply within one working day' }); setK(k + 1); }} />
        {mine.length > 0 && <div className="stack-sm"><b className="small">Your tickets</b>{mine.map((f) => <div key={f.id} className="list-row small"><div className="meta"><b>{f.subject}</b><span>{label(f.type)} · {fmtDateTime(f.at)}</span></div><Badge tone="warning">{f.status}</Badge></div>)}</div>}
      </div>
      <div className="card card-pad stack">
        <h3><HelpCircle size={16} style={{ display: 'inline', verticalAlign: -3 }} /> Quick help</h3>
        {[
          ['How do I add many assets at once?', 'Reports → Import: download the CSV template, fill it, upload. Every row is validated before saving.'],
          ['Why can’t I see some assets?', 'Your role has a branch or department scope. Ask an Admin to change it under Organisation → Users.'],
          ['How do transfers between branches work?', 'Inter-unit transfers go for approval (branch manager → Admin) and move the asset when approved. Moves within a branch apply immediately.'],
          ['How are reminders sent?', 'Each renewal has reminder presets (e.g. 30 and 7 days before). People listed under “Who gets reminded” receive them in-app and by email.'],
          ['How do I change the app colours and logo?', 'Settings → Branding & appearance. Save a draft, preview it, then publish.'],
        ].map(([q, a]) => <details key={q} className="faq"><summary className="small strong">{q}</summary><p className="small muted">{a}</p></details>)}
        <div className="alert alert-info small"><LifeBuoy size={15} /> Support: support@mynages.com · Mon–Sat 9:30 am – 6:30 pm IST</div>
      </div>
    </div>
  );
}

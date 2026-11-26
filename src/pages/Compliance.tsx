import { useState } from 'react';
import { Edit3, FileText, Plus, RefreshCw, ScrollText, Trash2 } from 'lucide-react';
import { setDb, useDb } from '../lib/store';
import { useCan, useCurrentUser } from '../lib/session';
import { completeObligation, withLog } from '../lib/actions';
import { nameOf } from '../lib/compute';
import { addMonths, daysUntil, label, today, uid } from '../lib/utils';
import { DataTable } from '../components/ui/DataTable';
import { Badge, Empty, PageHeader, RowMenu, Stat } from '../components/ui/Misc';
import { ConfirmDialog } from '../components/ui/Modal';
import { FormDrawer } from '../components/ui/EntityForm';
import { useToast } from '../components/ui/Toast';
import { AssetLink, DateCell, Guard } from '../components/common';
import { useEditors } from '../components/editors/Editors';
import { opt } from '../components/editors/options';
import type { ComplianceItem, Obligation } from '../lib/types';

const CYCLE_MONTHS: Record<ComplianceItem['renewalCycle'], number> = { yearly: 12, '2_years': 24, '3_years': 36, '5_years': 60 };
const state = (c: ComplianceItem) => { const d = daysUntil(c.expiryDate); return d < 0 ? 'expired' : d <= 60 ? 'expiring' : 'active'; };

export function CompliancePage() {
  const db = useDb();
  const user = useCurrentUser();
  const can = useCan();
  const toast = useToast();
  const { open } = useEditors();
  const [edit, setEdit] = useState<ComplianceItem | 'new' | null>(null);
  const [renew, setRenew] = useState<ComplianceItem | null>(null);
  const [del, setDel] = useState<ComplianceItem | null>(null);
  const rows = db.compliance.filter((c) => user?.scopeType !== 'branch' || c.branchId === user.scopeId);
  const cur = edit && edit !== 'new' ? edit : undefined;
  return (
    <Guard module="compliance">
      <PageHeader title="Compliance Register" subtitle="Licences and inspections — fire NOC, factory licence, pollution consent, lift inspection — with renewal reminders and certificates."
        actions={can('compliance', 'create') && <button className="btn btn-primary" onClick={() => setEdit('new')}><Plus size={15} /> Add licence</button>} />
      <div className="stats">
        <Stat label="Licences & inspections" value={rows.length} icon={<ScrollText size={19} />} />
        <Stat label="Expiring in 60 days" value={rows.filter((c) => state(c) === 'expiring').length} icon={<ScrollText size={19} />} tone="warn" />
        <Stat label="Expired" value={rows.filter((c) => state(c) === 'expired').length} icon={<ScrollText size={19} />} tone="danger" />
      </div>
      <DataTable rows={rows} rowKey={(c) => c.id} exportName="compliance-register" initialSort={{ key: 'e', dir: 'asc' }} search={(c) => `${c.licenceType} ${c.number} ${c.authority}`}
        filters={[{ key: 'b', label: 'Branch', options: opt.branches(db), test: (c, v) => c.branchId === v }, { key: 's', label: 'Status', options: [{ value: 'active', label: 'Valid' }, { value: 'expiring', label: 'Expiring' }, { value: 'expired', label: 'Expired' }], test: (c, v) => state(c) === v }]}
        empty={<Empty icon={<ScrollText size={20} />} title="No licences recorded" />}
        columns={[
          { key: 't', header: 'Licence / inspection', render: (c) => <span><b className="small">{c.licenceType}</b><span className="cell-sub mono" style={{ display: 'block' }}>{c.number}</span></span>, sort: (c) => c.licenceType, exportValue: (c) => c.licenceType },
          { key: 'au', header: 'Authority', render: (c) => <span className="small">{c.authority}</span>, exportValue: (c) => c.authority },
          { key: 'b', header: 'Branch / asset', render: (c) => <span className="small">{nameOf.branch(db, c.branchId)}{c.assetId && <span style={{ display: 'block' }}><AssetLink id={c.assetId} /></span>}</span>, exportValue: (c) => nameOf.branch(db, c.branchId) },
          { key: 'o', header: 'Owner', render: (c) => <span className="small">{nameOf.user(db, c.ownerId)}</span> },
          { key: 'cy', header: 'Cycle', render: (c) => label(c.renewalCycle) },
          { key: 'e', header: 'Expiry', render: (c) => <DateCell d={c.expiryDate} warnDays={60} />, sort: (c) => c.expiryDate, exportValue: (c) => c.expiryDate },
          { key: 's', header: 'Status', render: (c) => <Badge tone={state(c) === 'expired' ? 'danger' : state(c) === 'expiring' ? 'warning' : 'success'}>{state(c) === 'active' ? 'Valid' : state(c) === 'expiring' ? `${daysUntil(c.expiryDate)} days left` : 'Expired'}</Badge> },
          { key: 'd', header: 'Certificate', render: (c) => { const n = db.docs.filter((d) => d.ownerType === 'compliance' && d.ownerId === c.id).length; return n ? <Badge tone="brand"><FileText size={11} /> {n}</Badge> : <span className="muted">—</span>; } },
          { key: 'x', header: '', className: 'actions', render: (c) => (
            <RowMenu items={[
              { label: 'Record renewal', icon: <RefreshCw size={14} />, onClick: () => setRenew(c), hidden: !can('compliance', 'edit') },
              { label: 'Upload certificate', icon: <FileText size={14} />, onClick: () => open({ kind: 'document', ownerType: 'compliance', ownerId: c.id, category: 'Licence / NOC' }), hidden: !can('documents', 'create') },
              { label: 'Edit', icon: <Edit3 size={14} />, onClick: () => setEdit(c), hidden: !can('compliance', 'edit') },
              { label: 'Delete', icon: <Trash2 size={14} />, danger: true, divider: true, onClick: () => setDel(c), hidden: !can('compliance', 'delete') },
            ]} />
          ) },
        ]} />
      <FormDrawer<Record<string, unknown>> open={!!edit} onClose={() => setEdit(null)} title={cur ? 'Edit licence' : 'Add licence / inspection'}
        fields={[
          { key: 'licenceType', label: 'Type', type: 'text', required: true, placeholder: 'e.g. Fire NOC', full: true },
          { key: 'authority', label: 'Issuing authority', type: 'text', required: true },
          { key: 'number', label: 'Licence number', type: 'text', required: true },
          { key: 'branchId', label: 'Branch', type: 'select', required: true, options: opt.branches(db) },
          { key: 'assetId', label: 'Asset (if specific)', type: 'select', options: (v) => db.assets.filter((a) => a.branchId === v.branchId).map((a) => ({ value: a.id, label: `${a.code} · ${a.name}` })), emptyLabel: 'Whole branch' },
          { key: 'issueDate', label: 'Issue date', type: 'date', required: true },
          { key: 'expiryDate', label: 'Expiry date', type: 'date', required: true, validate: (v, f) => (String(v) <= String(f.issueDate) ? 'Must be after the issue date' : undefined) },
          { key: 'renewalCycle', label: 'Renewal cycle', type: 'select', required: true, options: Object.keys(CYCLE_MONTHS).map((k) => ({ value: k, label: label(k) })) },
          { key: 'ownerId', label: 'Responsible', type: 'select', required: true, options: opt.users(db) },
          { key: 'notes', label: 'Notes', type: 'textarea' },
        ]}
        initial={cur ? { ...cur } : { renewalCycle: 'yearly', issueDate: today(), expiryDate: addMonths(today(), 12), branchId: db.branches[0]?.id }}
        onSubmit={(v) => {
          const row = { ...(cur ?? {}), ...v, id: cur?.id ?? uid('cp') } as ComplianceItem;
          setDb((d) => {
            const exists = d.compliance.some((x) => x.id === row.id);
            let obligations = d.obligations;
            const ob = obligations.find((o) => o.complianceId === row.id && o.status === 'open');
            if (ob) obligations = obligations.map((o) => (o.id === ob.id ? { ...o, dueDate: row.expiryDate, notifyIds: [row.ownerId ?? o.notifyIds[0]] } : o));
            else obligations = [{ id: uid('obl'), title: `Renew ${row.licenceType} — ${nameOf.branch(d, row.branchId)}`, type: 'licence', branchId: row.branchId, assetId: row.assetId, dueDate: row.expiryDate, recurrence: 'none', autoRenew: false, reminders: ['rp_30d', 'rp_15d'], notifyIds: [row.ownerId!], status: 'open', complianceId: row.id, createdAt: new Date().toISOString(), createdBy: user!.id } as Obligation, ...obligations];
            return withLog({ ...d, obligations, compliance: exists ? d.compliance.map((x) => (x.id === row.id ? row : x)) : [row, ...d.compliance] }, exists ? 'updated' : 'created', 'Compliance item', row.licenceType, row.id);
          });
          toast({ type: 'success', title: cur ? 'Licence updated' : 'Licence added', message: 'Renewal reminder set 30 and 15 days before expiry' });
          setEdit(null);
        }} />
      <FormDrawer<Record<string, unknown>> open={!!renew} onClose={() => setRenew(null)} title={`Record renewal — ${renew?.licenceType}`}
        fields={[
          { key: 'number', label: 'New licence number', type: 'text', required: true },
          { key: 'issueDate', label: 'Renewed on', type: 'date', required: true },
          { key: 'expiryDate', label: 'New expiry', type: 'date', required: true },
        ]}
        initial={renew ? { number: renew.number, issueDate: today(), expiryDate: addMonths(renew.expiryDate > today() ? renew.expiryDate : today(), CYCLE_MONTHS[renew.renewalCycle]) } : {}}
        submitLabel="Save renewal"
        onSubmit={(v) => {
          if (!renew) return;
          const ob = db.obligations.find((o) => o.complianceId === renew.id && o.status === 'open');
          if (ob) completeObligation(ob.id, { paidOn: String(v.issueDate) });
          setDb((d) => withLog({
            ...d,
            compliance: d.compliance.map((x) => (x.id === renew.id ? { ...x, number: String(v.number), issueDate: String(v.issueDate), expiryDate: String(v.expiryDate) } : x)),
            obligations: [{ id: uid('obl'), title: `Renew ${renew.licenceType} — ${nameOf.branch(d, renew.branchId)}`, type: 'licence', branchId: renew.branchId, assetId: renew.assetId, dueDate: String(v.expiryDate), recurrence: 'none', autoRenew: false, reminders: ['rp_30d', 'rp_15d'], notifyIds: [renew.ownerId ?? user!.id], status: 'open', complianceId: renew.id, createdAt: new Date().toISOString(), createdBy: user!.id } as Obligation, ...d.obligations],
          }, 'renewed', 'Compliance item', renew.licenceType, renew.id));
          toast({ type: 'success', title: 'Renewal recorded', message: 'Upload the new certificate from the row menu' });
          setRenew(null);
        }} />
      <ConfirmDialog open={!!del} title="Delete licence?" message={`${del?.licenceType} and its open renewal reminder will be deleted.`}
        onConfirm={() => { if (del) { setDb((d) => withLog({ ...d, compliance: d.compliance.filter((x) => x.id !== del.id), obligations: d.obligations.filter((o) => !(o.complianceId === del.id && o.status === 'open')) }, 'deleted', 'Compliance item', del.licenceType)); toast({ type: 'success', title: 'Deleted' }); } }} onClose={() => setDel(null)} />
    </Guard>
  );
}

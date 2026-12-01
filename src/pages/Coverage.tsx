import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Edit3, Plus, RefreshCw, ShieldCheck, Trash2 } from 'lucide-react';
import { useDb } from '../lib/store';
import { scopedAssetIds, useCan, useCurrentUser } from '../lib/session';
import { deleteCoverage } from '../lib/actions';
import { coverageLabel, coverageState, isServiceContract, isWarrantyType, nameOf } from '../lib/compute';
import { daysUntil, inr, label, sum } from '../lib/utils';
import { DataTable } from '../components/ui/DataTable';
import { Badge, Empty, PageHeader, RowMenu, Stat, Tabs } from '../components/ui/Misc';
import { ConfirmDialog } from '../components/ui/Modal';
import { useToast } from '../components/ui/Toast';
import { AssetLink, CoverageBadge, DateCell, Guard } from '../components/common';
import { useEditors } from '../components/editors/Editors';
import { opt } from '../components/editors/options';
import type { Coverage } from '../lib/types';

/** Insurance and Warranties & AMC are views over the same coverage records (PRD §6.2). */
export function CoveragePage({ kind }: { kind: 'insurance' | 'warranties' }) {
  const db = useDb();
  const user = useCurrentUser();
  const can = useCan();
  const toast = useToast();
  const { open } = useEditors();
  const [params, setParams] = useSearchParams();
  const [del, setDel] = useState<Coverage | null>(null);
  const view = params.get('view') ?? 'current';
  const ids = scopedAssetIds(db, user);
  const base = db.coverages.filter((c) => ids.has(c.assetId) && (kind === 'insurance' ? c.type === 'insurance' : isWarrantyType(c.type)));
  const current = base.filter((c) => !c.supersededById);
  const rows = view === 'history' ? base.filter((c) => c.supersededById) : view === 'warranty' ? current.filter((c) => !isServiceContract(c.type)) : view === 'amc' ? current.filter((c) => isServiceContract(c.type)) : current;
  const st = params.get('state');
  const ins = kind === 'insurance';
  return (
    <Guard module={kind}>
      <PageHeader title={ins ? 'Insurance' : 'Warranties, AMC & CMC'} subtitle={ins ? 'All policies, each linked to the asset it covers. Renew in one click — the old policy moves to history.' : 'Manufacturer and extended warranties, AMC and CMC contracts with visit counts.'}
        actions={can(kind, 'create') && <button className="btn btn-primary" onClick={() => open({ kind: 'coverage', type: ins ? 'insurance' : 'warranty' })}><Plus size={15} /> {ins ? 'Add policy' : 'Add warranty / AMC'}</button>} />
      <div className="stats">
        <Stat label={ins ? 'Active policies' : 'Active contracts'} value={current.filter((c) => coverageState(c) === 'active').length} icon={<ShieldCheck size={19} />} />
        <Stat label="Expiring in 30 days" value={current.filter((c) => coverageState(c) === 'expiring').length} icon={<ShieldCheck size={19} />} tone="warn" onClick={() => setParams({ state: 'expiring' })} />
        <Stat label={ins ? 'Lapsed' : 'Expired'} value={current.filter((c) => coverageState(c) === 'lapsed').length} icon={<ShieldCheck size={19} />} tone="danger" onClick={() => setParams({ state: 'lapsed' })} />
        <Stat label={ins ? 'Annual premium' : 'Annual contract value'} value={inr(sum(current.filter((c) => coverageState(c) !== 'lapsed'), (c) => c.cost ?? 0), { compact: true })} sub={ins ? `Sum insured ${inr(sum(current, (c) => c.sumInsured ?? 0), { compact: true })}` : undefined} icon={<ShieldCheck size={19} />} tone="info" />
      </div>
      <div style={{ marginBottom: 12 }}>
        <Tabs value={view} onChange={(v) => setParams({ view: v })} tabs={ins ? [{ id: 'current', label: 'Policies', count: current.length }, { id: 'history', label: 'History', count: base.length - current.length }] : [{ id: 'current', label: 'All', count: current.length }, { id: 'warranty', label: 'Warranties', count: current.filter((c) => !isServiceContract(c.type)).length }, { id: 'amc', label: 'AMC / CMC contracts', count: current.filter((c) => isServiceContract(c.type)).length }, { id: 'history', label: 'History', count: base.length - current.length }]} />
      </div>
      <DataTable rows={rows} rowKey={(c) => c.id} exportName={kind} initialSort={{ key: 'end', dir: 'asc' }}
        initialFilters={st === 'attention' ? { s: 'attention' } : st ? { s: st } : undefined}
        search={(c) => `${c.number} ${nameOf.vendor(db, c.vendorId)} ${nameOf.asset(db, c.assetId)} ${c.policyType ?? ''}`}
        filters={[
          { key: 's', label: 'Status', options: [{ value: 'active', label: 'Active' }, { value: 'expiring', label: 'Expiring (30 days)' }, { value: 'lapsed', label: ins ? 'Lapsed' : 'Expired' }, { value: 'attention', label: 'Needs attention' }], test: (c, v) => (v === 'attention' ? ['expiring', 'lapsed'].includes(coverageState(c)) : coverageState(c) === v) },
          { key: 'v', label: ins ? 'Insurer' : 'Provider', options: opt.vendors(db, ins ? ['insurer'] : undefined), test: (c, v) => c.vendorId === v },
          ...(ins ? [{ key: 'p', label: 'Policy type', options: [...new Set(base.map((c) => c.policyType ?? ''))].filter(Boolean).map((p) => ({ value: p, label: p })), test: (c: Coverage, v: string) => c.policyType === v }] : []),
        ]}
        empty={<Empty icon={<ShieldCheck size={20} />} title={ins ? 'No policies' : 'No warranties or AMCs'} />}
        columns={[
          { key: 'n', header: ins ? 'Policy' : 'Contract', render: (c) => <span><b className="small mono">{c.number}</b><span className="cell-sub" style={{ display: 'block' }}>{ins ? c.policyType : label(c.type)}{c.visitsPerYear ? ` · ${c.visitsPerYear} visits/yr` : ''}</span></span>, sort: (c) => c.number, exportValue: (c) => c.number },
          { key: 'a', header: 'Asset', render: (c) => <AssetLink id={c.assetId} />, sort: (c) => nameOf.asset(db, c.assetId), exportValue: (c) => nameOf.asset(db, c.assetId) },
          { key: 'v', header: ins ? 'Insurer' : 'Provider', render: (c) => <span className="small">{nameOf.vendor(db, c.vendorId)}</span>, exportValue: (c) => nameOf.vendor(db, c.vendorId) },
          ...(ins ? [{ key: 'si', header: 'Sum insured', className: 'num', render: (c: Coverage) => (c.sumInsured ? inr(c.sumInsured) : '—'), sort: (c: Coverage) => c.sumInsured ?? 0, exportValue: (c: Coverage) => c.sumInsured }] : []),
          { key: 'c', header: ins ? 'Premium' : 'Value', className: 'num', render: (c) => (c.cost ? inr(c.cost) : '—'), sort: (c) => c.cost ?? 0, exportValue: (c) => c.cost },
          { key: 'end', header: 'Valid till', render: (c) => <DateCell d={c.endDate} warnDays={30} />, sort: (c) => c.endDate, exportValue: (c) => c.endDate },
          { key: 's', header: 'Status', render: (c) => <CoverageBadge c={c} />, sort: (c) => daysUntil(c.endDate) },
          { key: 'x', header: '', className: 'actions', render: (c) => !c.supersededById && (
            <div className="row" style={{ justifyContent: 'flex-end', gap: 4 }} onClick={(e) => e.stopPropagation()}>
              {can(kind, 'edit') && ['expiring', 'lapsed'].includes(coverageState(c)) && <button className="btn btn-sm" onClick={() => open({ kind: 'renewCoverage', coverage: c })}><RefreshCw size={13} /> Renew</button>}
              <RowMenu items={[
                { label: 'Renew', icon: <RefreshCw size={14} />, onClick: () => open({ kind: 'renewCoverage', coverage: c }), hidden: !can(kind, 'edit') },
                { label: 'Edit', icon: <Edit3 size={14} />, onClick: () => open({ kind: 'coverage', coverage: c }), hidden: !can(kind, 'edit') },
                { label: 'Delete', icon: <Trash2 size={14} />, danger: true, divider: true, onClick: () => setDel(c), hidden: !can(kind, 'delete') },
              ]} />
            </div>
          ) },
        ]} />
      {ins && <p className="xs muted" style={{ marginTop: 10 }}><Badge tone="neutral">Claims & claim pack — planned (P1)</Badge></p>}
      <ConfirmDialog open={!!del} title="Delete coverage record?" message={`${del?.number} and its open renewal reminder will be deleted.`} onConfirm={() => { if (del) { deleteCoverage(del.id); toast({ type: 'success', title: 'Deleted' }); } }} onClose={() => setDel(null)} />
    </Guard>
  );
}

import { useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { CalendarCheck, Edit3, Gauge, Plus, Trash2, Wrench } from 'lucide-react';
import { useDb } from '../lib/store';
import { scopedAssetIds, scopedAssets, useCan, useCurrentUser } from '../lib/session';
import { deleteService, removeRow, upsert } from '../lib/actions';
import { latestCalibration, nameOf } from '../lib/compute';
import { daysUntil, fmtDate, inr, label, sum } from '../lib/utils';
import { DataTable } from '../components/ui/DataTable';
import { Badge, Empty, PageHeader, RouteTabs, RowMenu, Stat } from '../components/ui/Misc';
import { ConfirmDialog } from '../components/ui/Modal';
import { useToast } from '../components/ui/Toast';
import { AssetLink, DateCell, Guard } from '../components/common';
import { useEditors } from '../components/editors/Editors';
import { opt } from '../components/editors/options';

export function MaintenancePage() {
  const { tab = 'schedules' } = useParams();
  const db = useDb();
  const user = useCurrentUser();
  const can = useCan();
  const { open } = useEditors();
  const ids = scopedAssetIds(db, user);
  const due = db.schedules.filter((s) => s.isActive && ids.has(s.assetId) && daysUntil(s.nextDue) <= 7).length;
  return (
    <Guard module="maintenance">
      <PageHeader title="Maintenance & Calibration" subtitle="Preventive schedules by date or meter, the service & repair log with downtime and cost, and calibration with certificates."
        actions={can('maintenance', 'create') && <><button className="btn" onClick={() => open({ kind: 'schedule' })}><CalendarCheck size={15} /> Add schedule</button><button className="btn btn-primary" onClick={() => open({ kind: 'service' })}><Plus size={15} /> Log service</button></>} />
      <RouteTabs tabs={[
        { to: '/maintenance/schedules', label: 'Schedules', count: due || undefined },
        { to: '/maintenance/log', label: 'Service & repair log' },
        { to: '/maintenance/calibration', label: 'Calibration' },
        { to: '/maintenance/downtime', label: 'Downtime & cost' },
      ]} />
      {tab === 'schedules' && <Schedules />}
      {tab === 'log' && <ServiceLogTab />}
      {tab === 'calibration' && <Calibration />}
      {tab === 'downtime' && <Downtime />}
    </Guard>
  );
}

function Schedules() {
  const db = useDb();
  const user = useCurrentUser();
  const can = useCan();
  const toast = useToast();
  const { open } = useEditors();
  const [params] = useSearchParams();
  const [del, setDel] = useState<string | null>(null);
  const ids = scopedAssetIds(db, user);
  const rows = db.schedules.filter((s) => ids.has(s.assetId));
  return (
    <>
      <DataTable rows={rows} rowKey={(s) => s.id} exportName="maintenance-schedules" initialSort={{ key: 'n', dir: 'asc' }} search={(s) => `${s.title} ${nameOf.asset(db, s.assetId)}`}
        initialFilters={params.get('due') ? { d: params.get('due')! } : undefined}
        filters={[
          { key: 'd', label: 'Due', options: [{ value: 'over', label: 'Overdue' }, { value: '7', label: 'Due in 7 days' }, { value: '30', label: 'Due in 30 days' }], test: (s, v) => (v === 'over' ? daysUntil(s.nextDue) < 0 : daysUntil(s.nextDue) <= Number(v)) },
          { key: 'k', label: 'Kind', options: ['preventive', 'inspection', 'lubrication', 'cleaning'].map((k) => ({ value: k, label: label(k) })), test: (s, v) => s.kind === v },
          { key: 'a', label: 'Active', options: [{ value: 'y', label: 'Active' }, { value: 'n', label: 'Paused' }], test: (s, v) => s.isActive === (v === 'y') },
        ]}
        empty={<Empty icon={<CalendarCheck size={20} />} title="No maintenance schedules">{can('maintenance', 'create') && <button className="btn btn-sm btn-primary" onClick={() => open({ kind: 'schedule' })}>Add schedule</button>}</Empty>}
        columns={[
          { key: 't', header: 'Schedule', render: (s) => <span><b className="small">{s.title}</b><span className="cell-sub" style={{ display: 'block' }}>{label(s.kind)} · {s.basis === 'date' ? `every ${s.intervalDays} days` : `every ${s.meterInterval?.toLocaleString('en-IN')} ${s.meterUnit}`}</span></span>, sort: (s) => s.title, exportValue: (s) => s.title },
          { key: 'a', header: 'Asset', render: (s) => <AssetLink id={s.assetId} />, exportValue: (s) => nameOf.asset(db, s.assetId) },
          { key: 'v', header: 'Provider', render: (s) => <span className="small">{s.vendorId ? nameOf.vendor(db, s.vendorId) : 'In-house'}</span> },
          { key: 'r', header: 'Responsible', render: (s) => <span className="small">{nameOf.user(db, s.assigneeId)}</span> },
          { key: 'n', header: 'Next due', render: (s) => <DateCell d={s.nextDue} warnDays={7} />, sort: (s) => s.nextDue, exportValue: (s) => s.nextDue },
          { key: 's', header: 'Status', render: (s) => (!s.isActive ? <Badge>Paused</Badge> : daysUntil(s.nextDue) < 0 ? <Badge tone="danger">Overdue {-daysUntil(s.nextDue)}d</Badge> : daysUntil(s.nextDue) <= 7 ? <Badge tone="warning">Due soon</Badge> : <Badge tone="success">Scheduled</Badge>) },
          { key: 'x', header: '', className: 'actions', render: (s) => (
            <div className="row" style={{ justifyContent: 'flex-end', gap: 4 }} onClick={(e) => e.stopPropagation()}>
              {can('maintenance', 'create') && s.isActive && <button className="btn btn-sm" onClick={() => open({ kind: 'service', assetId: s.assetId, scheduleId: s.id })}><Wrench size={13} /> Log done</button>}
              <RowMenu items={[
                { label: 'Edit', icon: <Edit3 size={14} />, onClick: () => open({ kind: 'schedule', schedule: s }), hidden: !can('maintenance', 'edit') },
                { label: s.isActive ? 'Pause' : 'Resume', icon: <CalendarCheck size={14} />, onClick: () => { upsert('schedules', { ...s, isActive: !s.isActive }, 'Maintenance schedule', s.title); toast({ type: 'success', title: s.isActive ? 'Schedule paused' : 'Schedule resumed' }); }, hidden: !can('maintenance', 'edit') },
                { label: 'Delete', icon: <Trash2 size={14} />, danger: true, divider: true, onClick: () => setDel(s.id), hidden: !can('maintenance', 'delete') },
              ]} />
            </div>
          ) },
        ]} />
      <ConfirmDialog open={!!del} title="Delete schedule?" message="Past service entries are kept." onConfirm={() => { if (del) { removeRow('schedules', del, 'Maintenance schedule', del); toast({ type: 'success', title: 'Schedule deleted' }); } }} onClose={() => setDel(null)} />
    </>
  );
}

function ServiceLogTab() {
  const db = useDb();
  const user = useCurrentUser();
  const can = useCan();
  const toast = useToast();
  const { open } = useEditors();
  const [params] = useSearchParams();
  const [del, setDel] = useState<string | null>(null);
  const ids = scopedAssetIds(db, user);
  const rows = db.serviceLogs.filter((s) => ids.has(s.assetId));
  return (
    <>
      <DataTable rows={rows} rowKey={(s) => s.id} exportName="service-log" initialSort={{ key: 'd', dir: 'desc' }} initialQuery={params.get('q') ?? undefined}
        search={(s) => `${s.workDone} ${nameOf.asset(db, s.assetId)} ${nameOf.vendor(db, s.vendorId)} ${db.assets.find((a) => a.id === s.assetId)?.code}`}
        filters={[
          { key: 't', label: 'Type', options: ['preventive', 'breakdown', 'inspection', 'installation'].map((t) => ({ value: t, label: label(t) })), test: (s, v) => s.type === v },
          { key: 'v', label: 'Provider', options: opt.vendors(db), test: (s, v) => s.vendorId === v },
        ]}
        footer={<tfoot><tr><td colSpan={5}>Total</td><td className="num">{rows.reduce((x, s) => x + (s.downtimeHours ?? 0), 0)} h</td><td className="num">{inr(sum(rows, (s) => s.cost))}</td><td /></tr></tfoot>}
        columns={[
          { key: 'd', header: 'Date', render: (s) => fmtDate(s.date), sort: (s) => s.date, exportValue: (s) => s.date },
          { key: 'a', header: 'Asset', render: (s) => <AssetLink id={s.assetId} />, exportValue: (s) => nameOf.asset(db, s.assetId) },
          { key: 't', header: 'Type', render: (s) => <Badge tone={s.type === 'breakdown' ? 'danger' : 'neutral'}>{label(s.type)}</Badge>, exportValue: (s) => s.type },
          { key: 'w', header: 'Work done', render: (s) => <span className="small">{s.workDone}{s.reading && <span className="cell-sub" style={{ display: 'block' }}>Reading {s.reading}</span>}</span>, exportValue: (s) => s.workDone },
          { key: 'v', header: 'Provider', render: (s) => <span className="small">{s.vendorId ? nameOf.vendor(db, s.vendorId) : s.performedBy ?? 'In-house'}</span>, exportValue: (s) => nameOf.vendor(db, s.vendorId) },
          { key: 'dt', header: 'Downtime', className: 'num', render: (s) => (s.downtimeHours ? `${s.downtimeHours} h` : '—'), sort: (s) => s.downtimeHours ?? 0, exportValue: (s) => s.downtimeHours },
          { key: 'c', header: 'Cost', className: 'num', render: (s) => (s.cost ? inr(s.cost) : '—'), sort: (s) => s.cost, exportValue: (s) => s.cost },
          { key: 'x', header: '', className: 'actions', render: (s) => <RowMenu items={[{ label: 'Edit', icon: <Edit3 size={14} />, onClick: () => open({ kind: 'service', log: s }), hidden: !can('maintenance', 'edit') }, { label: 'Delete', icon: <Trash2 size={14} />, danger: true, onClick: () => setDel(s.id), hidden: !can('maintenance', 'delete') }]} /> },
        ]} />
      <ConfirmDialog open={!!del} title="Delete service entry?" message="Its linked expense is removed too." onConfirm={() => { if (del) { deleteService(del); toast({ type: 'success', title: 'Deleted' }); } }} onClose={() => setDel(null)} />
    </>
  );
}

function Calibration() {
  const db = useDb();
  const user = useCurrentUser();
  const can = useCan();
  const { open } = useEditors();
  const assets = scopedAssets(db, user).filter((a) => db.subcategories.find((s) => s.id === a.subcategoryId)?.requiresCalibration);
  const state = (id: string) => { const c = latestCalibration(db, id); if (!c) return 'never'; const d = daysUntil(c.nextDue); return d < 0 ? 'overdue' : d <= 30 ? 'due' : 'ok'; };
  return (
    <div className="stack">
      <div className="stats">
        <Stat label="Instruments under calibration control" value={assets.length} icon={<Gauge size={19} />} />
        <Stat label="Overdue" value={assets.filter((a) => state(a.id) === 'overdue').length} icon={<Gauge size={19} />} tone="danger" />
        <Stat label="Due in 30 days" value={assets.filter((a) => state(a.id) === 'due').length} icon={<Gauge size={19} />} tone="warn" />
        <Stat label="Certificates on file" value={db.docs.filter((d) => d.category === 'Calibration certificate').length} icon={<Gauge size={19} />} tone="info" />
      </div>
      <DataTable rows={assets} rowKey={(a) => a.id} exportName="calibration-register" initialSort={{ key: 'n', dir: 'asc' }} search={(a) => `${a.code} ${a.name}`}
        filters={[{ key: 's', label: 'Status', options: [{ value: 'overdue', label: 'Overdue' }, { value: 'due', label: 'Due in 30 days' }, { value: 'ok', label: 'Valid' }, { value: 'never', label: 'Never calibrated' }], test: (a, v) => state(a.id) === v }]}
        empty={<Empty icon={<Gauge size={20} />} title="No instruments need calibration"><p className="small">Turn on “requires calibration” for a subcategory in Settings → Categories.</p></Empty>}
        columns={[
          { key: 'a', header: 'Instrument', render: (a) => <AssetLink id={a.id} />, sort: (a) => a.name, exportValue: (a) => `${a.code} ${a.name}` },
          { key: 'f', header: 'Frequency', render: (a) => `${db.subcategories.find((s) => s.id === a.subcategoryId)?.calibrationMonths ?? 12} months` },
          { key: 'l', header: 'Last calibrated', render: (a) => { const c = latestCalibration(db, a.id); return c ? <span className="small">{fmtDate(c.calibratedOn)}<span className="cell-sub" style={{ display: 'block' }}>{c.certificateNo} · {c.result}</span></span> : '—'; }, exportValue: (a) => latestCalibration(db, a.id)?.calibratedOn },
          { key: 'n', header: 'Next due', render: (a) => <DateCell d={latestCalibration(db, a.id)?.nextDue} warnDays={30} />, sort: (a) => latestCalibration(db, a.id)?.nextDue ?? '0000', exportValue: (a) => latestCalibration(db, a.id)?.nextDue },
          { key: 'ag', header: 'Agency', render: (a) => { const c = latestCalibration(db, a.id); return <span className="small">{c ? (c.performedBy === 'internal' ? 'Internal' : nameOf.vendor(db, c.agencyId)) : '—'}</span>; } },
          { key: 's', header: 'Status', render: (a) => { const s = state(a.id); return <Badge tone={s === 'overdue' ? 'danger' : s === 'due' ? 'warning' : s === 'never' ? 'neutral' : 'success'}>{s === 'ok' ? 'Valid' : s === 'never' ? 'Never' : s === 'due' ? 'Due soon' : 'Overdue'}</Badge>; } },
          { key: 'x', header: '', className: 'actions', render: (a) => can('maintenance', 'create') && <button className="btn btn-sm" onClick={(e) => { e.stopPropagation(); open({ kind: 'calibration', assetId: a.id }); }}><Plus size={13} /> Record</button> },
        ]} />
    </div>
  );
}

function Downtime() {
  const db = useDb();
  const user = useCurrentUser();
  const assets = scopedAssets(db, user);
  const rows = assets.map((a) => {
    const logs = db.serviceLogs.filter((s) => s.assetId === a.id);
    return { a, events: logs.length, breakdowns: logs.filter((s) => s.type === 'breakdown').length, downtime: sum(logs, (s) => s.downtimeHours ?? 0), cost: sum(db.expenses.filter((e) => e.assetId === a.id && ['repair', 'service', 'spares', 'amc'].includes(e.type)), (e) => e.amount) };
  }).filter((r) => r.events > 0 || r.cost > 0);
  return (
    <DataTable rows={rows} rowKey={(r) => r.a.id} exportName="downtime-cost" initialSort={{ key: 'dt', dir: 'desc' }} search={(r) => `${r.a.code} ${r.a.name}`}
      columns={[
        { key: 'a', header: 'Asset', render: (r) => <AssetLink id={r.a.id} />, exportValue: (r) => r.a.name },
        { key: 'e', header: 'Service events', className: 'num', render: (r) => r.events, sort: (r) => r.events, exportValue: (r) => r.events },
        { key: 'b', header: 'Breakdowns', className: 'num', render: (r) => r.breakdowns, sort: (r) => r.breakdowns, exportValue: (r) => r.breakdowns },
        { key: 'dt', header: 'Downtime', className: 'num', render: (r) => `${r.downtime} h`, sort: (r) => r.downtime, exportValue: (r) => r.downtime },
        { key: 'c', header: 'Maintenance cost', className: 'num', render: (r) => inr(r.cost), sort: (r) => r.cost, exportValue: (r) => r.cost },
        { key: 'p', header: '% of purchase cost', className: 'num', render: (r) => `${((r.cost / Math.max(1, r.a.purchaseCost)) * 100).toFixed(1)}%`, sort: (r) => r.cost / Math.max(1, r.a.purchaseCost) },
      ]} />
  );
}

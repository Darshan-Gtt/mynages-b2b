import { useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { CheckCircle2, ClipboardCheck, ExternalLink, MapPin, Play, Plus, Printer, ScanLine, Search, Trash2 } from 'lucide-react';
import { useDb } from '../lib/store';
import { scopedAssetIds, scopedAssets, useCan, useCurrentUser } from '../lib/session';
import { ActionError, completeAuditSession, createAuditSession, recordScan, removeRow, resolveAuditItem, scanInSession } from '../lib/actions';
import { nameOf } from '../lib/compute';
import { addDays, cx, fmtDate, fmtDateTime, today } from '../lib/utils';
import { DataTable } from '../components/ui/DataTable';
import { Badge, Empty, PageHeader, RouteTabs, Stat } from '../components/ui/Misc';
import { ConfirmDialog } from '../components/ui/Modal';
import { FormDrawer } from '../components/ui/EntityForm';
import { Checkbox, Field, Input, Select } from '../components/ui/Form';
import { QrCode, Barcode } from '../components/ui/Qr';
import { useToast } from '../components/ui/Toast';
import { AssetCell, AssetLink, AssetStatus, Guard } from '../components/common';
import { TenantLogo } from '../components/layout/TenantLogo';
import { opt } from '../components/editors/options';
import type { Asset, AuditSession } from '../lib/types';

export function LabelsPage() {
  const { tab = 'print', sub } = useParams();
  const db = useDb();
  return (
    <Guard module="labels">
      {!(tab === 'audits' && sub) && (
        <>
          <PageHeader title="QR / Barcode Labels & Audit" subtitle="Print asset labels, scan to identify, and run physical verification with reconciliation." />
          <RouteTabs tabs={[
            { to: '/labels/print', label: 'Label printing' }, { to: '/labels/scan', label: 'Scan' }, { to: '/labels/log', label: 'Scan log', count: db.scans.length },
            { to: '/labels/audits', label: 'Audit sessions', count: db.auditSessions.length }, { to: '/labels/reconciliation', label: 'Reconciliation' },
          ]} />
        </>
      )}
      {tab === 'print' && <PrintLabels />}
      {tab === 'scan' && <ScanTab />}
      {tab === 'log' && <ScanLog />}
      {tab === 'audits' && (sub ? <AuditRun id={sub} /> : <Audits />)}
      {tab === 'reconciliation' && <Reconciliation />}
    </Guard>
  );
}

function PrintLabels() {
  const db = useDb();
  const user = useCurrentUser();
  const [params] = useSearchParams();
  const [ids, setIds] = useState<string[]>(() => (params.get('ids') ?? '').split(',').filter(Boolean));
  const [q, setQ] = useState('');
  const [fields, setFields] = useState({ name: true, location: true, logo: true, barcode: true });
  const [branch, setBranch] = useState('');
  const all = scopedAssets(db, user);
  const list = all.filter((a) => (!branch || a.branchId === branch) && (!q || `${a.code} ${a.name}`.toLowerCase().includes(q.toLowerCase())));
  const chosen = ids.map((id) => db.assets.find((a) => a.id === id)).filter((a): a is Asset => !!a);
  const brand = db.settings.brandingPublished.tokens;
  return (
    <div className="grid-2" style={{ gridTemplateColumns: 'minmax(0, 360px) minmax(0, 1fr)', alignItems: 'start' }}>
      <div className="card no-print">
        <div className="card-head"><h3>Choose assets</h3><span className="badge tone-brand">{ids.length} selected</span></div>
        <div className="card-body stack">
          <div className="row"><Input placeholder="Search…" value={q} onChange={(e) => setQ(e.target.value)} /><Select value={branch} onChange={(e) => setBranch(e.target.value)} style={{ width: 150 }}><option value="">All branches</option>{db.branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</Select></div>
          <div className="row"><button className="btn btn-sm" onClick={() => setIds([...new Set([...ids, ...list.map((a) => a.id)])])}>Select all shown ({list.length})</button><button className="btn btn-sm btn-ghost" onClick={() => setIds([])}>Clear</button></div>
          <div style={{ maxHeight: 360, overflow: 'auto', display: 'grid', gap: 2 }}>
            {list.map((a) => (
              <label key={a.id} className="check" style={{ padding: '6px 4px' }}>
                <input type="checkbox" checked={ids.includes(a.id)} onChange={(e) => setIds(e.target.checked ? [...ids, a.id] : ids.filter((x) => x !== a.id))} />
                <span><b className="small">{a.code}</b> · {a.name}</span>
              </label>
            ))}
          </div>
          <h4>Label shows</h4>
          <div className="stack-sm">
            <Checkbox checked={fields.name} onChange={(v) => setFields({ ...fields, name: v })}>Asset name</Checkbox>
            <Checkbox checked={fields.location} onChange={(v) => setFields({ ...fields, location: v })}>Branch & location</Checkbox>
            <Checkbox checked={fields.logo} onChange={(v) => setFields({ ...fields, logo: v })}>Company logo</Checkbox>
            <Checkbox checked={fields.barcode} onChange={(v) => setFields({ ...fields, barcode: v })}>Barcode strip</Checkbox>
          </div>
          <button className="btn btn-primary" disabled={!chosen.length} onClick={() => window.print()}><Printer size={15} /> Print {chosen.length} label{chosen.length === 1 ? '' : 's'}</button>
          <p className="xs muted">76 × 38 mm labels. The QR opens the asset’s 360° page when scanned with a phone.</p>
        </div>
      </div>
      <div>
        {chosen.length === 0 ? <div className="card"><Empty icon={<Printer size={20} />} title="Select assets to preview labels" /></div> : (
          <div className="label-sheet">
            {chosen.map((a) => (
              <div key={a.id} className="label">
                <QrCode value={`${window.location.origin}${import.meta.env.BASE_URL}assets/${a.id}`} size={96} label={a.code} />
                <div style={{ display: 'grid', alignContent: 'space-between', minWidth: 0 }}>
                  <div>
                    {fields.logo && <div className="row" style={{ gap: 4, marginBottom: 2 }}><TenantLogo tokens={brand} size={14} /><span style={{ fontSize: 8 }}>{brand.displayName}</span></div>}
                    <span className="l-code">{a.code}</span>
                    {fields.name && <b style={{ fontSize: 10, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{a.name}</b>}
                    {fields.location && <span>{nameOf.branch(db, a.branchId)} · {nameOf.location(db, a.locationId)}</span>}
                  </div>
                  {fields.barcode && <Barcode value={a.code} height={18} />}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function ScanTab() {
  const db = useDb();
  const user = useCurrentUser();
  const toast = useToast();
  const navigate = useNavigate();
  const [code, setCode] = useState('');
  const [found, setFound] = useState<Asset | null>(null);
  const [err, setErr] = useState<string>();
  const [branch, setBranch] = useState(user?.branchId ?? db.branches[0]?.id ?? '');
  const [location, setLocation] = useState('');
  const ids = scopedAssetIds(db, user);
  const scan = (e: React.FormEvent) => {
    e.preventDefault();
    const c = code.trim();
    const a = db.assets.find((x) => x.code.toLowerCase() === c.toLowerCase() || x.serialNo?.toLowerCase() === c.toLowerCase() || c.endsWith(`/assets/${x.id}`));
    if (!a) { setErr(`No asset matches “${c}”`); setFound(null); return; }
    if (!ids.has(a.id)) { setErr('This asset is outside your access scope'); setFound(null); return; }
    setErr(undefined);
    setFound(a);
    recordScan(a.id, branch, location || undefined, undefined, 'manual');
    toast({ type: 'success', title: `Scanned ${a.code}`, message: 'Logged with location and time' });
    setCode('');
  };
  return (
    <div className="grid-2" style={{ alignItems: 'start' }}>
      <form className="card card-pad stack" onSubmit={scan}>
        <h3><ScanLine size={17} style={{ display: 'inline', verticalAlign: -3 }} /> Scan or type a code</h3>
        <p className="small muted">Use a USB / Bluetooth barcode scanner (it types into this box), paste the QR link, or type the asset ID or serial number. On phones, scanning the printed QR opens the asset directly.</p>
        <div className="form-grid">
          <Field label="Scanning at branch"><Select value={branch} onChange={(e) => { setBranch(e.target.value); setLocation(''); }}>{db.branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</Select></Field>
          <Field label="Location" optional><Select value={location} onChange={(e) => setLocation(e.target.value)}><option value="">—</option>{opt.locations(db, branch).map((l) => <option key={l.value} value={l.value}>{l.label}</option>)}</Select></Field>
        </div>
        <div className="scan-box"><Input autoFocus maxLength={200} value={code} placeholder="e.g. IT-0001" onChange={(e) => setCode(e.target.value)} invalid={!!err} aria-label="Asset code" /><button className="btn btn-primary" disabled={!code.trim()}><Search size={15} /> Find</button></div>
        {err && <div className="alert alert-danger small">{err}</div>}
        <p className="xs muted">Try: {db.assets.slice(0, 4).map((a) => <code key={a.id} style={{ marginRight: 6, cursor: 'pointer' }} onClick={() => setCode(a.code)}>{a.code}</code>)}</p>
      </form>
      {found ? (
        <div className="card card-pad stack">
          <AssetCell a={found} />
          <dl className="kv">
            <dt>Status</dt><dd><AssetStatus statusId={found.statusId} /></dd>
            <dt>Recorded location</dt><dd>{nameOf.branch(db, found.branchId)} · {nameOf.location(db, found.locationId)}</dd>
            <dt>Custodian</dt><dd>{nameOf.user(db, found.custodianId)}</dd>
          </dl>
          {(found.branchId !== branch || (location && found.locationId !== location)) && <div className="alert alert-warning small"><MapPin size={15} /> Scanned somewhere other than its recorded location. Use Transfer on the asset page if it has moved.</div>}
          <button className="btn btn-primary" onClick={() => navigate(`/assets/${found.id}`)}><ExternalLink size={15} /> Open 360° view</button>
        </div>
      ) : <div className="card"><Empty icon={<ScanLine size={20} />} title="Nothing scanned yet" /></div>}
    </div>
  );
}

function ScanLog() {
  const db = useDb();
  const user = useCurrentUser();
  const ids = scopedAssetIds(db, user);
  return (
    <DataTable rows={db.scans.filter((s) => ids.has(s.assetId))} rowKey={(s) => s.id} exportName="scan-log" initialSort={{ key: 'at', dir: 'desc' }} search={(s) => `${nameOf.asset(db, s.assetId)} ${nameOf.user(db, s.by)}`}
      filters={[{ key: 'b', label: 'Branch', options: opt.branches(db), test: (s, v) => s.branchId === v }]}
      columns={[
        { key: 'at', header: 'When', render: (s) => fmtDateTime(s.at), sort: (s) => s.at, exportValue: (s) => s.at },
        { key: 'a', header: 'Asset', render: (s) => <AssetLink id={s.assetId} />, exportValue: (s) => nameOf.asset(db, s.assetId) },
        { key: 'w', header: 'Where', render: (s) => <span className="small">{nameOf.branch(db, s.branchId)} · {nameOf.location(db, s.locationId)}</span>, exportValue: (s) => nameOf.branch(db, s.branchId) },
        { key: 'by', header: 'By', render: (s) => nameOf.user(db, s.by), exportValue: (s) => nameOf.user(db, s.by) },
        { key: 'src', header: 'Context', render: (s) => (s.sessionId ? <Badge tone="info">{db.auditSessions.find((x) => x.id === s.sessionId)?.name ?? 'Audit'}</Badge> : <Badge>{s.source}</Badge>) },
      ]} />
  );
}

function Audits() {
  const db = useDb();
  const can = useCan();
  const toast = useToast();
  const navigate = useNavigate();
  const [add, setAdd] = useState(false);
  const [del, setDel] = useState<AuditSession | null>(null);
  return (
    <>
      <DataTable rows={db.auditSessions} rowKey={(s) => s.id} onRowClick={(s) => navigate(`/labels/audits/${s.id}`)} search={(s) => s.name}
        toolbar={can('labels', 'create') && <button className="btn btn-primary btn-sm" onClick={() => setAdd(true)}><Plus size={14} /> New audit session</button>}
        empty={<Empty icon={<ClipboardCheck size={20} />} title="No audit sessions" />}
        columns={[
          { key: 'n', header: 'Session', render: (s) => <span><b className="small">{s.name}</b><span className="cell-sub" style={{ display: 'block' }}>{nameOf.branch(db, s.branchId)} · {s.auditorIds.map((id) => nameOf.user(db, id)).join(', ')}</span></span>, sort: (s) => s.name },
          { key: 'd', header: 'Dates', render: (s) => `${fmtDate(s.startDate)} – ${fmtDate(s.endDate)}`, sort: (s) => s.startDate },
          { key: 'p', header: 'Progress', render: (s) => { const done = s.items.filter((i) => i.scannedAt || i.result === 'missing').length; return <span className="row" style={{ minWidth: 160 }}><span className="progress grow"><span style={{ width: `${(done / Math.max(1, s.items.length)) * 100}%` }} /></span><span className="xs">{done}/{s.items.length}</span></span>; } },
          { key: 'r', header: 'Findings', render: (s) => <span className="row-wrap" style={{ gap: 4 }}>{(['found', 'moved', 'missing', 'unexpected'] as const).map((r) => { const n = s.items.filter((i) => i.result === r).length; return n ? <Badge key={r} tone={r === 'found' ? 'success' : r === 'missing' ? 'danger' : r === 'moved' ? 'warning' : 'info'}>{n} {r}</Badge> : null; })}</span> },
          { key: 's', header: 'Status', render: (s) => <Badge tone={s.status === 'completed' ? 'success' : s.status === 'in_progress' ? 'warning' : 'info'}>{s.status.replace('_', ' ')}</Badge> },
          { key: 'x', header: '', className: 'actions', render: (s) => (
            <div className="row" style={{ justifyContent: 'flex-end' }} onClick={(e) => e.stopPropagation()}>
              <button className="btn btn-sm" onClick={() => navigate(`/labels/audits/${s.id}`)}>{s.status === 'completed' ? 'View' : <><Play size={13} /> {s.status === 'planned' ? 'Start' : 'Continue'}</>}</button>
              {can('labels', 'edit') && s.status === 'planned' && <button className="btn btn-sm btn-ghost btn-icon" aria-label="Delete session" onClick={() => setDel(s)}><Trash2 size={14} /></button>}
            </div>
          ) },
        ]} />
      <FormDrawer<Record<string, unknown>> open={add} onClose={() => setAdd(false)} title="New audit session"
        fields={[
          { key: 'name', label: 'Name', type: 'text', required: true, full: true, placeholder: 'e.g. Q3 verification — Mumbai' },
          { key: 'branchId', label: 'Branch', type: 'select', required: true, options: opt.branches(db), effect: () => ({ locationIds: [] }) },
          { key: 'auditorIds', label: 'Auditors', type: 'multiselect', required: true, options: db.users.filter((u) => u.status === 'active' && ['owner', 'admin', 'auditor', 'editor'].includes(u.role)).map((u) => ({ value: u.id, label: u.name })) },
          { key: 'locationIds', label: 'Locations (none = all)', type: 'multiselect', options: (v) => opt.locations(db, v.branchId as string) },
          { key: 'categoryIds', label: 'Categories (none = all)', type: 'multiselect', options: opt.categories(db) },
          { key: 'startDate', label: 'Start', type: 'date', required: true },
          { key: 'endDate', label: 'End', type: 'date', required: true, validate: (v, f) => (String(v) < String(f.startDate) ? 'End is before start' : undefined) },
        ]}
        initial={{ startDate: today(), endDate: addDays(today(), 3), locationIds: [], categoryIds: [], auditorIds: [], branchId: db.branches[0]?.id }}
        submitLabel="Create session"
        onSubmit={(v) => {
          const s = createAuditSession({ name: String(v.name), branchId: String(v.branchId), locationIds: v.locationIds as string[], categoryIds: v.categoryIds as string[], auditorIds: v.auditorIds as string[], startDate: String(v.startDate), endDate: String(v.endDate) });
          toast({ type: 'success', title: 'Audit session created', message: `${s.items.length} assets expected` });
          setAdd(false);
          navigate(`/labels/audits/${s.id}`);
        }} />
      <ConfirmDialog open={!!del} title="Delete audit session?" message={del?.name ?? ''} onConfirm={() => { if (del) removeRow('auditSessions', del.id, 'Audit session', del.name); }} onClose={() => setDel(null)} />
    </>
  );
}

function AuditRun({ id }: { id: string }) {
  const db = useDb();
  const can = useCan();
  const toast = useToast();
  const s = db.auditSessions.find((x) => x.id === id);
  const [code, setCode] = useState('');
  const [loc, setLoc] = useState('');
  const [last, setLast] = useState<{ result: string; asset?: Asset } | null>(null);
  const [err, setErr] = useState<string>();
  const [confirm, setConfirm] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const counts = useMemo(() => {
    const c = { expected: 0, found: 0, moved: 0, missing: 0, unexpected: 0, pending: 0 };
    s?.items.forEach((i) => { if (i.result !== 'unexpected') c.expected++; if (i.result) c[i.result]++; else c.pending++; });
    return c;
  }, [s]);
  if (!s) return <div className="card"><Empty icon={<ClipboardCheck size={20} />} title="Audit session not found"><Link className="btn btn-sm" to="/labels/audits">Back</Link></Empty></div>;
  const editable = s.status !== 'completed' && can('labels', 'edit');
  const doScan = (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const r = scanInSession(s.id, code, loc || undefined);
      setLast({ result: r.result ?? '', asset: r.asset });
      setErr(undefined);
      setCode('');
      input.current?.focus();
    } catch (x) { setErr(x instanceof ActionError || x instanceof Error ? x.message : 'Scan failed'); }
  };
  const pending = s.items.filter((i) => !i.result);
  return (
    <div className="stack">
      <div className="row xs"><Link to="/labels/audits">← Audit sessions</Link></div>
      <PageHeader title={s.name} subtitle={`${nameOf.branch(db, s.branchId)} · ${fmtDate(s.startDate)} – ${fmtDate(s.endDate)} · auditors ${s.auditorIds.map((x) => nameOf.user(db, x)).join(', ')}`}
        actions={<Badge tone={s.status === 'completed' ? 'success' : s.status === 'in_progress' ? 'warning' : 'info'}>{s.status.replace('_', ' ')}</Badge>} />
      <div className="stats">
        <Stat label="Expected" value={counts.expected} icon={<ClipboardCheck size={19} />} />
        <Stat label="Found" value={counts.found} icon={<CheckCircle2 size={19} />} />
        <Stat label="Moved" value={counts.moved} icon={<MapPin size={19} />} tone="warn" />
        <Stat label={s.status === 'completed' ? 'Missing' : 'Not yet scanned'} value={s.status === 'completed' ? counts.missing : counts.pending} icon={<Search size={19} />} tone="danger" />
        <Stat label="Unexpected" value={counts.unexpected} icon={<ScanLine size={19} />} tone="info" />
      </div>
      {editable && (
        <form className="card card-pad stack" onSubmit={doScan}>
          <div className="form-grid">
            <Field label="Scanning at location"><Select value={loc} onChange={(e) => setLoc(e.target.value)}><option value="">(location not recorded)</option>{opt.locations(db, s.branchId).map((l) => <option key={l.value} value={l.value}>{l.label}</option>)}</Select></Field>
            <Field label="Scan / type asset ID or serial" error={err}><div className="scan-box"><input ref={input} className="input" autoFocus maxLength={200} value={code} onChange={(e) => { setCode(e.target.value); setErr(undefined); }} placeholder="e.g. IT-0001" aria-label="Asset code" /><button className="btn btn-primary" disabled={!code.trim()}><ScanLine size={15} /> Record</button></div></Field>
          </div>
          {last?.asset && (
            <div className={cx('scan-result', last.result)}>
              <CheckCircle2 size={20} />
              <span className="grow"><b>{last.asset.code} · {last.asset.name}</b><span className="xs" style={{ display: 'block' }}>{last.result === 'found' ? 'Found at expected location' : last.result === 'moved' ? `Found, but recorded at ${nameOf.location(db, last.asset.locationId)}` : 'Not expected in this session (added as unexpected)'}</span></span>
              <Badge tone={last.result === 'found' ? 'success' : last.result === 'moved' ? 'warning' : 'info'}>{last.result}</Badge>
            </div>
          )}
          <div className="row between"><span className="xs muted">Pending: {pending.slice(0, 6).map((i) => <code key={i.assetId} style={{ marginRight: 4, cursor: 'pointer' }} onClick={() => setCode(db.assets.find((a) => a.id === i.assetId)?.code ?? '')}>{db.assets.find((a) => a.id === i.assetId)?.code}</code>)}{pending.length > 6 ? `+${pending.length - 6}` : ''}</span>
            <button type="button" className="btn" onClick={() => setConfirm(true)}><CheckCircle2 size={15} /> Complete session</button></div>
        </form>
      )}
      <AuditItems s={s} />
      <ConfirmDialog open={confirm} title="Complete this audit session?" message={`${pending.length} assets not scanned will be marked missing. You can resolve them in Reconciliation.`} confirmLabel="Complete" danger={false}
        onConfirm={() => { completeAuditSession(s.id); toast({ type: 'success', title: 'Session completed', message: `${pending.length} missing` }); }} onClose={() => setConfirm(false)} />
    </div>
  );
}

function AuditItems({ s }: { s: AuditSession }) {
  const db = useDb();
  const can = useCan();
  const toast = useToast();
  const resolve = (assetId: string, r: Parameters<typeof resolveAuditItem>[2]) => { resolveAuditItem(s.id, assetId, r); toast({ type: 'success', title: 'Resolved' }); };
  return (
    <DataTable rows={s.items} rowKey={(i) => i.assetId} exportName={`audit-${s.name}`} search={(i) => nameOf.asset(db, i.assetId)}
      filters={[{ key: 'r', label: 'Result', options: [{ value: 'pending', label: 'Not scanned' }, { value: 'found', label: 'Found' }, { value: 'moved', label: 'Moved' }, { value: 'missing', label: 'Missing' }, { value: 'unexpected', label: 'Unexpected' }], test: (i, v) => (v === 'pending' ? !i.result : i.result === v) }]}
      columns={[
        { key: 'a', header: 'Asset', render: (i) => <AssetLink id={i.assetId} />, exportValue: (i) => nameOf.asset(db, i.assetId) },
        { key: 'e', header: 'Expected at', render: (i) => <span className="small">{nameOf.location(db, i.expectedLocationId)}</span>, exportValue: (i) => nameOf.location(db, i.expectedLocationId) },
        { key: 'f', header: 'Found at', render: (i) => <span className="small">{i.scannedAt ? nameOf.location(db, i.foundLocationId) : '—'}</span>, exportValue: (i) => nameOf.location(db, i.foundLocationId) },
        { key: 'r', header: 'Result', render: (i) => (i.result ? <Badge tone={i.result === 'found' ? 'success' : i.result === 'missing' ? 'danger' : i.result === 'moved' ? 'warning' : 'info'}>{i.result}</Badge> : <Badge>pending</Badge>), exportValue: (i) => i.result ?? 'pending' },
        { key: 't', header: 'Scanned', render: (i) => <span className="small">{i.scannedAt ? `${fmtDateTime(i.scannedAt)} · ${nameOf.user(db, i.scannedBy)}` : '—'}</span> },
        { key: 'x', header: 'Resolution', render: (i) => i.resolution ? <Badge tone="success">{i.resolution}</Badge> : (i.result === 'moved' || i.result === 'missing') && can('labels', 'edit') && s.status === 'completed' ? (
          <div className="row" style={{ gap: 4 }}>
            {i.result === 'moved' && <button className="btn btn-xs" onClick={() => resolve(i.assetId, 'update_location')}>Update location</button>}
            {i.result === 'missing' && <><button className="btn btn-xs" onClick={() => resolve(i.assetId, 'found_later')}>Found later</button><button className="btn btn-xs btn-danger-outline" onClick={() => resolve(i.assetId, 'mark_lost')}>Mark lost</button></>}
            <button className="btn btn-xs btn-ghost" onClick={() => resolve(i.assetId, 'accept')}>Accept</button>
          </div>
        ) : <span className="muted">—</span> },
      ]} />
  );
}

function Reconciliation() {
  const db = useDb();
  const can = useCan();
  const toast = useToast();
  const rows = db.auditSessions.filter((s) => s.status === 'completed').flatMap((s) => s.items.filter((i) => (i.result === 'missing' || i.result === 'moved' || i.result === 'unexpected')).map((i) => ({ s, i })));
  return (
    <DataTable rows={rows} rowKey={(r) => r.s.id + r.i.assetId} exportName="reconciliation" search={(r) => `${nameOf.asset(db, r.i.assetId)} ${r.s.name}`}
      initialFilters={{ st: 'open' }}
      filters={[{ key: 'st', label: 'State', options: [{ value: 'open', label: 'Unresolved' }, { value: 'done', label: 'Resolved' }], test: (r, v) => (v === 'open' ? !r.i.resolution : !!r.i.resolution) }]}
      empty={<Empty icon={<CheckCircle2 size={20} />} title="No discrepancies to reconcile" />}
      columns={[
        { key: 's', header: 'Session', render: (r) => <Link to={`/labels/audits/${r.s.id}`} className="small">{r.s.name}</Link>, exportValue: (r) => r.s.name },
        { key: 'a', header: 'Asset', render: (r) => <AssetLink id={r.i.assetId} />, exportValue: (r) => nameOf.asset(db, r.i.assetId) },
        { key: 'r', header: 'Finding', render: (r) => <Badge tone={r.i.result === 'missing' ? 'danger' : r.i.result === 'moved' ? 'warning' : 'info'}>{r.i.result}</Badge>, exportValue: (r) => r.i.result },
        { key: 'l', header: 'Expected → found', render: (r) => <span className="small">{nameOf.location(db, r.i.expectedLocationId)} → {r.i.foundLocationId ? nameOf.location(db, r.i.foundLocationId) : '—'}</span> },
        { key: 'x', header: 'Resolution', render: (r) => r.i.resolution ? <Badge tone="success">{r.i.resolution} · {fmtDate(r.i.resolvedAt)}</Badge> : can('labels', 'edit') && (
          <div className="row" style={{ gap: 4 }}>
            {r.i.result === 'moved' && <button className="btn btn-xs" onClick={() => { resolveAuditItem(r.s.id, r.i.assetId, 'update_location'); toast({ type: 'success', title: 'Location updated' }); }}>Update location</button>}
            {r.i.result === 'missing' && <><button className="btn btn-xs" onClick={() => { resolveAuditItem(r.s.id, r.i.assetId, 'found_later'); toast({ type: 'success', title: 'Resolved' }); }}>Found later</button><button className="btn btn-xs btn-danger-outline" onClick={() => { resolveAuditItem(r.s.id, r.i.assetId, 'mark_lost'); toast({ type: 'info', title: 'Status change to Lost recorded' }); }}>Mark lost</button></>}
            <button className="btn btn-xs btn-ghost" onClick={() => { resolveAuditItem(r.s.id, r.i.assetId, 'accept'); toast({ type: 'success', title: 'Accepted' }); }}>Accept</button>
          </div>
        ), exportValue: (r) => r.i.resolution },
      ]} />
  );
}

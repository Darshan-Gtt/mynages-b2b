import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, BarChart3, Database, Download, FileSpreadsheet, FileUp, Printer, Upload } from 'lucide-react';
import { getDb, useDb } from '../lib/store';
import { scopedAssets, useCan, useCurrentUser } from '../lib/session';
import { saveAsset } from '../lib/actions';
import { obligationState } from '../lib/compute';
import { download, fmtDate, groupBy, inr, parseCsv, sum, toCsv, today } from '../lib/utils';
import { DataTable } from '../components/ui/DataTable';
import { Badge, Empty, PageHeader, RouteTabs } from '../components/ui/Misc';
import { Field, FileDrop, Input, Select, type PickedFile } from '../components/ui/Form';
import { useToast } from '../components/ui/Toast';
import { Guard } from '../components/common';
import { opt } from '../components/editors/options';
import { REPORTS, defaultRange } from '../data/reports';
import type { Asset, Db } from '../lib/types';

export function ReportsPage() {
  const { tab = 'audit', sub } = useParams();
  return (
    <Guard module="reports">
      {!(tab === 'view' && sub) && (
        <>
          <PageHeader title="Reports" subtitle={`${REPORTS.length} audit-ready reports, pre-built summaries, full exports and CSV import.`} />
          <RouteTabs tabs={[{ to: '/reports/audit', label: `Audit reports (${REPORTS.length})` }, { to: '/reports/prebuilt', label: 'Pre-built reports' }, { to: '/reports/exports', label: 'Audit-ready exports' }, { to: '/reports/import', label: 'Import' }]} />
        </>
      )}
      {tab === 'audit' && <AuditList />}
      {tab === 'view' && sub && <ReportView id={sub} />}
      {tab === 'prebuilt' && <Prebuilt />}
      {tab === 'exports' && <Exports />}
      {tab === 'import' && <ImportTab />}
    </Guard>
  );
}

function AuditList() {
  const groups = groupBy(REPORTS, (r) => r.group);
  return (
    <div className="stack">
      {Object.entries(groups).map(([g, rs]) => (
        <section key={g} className="card">
          <div className="card-head"><h3>{g}</h3></div>
          <div className="card-body report-grid">
            {rs.map((r) => (
              <Link key={r.id} to={`/reports/view/${r.id}`} className="report-card">
                <span className="icon-tile sm"><BarChart3 size={15} /></span>
                <span><b className="small">{r.title}</b><span className="xs muted" style={{ display: 'block' }}>{r.code} · {r.description}</span></span>
              </Link>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}

function ReportView({ id }: { id: string }) {
  const db = useDb();
  const user = useCurrentUser();
  const def = REPORTS.find((r) => r.id === id);
  const [range, setRange] = useState(defaultRange());
  const [branch, setBranch] = useState('');
  const [category, setCategory] = useState('');
  const assets = scopedAssets(db, user, true).filter((a) => (!branch || a.branchId === branch) && (!category || a.categoryId === category));
  const [summary, setSummary] = useState(false);
  const full = useMemo(() => (def ? def.build(db, { assets, from: range.from, to: range.to, branchId: branch, categoryId: category }) : null), [def, db, assets, range, branch, category]);
  // FAR Summary: one line per group (no asset rows) with count and totals
  const res = useMemo(() => {
    if (!full || !summary || !def?.summaryBy) return full;
    const key = def.summaryBy;
    const groups = groupBy(full.rows, (r) => String(r[key]));
    const sums = full.totals ?? [];
    return {
      columns: [full.columns.find((c) => c.key === key)!, { key: '__n', header: 'Assets', num: true }, ...full.columns.filter((c) => sums.includes(c.key))],
      rows: Object.entries(groups).map(([g, rs]) => ({ [key]: g, __n: rs.length, ...Object.fromEntries(sums.map((k) => [k, sum(rs, (r) => Number(r[k]) || 0)])) })),
      totals: ['__n', ...sums],
    };
  }, [full, summary, def]);
  if (!def || !res) return <div className="card"><Empty icon={<BarChart3 size={20} />} title="Report not found"><Link className="btn btn-sm" to="/reports">All reports</Link></Empty></div>;
  const fmt = (c: { money?: boolean; num?: boolean }, v: string | number) => (c.money ? inr(Number(v)) : c.num ? Number(v).toLocaleString('en-IN') : /^\d{4}-\d{2}-\d{2}$/.test(String(v)) ? fmtDate(String(v)) : v);
  const brand = db.settings.brandingPublished.tokens;
  return (
    <div className="stack">
      <div className="row xs no-print"><Link to="/reports/audit"><ArrowLeft size={12} style={{ display: 'inline' }} /> All reports</Link></div>
      <PageHeader title={def.title} subtitle={`${def.code} · ${def.description}`}
        actions={<div className="row no-print"><button className="btn" onClick={() => download(`${def.code}-${def.id}-${today()}.csv`, toCsv(res.rows.map((r) => Object.fromEntries(res.columns.map((c) => [c.header, r[c.key]])))))} disabled={!res.rows.length}><Download size={15} /> CSV</button><button className="btn" onClick={() => window.print()}><Printer size={15} /> Print / PDF</button></div>} />
      <div className="card card-pad row-wrap no-print" style={{ alignItems: 'flex-end' }}>
        {def.usesDates && <Field label="From"><Input type="date" value={range.from} onChange={(e) => setRange({ ...range, from: e.target.value })} /></Field>}
        <Field label={def.usesDates ? 'To' : 'As at'}><Input type="date" value={range.to} max={today()} onChange={(e) => setRange({ ...range, to: e.target.value || today() })} /></Field>
        <Field label="Branch"><Select value={branch} onChange={(e) => setBranch(e.target.value)}><option value="">All in scope</option>{opt.branches(db).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</Select></Field>
        <Field label="Category"><Select value={category} onChange={(e) => setCategory(e.target.value)}><option value="">All</option>{opt.categories(db).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</Select></Field>
        {def.summaryBy && <Field label="View"><Select value={summary ? 'summary' : 'detail'} onChange={(e) => setSummary(e.target.value === 'summary')}><option value="detail">Detail (every asset)</option><option value="summary">Summary (one line per group)</option></Select></Field>}
        <span className="grow" />
        <Badge tone="brand">{res.rows.length} rows</Badge>
      </div>
      <div className="print-only report-print-head"><b>{brand.displayName}</b> · {def.code} {def.title} · {def.usesDates ? `${fmtDate(range.from)} – ` : 'as at '}{fmtDate(range.to)}</div>
      <DataTable rows={res.rows.map((r, i) => ({ ...r, __i: i }))} rowKey={(r) => String(r.__i)} pageSize={25}
        empty={<Empty icon={<BarChart3 size={20} />} title="No data for these filters" />}
        columns={res.columns.map((c) => ({ key: c.key, header: c.header, className: c.money || c.num ? 'num' : undefined, render: (r: Record<string, string | number>) => fmt(c, r[c.key]), sort: (r: Record<string, string | number>) => r[c.key] }))}
        footer={res.totals && res.rows.length ? <tfoot><tr>{res.columns.map((c, i) => <td key={c.key} className={c.money || c.num ? 'num' : ''}>{i === 0 ? 'Total' : res.totals!.includes(c.key) ? fmt(c, sum(res.rows, (r) => Number(r[c.key]) || 0)) : ''}</td>)}</tr></tfoot> : undefined} />
      <p className="xs muted print-only">Generated {new Date().toLocaleString('en-IN')} by {user?.name} · {brand.pdfFooter}</p>
    </div>
  );
}

function Prebuilt() {
  const db = useDb();
  const user = useCurrentUser();
  const navigate = useNavigate();
  const assets = scopedAssets(db, user);
  const ids = new Set(assets.map((a) => a.id));
  const cards = [
    { t: 'Assets by category', rows: db.categories.map((c) => [c.name, assets.filter((a) => a.categoryId === c.id).length, inr(sum(assets.filter((a) => a.categoryId === c.id), (a) => a.purchaseCost), { compact: true })]) },
    { t: 'Assets by branch', rows: db.branches.map((b) => [b.name, assets.filter((a) => a.branchId === b.id).length, inr(sum(assets.filter((a) => a.branchId === b.id), (a) => a.purchaseCost), { compact: true })]) },
    { t: 'Renewals in next 90 days by type', rows: Object.entries(groupBy(db.obligations.filter((o) => o.status === 'open' && (!o.assetId || ids.has(o.assetId)) && (new Date(o.dueDate).getTime() - Date.now()) / 86_400_000 <= 90), (o) => o.type)).map(([k, xs]) => [k.replace(/_/g, ' '), xs.length, inr(sum(xs, (o) => o.amount ?? 0), { compact: true })]) },
    { t: 'Maintenance spend by branch (all time)', rows: db.branches.map((b) => { const xs = db.expenses.filter((e) => assets.find((a) => a.id === e.assetId)?.branchId === b.id && ['repair', 'service', 'spares', 'amc'].includes(e.type)); return [b.name, xs.length, inr(sum(xs, (e) => e.amount), { compact: true })]; }) },
    { t: 'Overdue items', rows: [['Renewals', db.obligations.filter((o) => (!o.assetId || ids.has(o.assetId)) && obligationState(o) === 'overdue').length, ''], ['Maintenance schedules', db.schedules.filter((s) => ids.has(s.assetId) && s.isActive && s.nextDue < today()).length, ''], ['Check-outs not returned', db.checkouts.filter((c) => ids.has(c.assetId) && c.status === 'out' && c.expectedReturn < today()).length, '']] },
    { t: 'Assets by status', rows: db.statuses.map((s) => [s.name, assets.filter((a) => a.statusId === s.id).length, inr(sum(assets.filter((a) => a.statusId === s.id), (a) => a.purchaseCost), { compact: true })]) },
  ];
  return (
    <div className="grid-3">
      {cards.map((c) => (
        <section key={c.t} className="card">
          <div className="card-head"><h3>{c.t}</h3><button className="btn btn-ghost btn-sm btn-icon" aria-label={`Download ${c.t}`} onClick={() => download(`${c.t.toLowerCase().replace(/\W+/g, '-')}.csv`, toCsv(c.rows.map((r) => ({ Item: r[0], Count: r[1], Value: r[2] }))))}><Download size={14} /></button></div>
          <div className="card-body" style={{ paddingTop: 6 }}>
            <table className="table compact"><tbody>{c.rows.filter((r) => Number(r[1]) > 0 || c.t === 'Overdue items').map((r) => <tr key={String(r[0])}><td className="small" style={{ textTransform: 'capitalize' }}>{r[0]}</td><td className="num">{r[1]}</td><td className="num">{r[2]}</td></tr>)}</tbody></table>
          </div>
        </section>
      ))}
      <section className="card card-pad stack-sm"><b>Need a full audit report?</b><p className="small muted">The audit reports cover the fixed assets register, ledger, depreciation, custody and more.</p><button className="btn btn-sm" onClick={() => navigate('/reports/audit')}>Open audit reports</button></section>
    </div>
  );
}

function Exports() {
  const db = useDb();
  const can = useCan();
  const user = useCurrentUser();
  const toast = useToast();
  const assets = scopedAssets(db, user, true);
  const ids = new Set(assets.map((a) => a.id));
  const sets: { t: string; n: number; rows: () => Record<string, unknown>[] }[] = [
    { t: 'Asset register', n: assets.length, rows: () => assets.map((a) => ({ asset_id: a.code, name: a.name, category: db.categories.find((c) => c.id === a.categoryId)?.name, subcategory: db.subcategories.find((s) => s.id === a.subcategoryId)?.name, serial_no: a.serialNo, status: db.statuses.find((s) => s.id === a.statusId)?.name, branch: db.branches.find((b) => b.id === a.branchId)?.name, location: db.locations.find((l) => l.id === a.locationId)?.name, custodian: db.users.find((u) => u.id === a.custodianId)?.name, purchase_date: a.purchaseDate, cost: a.purchaseCost, vendor: db.vendors.find((v) => v.id === a.vendorId)?.name, invoice_no: a.invoiceNo, po_no: a.poNo, archived: a.archived, ...a.fields })) },
    { t: 'Coverage (insurance, warranty, AMC)', n: db.coverages.filter((c) => ids.has(c.assetId)).length, rows: () => db.coverages.filter((c) => ids.has(c.assetId)).map((c) => ({ asset: db.assets.find((a) => a.id === c.assetId)?.code, type: c.type, policy_type: c.policyType, number: c.number, provider: db.vendors.find((v) => v.id === c.vendorId)?.name, start: c.startDate, end: c.endDate, cost: c.cost, sum_insured: c.sumInsured, history: !!c.supersededById })) },
    { t: 'Renewals & reminders', n: db.obligations.length, rows: () => db.obligations.filter((o) => !o.assetId || ids.has(o.assetId)).map((o) => ({ title: o.title, type: o.type, asset: db.assets.find((a) => a.id === o.assetId)?.code, due: o.dueDate, amount: o.amount, recurrence: o.recurrence, status: obligationState(o) })) },
    { t: 'Service log', n: db.serviceLogs.filter((s) => ids.has(s.assetId)).length, rows: () => db.serviceLogs.filter((s) => ids.has(s.assetId)).map((s) => ({ asset: db.assets.find((a) => a.id === s.assetId)?.code, date: s.date, type: s.type, work: s.workDone, vendor: db.vendors.find((v) => v.id === s.vendorId)?.name, cost: s.cost, downtime_h: s.downtimeHours })) },
    { t: 'Fixed assets ledger', n: db.ledger.filter((e) => ids.has(e.assetId)).length, rows: () => db.ledger.filter((e) => ids.has(e.assetId)).map((e) => ({ entry: e.no, asset: db.assets.find((a) => a.id === e.assetId)?.code, book: e.book, type: e.type, date: e.date, gross: e.gross, depreciation: e.depreciation, backdated: e.isBackdated })) },
    { t: 'Documents index', n: db.docs.length, rows: () => db.docs.map((d) => ({ title: d.title, category: d.category, owner_type: d.ownerType, number: d.number, issue: d.issueDate, expiry: d.expiryDate, versions: d.versions.length })) },
  ];
  return (
    <div className="stack">
      <div className="grid-3">
        {sets.map((s) => (
          <div key={s.t} className="card card-pad row">
            <span className="icon-tile"><FileSpreadsheet size={18} /></span>
            <span className="grow"><b className="small">{s.t}</b><span className="xs muted" style={{ display: 'block' }}>{s.n} rows · CSV</span></span>
            <button className="btn btn-sm" disabled={!s.n} onClick={() => { download(`${s.t.toLowerCase().replace(/\W+/g, '-')}-${today()}.csv`, toCsv(s.rows())); toast({ type: 'success', title: `${s.t} exported` }); }}><Download size={14} /> Export</button>
          </div>
        ))}
      </div>
      {can('settings', 'edit') && (
        <div className="card card-pad row">
          <span className="icon-tile"><Database size={18} /></span>
          <span className="grow"><b className="small">Full workspace export (JSON)</b><span className="xs muted" style={{ display: 'block' }}>Everything in this company workspace, including opening balances and history — for audit or migration.</span></span>
          <button className="btn btn-primary btn-sm" onClick={() => { download(`${db.settings.company.slug}-full-export-${today()}.json`, JSON.stringify(getDb(), null, 2), 'application/json'); toast({ type: 'success', title: 'Full export downloaded' }); }}><Download size={14} /> Export all</button>
        </div>
      )}
      <p className="xs muted">Exports include only the records and fields you are allowed to see. <Badge>Scheduled reports, calendar sync and API & webhooks — planned (P1/P2)</Badge></p>
    </div>
  );
}

const TEMPLATE_COLS = ['asset_id', 'name', 'subcategory', 'branch_code', 'department', 'location', 'serial_no', 'make', 'model', 'purchase_date', 'put_to_use_date', 'purchase_cost', 'vendor', 'invoice_no', 'po_no', 'grn_no', 'asset_class', 'criticality', 'manufacture_date', 'status'];
const norm = (x?: string) => (x ?? '').trim().toLowerCase().replace(/[\s_-]+/g, '');
/** Client spellings → our values (e.g. MYS sheet: "NON LIFESUPPORT", "CRITICAL EQUIPMENT", "WORKING", "Scrap"). */
const CLASS_MAP: Record<string, Asset['assetClass']> = { lifesupport: 'life_support', nonlifesupport: 'non_life_support' };
const CRIT_MAP: Record<string, Asset['criticality']> = { missioncritical: 'mission_critical', critical: 'critical', criticalequipment: 'critical', noncritical: 'non_critical' };
const STATUS_ALIAS: Record<string, RegExp> = { active: /in use/i, working: /in use/i, inuse: /in use/i, inactive: /storage/i, instorage: /storage/i, scrap: /dispos|scrap/i, disposed: /dispos|scrap/i, inrepair: /repair/i, undercalibration: /calibration/i };
const isDate = (x?: string) => !x || /^\d{4}-\d{2}-\d{2}$/.test(x);

/** Template with two example rows built from this workspace's own branches, departments and types. */
function templateCsv(db: Db): string {
  const br = db.branches[0];
  const dp = db.departments.find((x) => x.branchId === br?.id);
  const subs = db.subcategories.slice(0, 2);
  const hc = db.settings.company.industry === 'Healthcare';
  const ex = subs.map((sb, i) => ({
    asset_id: '', name: hc ? (i ? 'Syringe pump' : 'Multipara monitor') : sb.name, subcategory: sb.name, branch_code: br?.code ?? '', department: dp?.name ?? '', location: '',
    serial_no: `SN-NEW-${i + 1}`, make: hc ? 'BPL' : 'Dell', model: hc ? (i ? 'Acura S1' : 'Clarity 8') : 'Latitude 5440', purchase_date: today(), put_to_use_date: today(),
    purchase_cost: hc ? (i ? '48000' : '185000') : '92500', vendor: db.vendors[0]?.name ?? '', invoice_no: `INV/NEW/${i + 1}`, po_no: `PO/NEW/${i + 1}`, grn_no: hc ? `GRN/NEW/${i + 1}` : '',
    asset_class: hc ? (i ? 'Non life support' : 'Life support') : '', criticality: hc ? (i ? 'Non critical' : 'Critical') : '', manufacture_date: '', status: 'In use',
  }));
  return toCsv(ex.map((r) => Object.fromEntries(TEMPLATE_COLS.map((c) => [c, (r as Record<string, string>)[c] ?? '']))));
}

function ImportTab() {
  const db = useDb();
  const can = useCan();
  const toast = useToast();
  const [file, setFile] = useState<PickedFile>();
  const [rows, setRows] = useState<{ raw: Record<string, string>; asset?: Asset; errors: string[] }[]>([]);
  const [done, setDone] = useState<number | null>(null);
  if (!can('assets', 'create')) return <div className="card"><Empty icon={<Upload size={20} />} title="You need permission to add assets to import" /></div>;
  const parse = async (f?: PickedFile) => {
    setFile(f); setDone(null);
    if (!f?.file) { setRows([]); return; }
    const text = await f.file.text();
    const data = parseCsv(text);
    setRows(data.map((r) => {
      const errors: string[] = [];
      const sub = db.subcategories.find((s) => s.name.toLowerCase() === (r.subcategory ?? '').toLowerCase());
      const br = db.branches.find((b) => b.code.toLowerCase() === (r.branch_code ?? '').toLowerCase() || b.name.toLowerCase() === (r.branch_code ?? '').toLowerCase());
      if (!r.name) errors.push('name missing');
      if (!sub) errors.push(`unknown subcategory "${r.subcategory ?? ''}"`);
      if (!br) errors.push(`unknown branch "${r.branch_code ?? ''}"`);
      if (r.purchase_cost && Number.isNaN(Number(r.purchase_cost.replace(/,/g, '')))) errors.push('cost is not a number');
      if (![r.purchase_date, r.put_to_use_date, r.manufacture_date].every(isDate)) errors.push('dates must be YYYY-MM-DD');
      if (r.serial_no && db.assets.some((a) => a.serialNo?.toLowerCase() === r.serial_no.toLowerCase())) errors.push('serial already exists');
      if (r.asset_id && (db.assets.some((a) => a.code.toLowerCase() === r.asset_id.trim().toLowerCase()) || data.filter((x) => norm(x.asset_id) === norm(r.asset_id)).length > 1)) errors.push(`asset ID ${r.asset_id} already used`);
      const loc = db.locations.find((l) => l.branchId === br?.id && l.name.toLowerCase() === (r.location ?? '').toLowerCase());
      const dept = db.departments.find((x) => x.branchId === br?.id && (norm(x.name) === norm(r.department) || norm(x.code) === norm(r.department)));
      if (r.department && !dept) errors.push(`unknown department "${r.department}"`);
      const cls = r.asset_class ? CLASS_MAP[norm(r.asset_class)] : undefined;
      if (r.asset_class && !cls) errors.push(`asset class must be Life support / Non life support`);
      const crit = r.criticality ? CRIT_MAP[norm(r.criticality)] : undefined;
      if (r.criticality && !crit) errors.push(`criticality must be Mission critical / Critical / Non critical`);
      const st = r.status ? db.statuses.find((x) => norm(x.name) === norm(r.status) || STATUS_ALIAS[norm(r.status)]?.test(x.name)) : db.statuses.find((x) => x.id === 'st_inuse');
      if (r.status && !st) errors.push(`unknown status "${r.status}"`);
      const asset: Asset | undefined = sub && br ? {
        id: '', code: r.asset_id?.trim() ?? '', name: r.name, categoryId: sub.categoryId, subcategoryId: sub.id, statusId: st?.id ?? 'st_inuse', branchId: br.id, locationId: loc?.id, departmentId: dept?.id, costCentreId: dept?.costCentreId, serialNo: r.serial_no || undefined,
        purchaseDate: r.purchase_date || undefined, putToUseDate: r.put_to_use_date || r.purchase_date || undefined, purchaseCost: Number((r.purchase_cost ?? '0').replace(/,/g, '')) || 0,
        vendorId: r.vendor ? db.vendors.find((v) => v.name.toLowerCase().includes(r.vendor.toLowerCase()))?.id : undefined, invoiceNo: r.invoice_no || undefined, poNo: r.po_no || undefined, grnNo: r.grn_no || undefined,
        assetClass: cls, criticality: crit, manufactureDate: r.manufacture_date || undefined,
        salvagePercent: 5, fields: Object.fromEntries([['make', r.make], ['model', r.model]].filter(([, x]) => x)) as Asset['fields'], tags: ['imported'], archived: false, createdBy: '', createdAt: '',
      } : undefined;
      return { raw: r, asset, errors };
    }));
  };
  const valid = rows.filter((r) => !r.errors.length && r.asset);
  return (
    <div className="stack">
      <div className="grid-2" style={{ alignItems: 'start' }}>
        <div className="card card-pad stack">
          <h3><FileUp size={17} style={{ display: 'inline', verticalAlign: -3 }} /> Bulk add assets from CSV</h3>
          <ol className="small ink2" style={{ margin: 0, paddingLeft: 18 }}>
            <li>Download the template and fill one row per asset.</li>
            <li>Use subcategory names and branch codes exactly as in Mynages.</li>
            <li>Upload — we validate every row before anything is saved.</li>
          </ol>
          <button className="btn" style={{ justifySelf: 'start' }} onClick={() => download('mynages-asset-import-template.csv', templateCsv(db))}><Download size={15} /> Download template</button>
          <FileDrop value={file} onChange={parse} accept=".csv" maxMb={2} hint="CSV · up to 2 MB" />
        </div>
        <div className="card card-pad stack-sm">
          <b className="small">Reference</b>
          <span className="xs muted">Branch codes: {db.branches.map((b) => <code key={b.id} style={{ marginRight: 4 }}>{b.code}</code>)}</span>
          <span className="xs muted">Subcategories: {db.subcategories.map((s) => s.name).join(', ')}</span>
        </div>
      </div>
      {rows.length > 0 && (
        <div className="card">
          <div className="card-head"><h3>Preview</h3><Badge tone="success">{valid.length} ready</Badge>{rows.length - valid.length > 0 && <Badge tone="danger">{rows.length - valid.length} with errors</Badge>}
            <button className="btn btn-primary btn-sm" disabled={!valid.length || done !== null} onClick={() => {
              valid.forEach((r) => saveAsset(r.asset!, true));
              setDone(valid.length);
              toast({ type: 'success', title: `${valid.length} assets imported`, message: 'Tagged “imported”. Rows with errors were skipped.' });
            }}>{done !== null ? `Imported ${done}` : `Import ${valid.length} assets`}</button></div>
          <div className="dt-scroll">
            <table className="table compact">
              <thead><tr><th>#</th>{TEMPLATE_COLS.map((c) => <th key={c}>{c}</th>)}<th>Check</th></tr></thead>
              <tbody>{rows.map((r, i) => <tr key={i} className={r.errors.length ? '' : 'selected'}><td>{i + 1}</td>{TEMPLATE_COLS.map((c) => <td key={c} className="small">{r.raw[c]}</td>)}<td>{r.errors.length ? <span className="xs text-danger">{r.errors.join('; ')}</span> : <Badge tone="success">OK</Badge>}</td></tr>)}</tbody>
            </table>
          </div>
        </div>
      )}
      <p className="xs muted">Opening balances: import with the original purchase date and cost — depreciation is computed from the put-to-use date. Bulk edit: select rows on the Assets list.</p>
    </div>
  );
}

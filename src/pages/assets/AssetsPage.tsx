import { useMemo, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { Archive, ArrowLeftRight, Edit3, Package, Plus, Printer, RotateCcw, Tag, Trash2, Upload, ToggleRight } from 'lucide-react';
import { useDb } from '../../lib/store';
import { scopedAssets, useCan, useCurrentUser } from '../../lib/session';
import { archiveAsset, bulkUpdate, deleteAsset, linkedCounts, removeRow, upsert } from '../../lib/actions';
import { ASSET_CLASS_LABEL, CRITICALITY_LABEL, coverageState, currentCoverages, custodyLabel, nameOf, nextDueFor } from '../../lib/compute';
import { booksNbv, grossCost } from '../../lib/depreciation';
import { fmtDate, inr, today, uid } from '../../lib/utils';
import { DataTable, type Column } from '../../components/ui/DataTable';
import { Badge, Empty, PageHeader, RouteTabs, RowMenu } from '../../components/ui/Misc';
import { AssetCell, AssetStatus, Guard } from '../../components/common';
import { ConfirmDialog, Modal } from '../../components/ui/Modal';
import { FormDrawer } from '../../components/ui/EntityForm';
import { Field, Input, Select } from '../../components/ui/Form';
import { useToast } from '../../components/ui/Toast';
import { useEditors } from '../../components/editors/Editors';
import { CatIcon } from '../../components/Icons';
import { opt } from '../../components/editors/options';
import type { Asset, ItemMaster } from '../../lib/types';

export function AssetsPage() {
  // Routes are fixed paths (/assets/categories …), not a :tab param — read the tab from the URL.
  const tab = useLocation().pathname.split('/')[2] || undefined;
  const db = useDb();
  const user = useCurrentUser();
  const can = useCan();
  const { open } = useEditors();
  const emp = user?.role === 'employee';
  return (
    <Guard module="assets">
      <PageHeader
        title={emp ? 'My assets' : 'Assets'}
        subtitle={emp ? 'Assets in your custody' : 'Every asset across branches — click one for its 360° view'}
        actions={can('assets', 'create') && (
          <>
            <Link className="btn" to="/reports/import"><Upload size={15} /> Bulk add (CSV)</Link>
            <button className="btn btn-primary" onClick={() => open({ kind: 'asset' })}><Plus size={15} /> Add asset</button>
          </>
        )}
      />
      {!emp && (
        <RouteTabs tabs={[
          { to: '/assets', label: 'All assets', count: scopedAssets(db, user).length },
          { to: '/assets/categories', label: 'Category grid' },
          { to: '/assets/items', label: 'Item master (SKU)', count: db.items.length },
          { to: '/assets/archived', label: 'Archived', count: scopedAssets(db, user, true).filter((a) => a.archived).length },
        ]} />
      )}
      {!tab && <AllAssets />}
      {tab === 'categories' && <CategoryGrid />}
      {tab === 'items' && <ItemMasterTab />}
      {tab === 'archived' && <ArchivedTab />}
    </Guard>
  );
}

function AllAssets() {
  const db = useDb();
  const user = useCurrentUser();
  const can = useCan();
  const navigate = useNavigate();
  const toast = useToast();
  const { open } = useEditors();
  const [params] = useSearchParams();
  const [bulk, setBulk] = useState<null | { kind: 'status' | 'tag'; ids: string[] }>(null);
  const [bulkVal, setBulkVal] = useState('');
  const [archiveIds, setArchiveIds] = useState<string[] | null>(null);
  const rows = scopedAssets(db, user);
  const t = today();
  const clinical = rows.some((a) => a.assetClass || a.criticality);
  const initialFilters = useMemo(() => {
    const f: Record<string, string> = {};
    ['category', 'branch', 'department', 'status', 'coverage', 'class', 'criticality'].forEach((k) => { const v = params.get(k); if (v) f[k] = v; });
    return f;
  }, [params]);

  const cols: Column<Asset>[] = [
    { key: 'asset', header: 'Asset', render: (a) => <AssetCell a={a} sub={a.serialNo} />, sort: (a) => a.name, exportValue: (a) => a.name },
    { key: 'code', header: 'Asset ID', render: (a) => <span className="mono">{a.code}</span>, sort: (a) => a.code, exportValue: (a) => a.code, hidden: true },
    { key: 'cat', header: 'Category', render: (a) => <span className="small">{nameOf.subcategory(db, a.subcategoryId)}<span className="cell-sub" style={{ display: 'block' }}>{nameOf.category(db, a.categoryId)}</span></span>, sort: (a) => nameOf.category(db, a.categoryId), exportValue: (a) => `${nameOf.category(db, a.categoryId)} / ${nameOf.subcategory(db, a.subcategoryId)}` },
    { key: 'where', header: 'Branch · location', render: (a) => <span className="small">{nameOf.branch(db, a.branchId)}<span className="cell-sub" style={{ display: 'block' }}>{nameOf.location(db, a.locationId)}</span></span>, sort: (a) => nameOf.branch(db, a.branchId), exportValue: (a) => `${nameOf.branch(db, a.branchId)} / ${nameOf.location(db, a.locationId)}` },
    { key: 'cust', header: 'Custodian', render: (a) => <span className="small">{custodyLabel(db, a)}</span>, sort: (a) => custodyLabel(db, a), exportValue: (a) => custodyLabel(db, a) },
    { key: 'dept', header: 'Department', render: (a) => <span className="small">{nameOf.department(db, a.departmentId)}</span>, sort: (a) => nameOf.department(db, a.departmentId), exportValue: (a) => nameOf.department(db, a.departmentId), hidden: true },
    ...(clinical ? [
      { key: 'class', header: 'Asset class', render: (a: Asset) => a.assetClass ? <Badge tone={a.assetClass === 'life_support' ? 'danger' : 'neutral'}>{ASSET_CLASS_LABEL[a.assetClass]}</Badge> : <span className="muted">—</span>, sort: (a: Asset) => a.assetClass ?? '', exportValue: (a: Asset) => (a.assetClass ? ASSET_CLASS_LABEL[a.assetClass] : '') },
      { key: 'crit', header: 'Criticality', render: (a: Asset) => a.criticality ? <Badge tone={a.criticality === 'non_critical' ? 'neutral' : 'warning'}>{CRITICALITY_LABEL[a.criticality]}</Badge> : <span className="muted">—</span>, sort: (a: Asset) => a.criticality ?? '', exportValue: (a: Asset) => (a.criticality ? CRITICALITY_LABEL[a.criticality] : ''), hidden: true },
    ] as Column<Asset>[] : []),
    { key: 'status', header: 'Status', render: (a) => <AssetStatus statusId={a.statusId} />, sort: (a) => nameOf.status(db, a.statusId), exportValue: (a) => nameOf.status(db, a.statusId) },
    { key: 'cost', header: 'Cost', className: 'num', render: (a) => inr(a.purchaseCost), sort: (a) => a.purchaseCost, exportValue: (a) => a.purchaseCost },
    { key: 'nbv', header: 'Book value', className: 'num', render: (a) => inr(booksNbv(db, a, t)), sort: (a) => booksNbv(db, a, t), exportValue: (a) => booksNbv(db, a, t) },
    { key: 'next', header: 'Next due', render: (a) => { const n = nextDueFor(db, a.id); return n ? <span className="small">{fmtDate(n.date)}<span className="cell-sub ellipsis" style={{ display: 'block', maxWidth: 170 }}>{n.label}</span></span> : <span className="muted">—</span>; }, sort: (a) => nextDueFor(db, a.id)?.date ?? '9999' },
    {
      key: 'act', header: '', className: 'actions', render: (a) => (
        <RowMenu items={[
          { label: 'Open 360° view', icon: <Package size={14} />, onClick: () => navigate(`/assets/${a.id}`) },
          { label: 'Edit', icon: <Edit3 size={14} />, onClick: () => open({ kind: 'asset', asset: a }), hidden: !can('assets', 'edit') },
          { label: 'Transfer', icon: <ArrowLeftRight size={14} />, onClick: () => open({ kind: 'transfer', assetIds: [a.id] }), hidden: !can('custody', 'create') },
          { label: 'Change status', icon: <ToggleRight size={14} />, onClick: () => open({ kind: 'status', assetId: a.id }), hidden: !can('assets', 'edit') },
          { label: 'Print label', icon: <Printer size={14} />, onClick: () => navigate(`/labels/print?ids=${a.id}`), hidden: !can('labels') },
          { label: 'Archive', icon: <Archive size={14} />, onClick: () => setArchiveIds([a.id]), hidden: !can('assets', 'delete'), divider: true, danger: true },
        ]} />
      ),
    },
  ];

  return (
    <>
      <DataTable
        rows={rows} rowKey={(a) => a.id} columns={cols} onRowClick={(a) => navigate(`/assets/${a.id}`)}
        search={(a) => [a.code, a.name, a.serialNo, a.invoiceNo, a.poNo, a.grnNo, ...a.tags, ...Object.values(a.fields).map(String), nameOf.user(db, a.custodianId)].join(' ')}
        searchPlaceholder="Name, asset ID, serial, registration, tag…"
        initialFilters={initialFilters} initialQuery={params.get('q') ?? undefined}
        filters={[
          { key: 'category', label: 'Category', options: opt.categories(db), test: (a, v) => a.categoryId === v },
          { key: 'branch', label: 'Branch', options: opt.branches(db), test: (a, v) => a.branchId === v },
          { key: 'department', label: 'Department', options: [...db.departments].sort((x, y) => x.name.localeCompare(y.name)).map((dp) => ({ value: dp.id, label: db.branches.length > 1 ? `${dp.name} · ${nameOf.branch(db, dp.branchId)}` : dp.name })), test: (a, v) => a.departmentId === v },
          ...(clinical ? [
            { key: 'class', label: 'Asset class', options: Object.entries(ASSET_CLASS_LABEL).map(([value, label]) => ({ value, label })), test: (a: Asset, v: string) => a.assetClass === v },
            { key: 'criticality', label: 'Criticality', options: Object.entries(CRITICALITY_LABEL).map(([value, label]) => ({ value, label })), test: (a: Asset, v: string) => a.criticality === v },
          ] : []),
          { key: 'status', label: 'Status', options: opt.statuses(db), test: (a, v) => a.statusId === v },
          { key: 'coverage', label: 'Coverage', options: [{ value: 'expiring', label: 'Expiring in 30 days' }, { value: 'lapsed', label: 'Lapsed' }, { value: 'none', label: 'No insurance' }], test: (a, v) => {
            const cs = currentCoverages(db, a.id);
            if (v === 'none') return !cs.some((c) => c.type === 'insurance' && coverageState(c) !== 'lapsed');
            return cs.some((c) => coverageState(c) === v);
          } },
        ]}
        initialSort={{ key: 'asset', dir: 'asc' }}
        exportName={`assets-${today()}`}
        selectable={can('assets', 'edit')}
        bulkActions={(sel, clear) => (
          <>
            <button className="btn btn-sm" onClick={() => { setBulk({ kind: 'status', ids: sel.map((a) => a.id) }); setBulkVal(''); }}><ToggleRight size={14} /> Status</button>
            {can('custody', 'create') && <button className="btn btn-sm" onClick={() => { open({ kind: 'transfer', assetIds: sel.map((a) => a.id) }); clear(); }}><ArrowLeftRight size={14} /> Transfer</button>}
            <button className="btn btn-sm" onClick={() => { setBulk({ kind: 'tag', ids: sel.map((a) => a.id) }); setBulkVal(''); }}><Tag size={14} /> Add tag</button>
            {can('labels') && <button className="btn btn-sm" onClick={() => navigate(`/labels/print?ids=${sel.map((a) => a.id).join(',')}`)}><Printer size={14} /> Print labels</button>}
            {can('assets', 'delete') && <button className="btn btn-sm btn-danger-outline" onClick={() => setArchiveIds(sel.map((a) => a.id))}><Archive size={14} /> Archive</button>}
          </>
        )}
        empty={<Empty icon={<Package size={20} />} title="No assets yet">{can('assets', 'create') && <button className="btn btn-primary btn-sm" onClick={() => open({ kind: 'asset' })}><Plus size={14} /> Add asset</button>}</Empty>}
      />
      <Modal open={!!bulk} onClose={() => setBulk(null)} title={bulk?.kind === 'status' ? `Change status of ${bulk?.ids.length} assets` : `Tag ${bulk?.ids.length} assets`} size="sm"
        footer={<><button className="btn" onClick={() => setBulk(null)}>Cancel</button><button className="btn btn-primary" disabled={!bulkVal.trim()} onClick={() => {
          if (!bulk) return;
          if (bulk.kind === 'status') bulkUpdate(bulk.ids, { statusId: bulkVal }); else bulkUpdate(bulk.ids, {}, bulkVal.trim());
          toast({ type: 'success', title: `${bulk.ids.length} assets updated` });
          setBulk(null);
        }}>Apply</button></>}>
        {bulk?.kind === 'status' ? (
          <Field label="New status" hint="Statuses that need approval (lost, disposal, sold) should be changed one by one from the asset page.">
            <Select value={bulkVal} onChange={(e) => setBulkVal(e.target.value)}><option value="">Select status</option>{db.statuses.filter((s) => !s.needsApproval).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select>
          </Field>
        ) : (
          <Field label="Tag" hint="Up to 30 characters — letters, numbers, - and _"><Input value={bulkVal} maxLength={30} onChange={(e) => setBulkVal(e.target.value.replace(/[^\p{L}\d _-]/gu, ''))} placeholder="e.g. audit-2026" /></Field>
        )}
      </Modal>
      <ConfirmDialog open={!!archiveIds} title={`Archive ${archiveIds?.length ?? 0} asset(s)?`} confirmLabel="Archive"
        message="Archived assets are hidden from lists but keep all documents, history and ledger entries. You can restore them from the Archived tab."
        onConfirm={() => { archiveIds?.forEach((id) => archiveAsset(id, true)); toast({ type: 'success', title: 'Archived', message: `${archiveIds?.length} asset(s)` }); }}
        onClose={() => setArchiveIds(null)} />
    </>
  );
}

function CategoryGrid() {
  const db = useDb();
  const user = useCurrentUser();
  const rows = scopedAssets(db, user);
  return (
    <div className="tile-grid" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))' }}>
      {[...db.categories].sort((a, b) => a.sortOrder - b.sortOrder).map((c) => {
        const xs = rows.filter((a) => a.categoryId === c.id);
        return (
          <Link key={c.id} to={`/assets?category=${c.id}`} className="cat-tile" style={{ textDecoration: 'none' }}>
            <span className="icon-tile lg"><CatIcon name={c.icon} size={24} /></span>
            <b style={{ fontSize: '1rem' }}>{c.name}</b>
            <span className="small muted">{xs.length} assets · {inr(xs.reduce((s, a) => s + grossCost(db, a, today()), 0), { compact: true })}</span>
            <span className="xs muted">{db.subcategories.filter((s) => s.categoryId === c.id).map((s) => s.name).join(', ')}</span>
          </Link>
        );
      })}
    </div>
  );
}

function ItemMasterTab() {
  const db = useDb();
  const can = useCan();
  const toast = useToast();
  const [edit, setEdit] = useState<ItemMaster | 'new' | null>(null);
  const [del, setDel] = useState<ItemMaster | null>(null);
  const cur = edit === 'new' ? undefined : edit ?? undefined;
  return (
    <>
      <DataTable
        rows={db.items} rowKey={(i) => i.id} exportName="item-master"
        search={(i) => [i.itemCode, i.name, i.make, i.model].join(' ')}
        toolbar={can('assets', 'create') && <button className="btn btn-primary btn-sm" onClick={() => setEdit('new')}><Plus size={14} /> Add item</button>}
        filters={[{ key: 'cat', label: 'Category', options: opt.categories(db), test: (i, v) => i.categoryId === v }]}
        columns={[
          { key: 'code', header: 'SKU', render: (i) => <span className="mono">{i.itemCode}</span>, sort: (i) => i.itemCode, exportValue: (i) => i.itemCode },
          { key: 'name', header: 'Name', render: (i) => <b className="small">{i.name}</b>, sort: (i) => i.name, exportValue: (i) => i.name },
          { key: 'type', header: 'Subcategory', render: (i) => nameOf.subcategory(db, i.subcategoryId), exportValue: (i) => nameOf.subcategory(db, i.subcategoryId) },
          { key: 'mm', header: 'Make / model', render: (i) => `${i.make} ${i.model}`, exportValue: (i) => `${i.make} ${i.model}` },
          { key: 'life', header: 'Useful life', render: (i) => `${i.usefulLifeYears} yrs`, sort: (i) => i.usefulLifeYears },
          { key: 'cal', header: 'Calibration', render: (i) => (i.requiresCalibration ? <Badge tone="info">Required</Badge> : '—') },
          { key: 'used', header: 'Assets', className: 'num', render: (i) => db.assets.filter((a) => a.itemId === i.id).length },
          { key: 'st', header: 'Status', render: (i) => <Badge tone={i.isActive ? 'success' : 'neutral'}>{i.isActive ? 'Active' : 'Inactive'}</Badge> },
          { key: 'a', header: '', className: 'actions', render: (i) => (
            <RowMenu items={[
              { label: 'Edit', icon: <Edit3 size={14} />, onClick: () => setEdit(i), hidden: !can('assets', 'edit') },
              { label: 'Delete', icon: <Trash2 size={14} />, onClick: () => setDel(i), danger: true, hidden: !can('assets', 'delete') },
            ]} />
          ) },
        ]}
      />
      <FormDrawer<Record<string, unknown>>
        open={!!edit} onClose={() => setEdit(null)} title={cur ? `Edit ${cur.itemCode}` : 'Add item'}
        fields={[
          { key: 'itemCode', label: 'SKU', type: 'text', required: true, validate: (v) => db.items.some((x) => x.itemCode.toLowerCase() === String(v).toLowerCase() && x.id !== cur?.id) ? 'This SKU already exists' : undefined },
          { key: 'name', label: 'Name', type: 'text', required: true },
          { key: 'categoryId', label: 'Category', type: 'select', required: true, options: opt.categories(db), effect: () => ({ subcategoryId: undefined }) },
          { key: 'subcategoryId', label: 'Subcategory', type: 'select', required: true, options: (v) => opt.subcategories(db, v.categoryId as string) },
          { key: 'make', label: 'Make', type: 'text', required: true },
          { key: 'model', label: 'Model', type: 'text', required: true },
          { key: 'unit', label: 'Unit', type: 'select', required: true, options: [{ value: 'nos', label: 'nos' }, { value: 'set', label: 'set' }] },
          { key: 'usefulLifeYears', label: 'Useful life (years)', type: 'number', required: true, min: 1 },
          { key: 'requiresCalibration', label: 'Calibration', type: 'checkbox', hint: 'Requires periodic calibration' },
          { key: 'isActive', label: 'Active', type: 'checkbox', hint: 'Available when adding assets' },
        ]}
        initial={cur ? { ...cur } : { unit: 'nos', usefulLifeYears: 5, isActive: true, requiresCalibration: false }}
        onSubmit={(v) => {
          const row = { ...(cur ?? {}), ...v, id: cur?.id ?? uid('im'), usefulLifeYears: Number(v.usefulLifeYears) } as ItemMaster;
          upsert('items', row, 'Item master', row.itemCode);
          toast({ type: 'success', title: cur ? 'Item updated' : 'Item added', message: row.name });
          setEdit(null);
        }}
      />
      <ConfirmDialog open={!!del} title="Delete item?" message={del && db.assets.some((a) => a.itemId === del.id) ? `${db.assets.filter((a) => a.itemId === del.id).length} assets reference this item; they keep their data but lose the link.` : 'This item will be removed from the item master.'}
        onConfirm={() => { if (del) { removeRow('items', del.id, 'Item master', del.itemCode); toast({ type: 'success', title: 'Item deleted' }); } }} onClose={() => setDel(null)} />
    </>
  );
}

function ArchivedTab() {
  const db = useDb();
  const user = useCurrentUser();
  const can = useCan();
  const toast = useToast();
  const [del, setDel] = useState<Asset | null>(null);
  const rows = scopedAssets(db, user, true).filter((a) => a.archived);
  const counts = del ? linkedCounts(db, del.id) : null;
  return (
    <>
      <DataTable rows={rows} rowKey={(a) => a.id} search={(a) => `${a.code} ${a.name}`}
        empty={<Empty icon={<Archive size={20} />} title="No archived assets"><p className="small">Archived assets are hidden from lists but keep their history.</p></Empty>}
        columns={[
          { key: 'a', header: 'Asset', render: (a) => <AssetCell a={a} />, sort: (a) => a.name },
          { key: 'b', header: 'Branch', render: (a) => nameOf.branch(db, a.branchId) },
          { key: 's', header: 'Status', render: (a) => <AssetStatus statusId={a.statusId} /> },
          { key: 'c', header: 'Cost', className: 'num', render: (a) => inr(a.purchaseCost) },
          { key: 'x', header: '', className: 'actions', render: (a) => can('assets', 'delete') && (
            <div className="row" style={{ justifyContent: 'flex-end' }}>
              <button className="btn btn-sm" onClick={(e) => { e.stopPropagation(); archiveAsset(a.id, false); toast({ type: 'success', title: 'Restored', message: a.name }); }}><RotateCcw size={14} /> Restore</button>
              {(user?.role === 'owner' || user?.role === 'admin') && <button className="btn btn-sm btn-danger-outline" onClick={(e) => { e.stopPropagation(); setDel(a); }}><Trash2 size={14} /> Delete</button>}
            </div>
          ) },
        ]} />
      <ConfirmDialog open={!!del} title={`Permanently delete ${del?.code}?`} confirmLabel="Delete permanently"
        message={counts ? `This also deletes ${counts.documents} documents, ${counts.coverages} coverage records, ${counts.renewals} renewals, ${counts.tasks} tasks, ${counts.services} service entries and ${counts.expenses} expenses. This cannot be undone — prefer keeping it archived.` : ''}
        onConfirm={() => { if (del) { deleteAsset(del.id); toast({ type: 'success', title: 'Asset deleted permanently' }); } }} onClose={() => setDel(null)} />
    </>
  );
}

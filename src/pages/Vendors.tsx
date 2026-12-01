import { useParams } from 'react-router-dom';
import { Receipt, Star, Truck } from 'lucide-react';
import { useDb } from '../lib/store';
import { scopedAssets, useCurrentUser } from '../lib/session';
import { nameOf } from '../lib/compute';
import { fmtDate, groupBy, inr, label, sum, uid } from '../lib/utils';
import { CrudTab } from '../components/CrudTab';
import { DataTable } from '../components/ui/DataTable';
import { Badge, PageHeader, RouteTabs } from '../components/ui/Misc';
import { AssetLink, Guard } from '../components/common';
import type { Vendor } from '../lib/types';

const TYPES = ['supplier', 'service_provider', 'amc_provider', 'cmc_provider', 'maintenance_vendor', 'calibration_agency', 'insurer', 'dealer', 'other'];

export function VendorsPage() {
  const { tab = 'vendors' } = useParams();
  return (
    <Guard module="vendors">
      <PageHeader title="Vendors & Procurement" subtitle="Suppliers, service providers, insurers and calibration agencies — and the purchase records behind every asset." />
      <RouteTabs tabs={[{ to: '/vendors/vendors', label: 'Vendors' }, { to: '/vendors/purchases', label: 'Purchase records' }]} />
      {tab === 'vendors' ? <VendorList /> : <Purchases />}
      <p className="xs muted" style={{ marginTop: 10 }}><Badge>Vendor ratings and Requisition → PO → Goods received — planned (P2)</Badge></p>
    </Guard>
  );
}

function VendorList() {
  const db = useDb();
  const used = (v: Vendor) => db.assets.filter((a) => a.vendorId === v.id).length + db.coverages.filter((c) => c.vendorId === v.id).length + db.serviceLogs.filter((s) => s.vendorId === v.id).length;
  return (
    <CrudTab<Vendor> collection="vendors" entity="Vendor" module="vendors" rows={db.vendors} emptyIcon={<Truck size={20} />} title={(v) => v.name} exportName="vendors"
      search={(v) => `${v.name} ${v.city} ${v.gstin ?? ''} ${v.email}`}
      filters={[{ key: 't', label: 'Type', options: TYPES.map((t) => ({ value: t, label: label(t) })), test: (v, x) => v.type === x }]}
      inUse={(v) => (used(v) ? `${used(v)} assets, policies or service entries reference ${v.name}.` : undefined)}
      columns={[
        { key: 'n', header: 'Vendor', render: (v) => <span><b className="small">{v.name}</b><span className="cell-sub" style={{ display: 'block' }}>{v.city}{v.gstin ? ` · ${v.gstin}` : ''}</span></span>, sort: (v) => v.name, exportValue: (v) => v.name },
        { key: 't', header: 'Type', render: (v) => <Badge>{label(v.type)}</Badge>, exportValue: (v) => v.type },
        { key: 'c', header: 'Contact', render: (v) => <span className="small">{v.phone}<span className="cell-sub" style={{ display: 'block' }}>{v.email}</span></span>, exportValue: (v) => v.phone },
        { key: 'a', header: 'Assets supplied', className: 'num', render: (v) => db.assets.filter((a) => a.vendorId === v.id).length, sort: (v) => db.assets.filter((a) => a.vendorId === v.id).length },
        { key: 's', header: 'Spend', className: 'num', render: (v) => inr(sum(db.assets.filter((a) => a.vendorId === v.id), (a) => a.purchaseCost) + sum(db.expenses.filter((e) => e.vendorId === v.id), (e) => e.amount), { compact: true }), sort: (v) => sum(db.assets.filter((a) => a.vendorId === v.id), (a) => a.purchaseCost) },
        { key: 'st', header: 'Status', render: (v) => <Badge tone={v.isActive ? 'success' : 'neutral'}>{v.isActive ? 'Active' : 'Inactive'}</Badge> },
      ]}
      fields={[
        { key: 'name', label: 'Name', type: 'text', required: true, full: true },
        { key: 'type', label: 'Type', type: 'select', required: true, options: TYPES.map((t) => ({ value: t, label: label(t) })) },
        { key: 'gstin', label: 'GSTIN', type: 'text', validate: (v) => (v && !/^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(String(v)) ? 'Invalid GSTIN' : undefined) },
        { key: 'phone', label: 'Phone', type: 'tel', required: true }, { key: 'email', label: 'Email', type: 'email', required: true },
        { key: 'city', label: 'City', type: 'text', required: true }, { key: 'address', label: 'Address', type: 'text' },
        { key: 'isActive', label: 'Active', type: 'checkbox', hint: 'Active vendor' },
      ]}
      defaults={{ type: 'supplier', isActive: true }}
      fromForm={(v, cur) => ({ ...(cur ?? { rating: 4 }), ...v, id: cur?.id ?? uid('v') } as Vendor)} />
  );
}

function Purchases() {
  const db = useDb();
  const user = useCurrentUser();
  const assets = scopedAssets(db, user, true).filter((a) => a.invoiceNo);
  const groups = Object.entries(groupBy(assets, (a) => `${a.vendorId}|${a.invoiceNo}`)).map(([k, xs]) => ({ id: k, vendorId: xs[0].vendorId, invoiceNo: xs[0].invoiceNo!, poNo: xs[0].poNo, date: xs[0].purchaseDate, branchId: xs[0].branchId, assets: xs, total: sum(xs, (a) => a.purchaseCost) }));
  return (
    <DataTable rows={groups} rowKey={(g) => g.id} exportName="purchase-records" initialSort={{ key: 'd', dir: 'desc' }} search={(g) => `${g.invoiceNo} ${g.poNo} ${nameOf.vendor(db, g.vendorId)}`}
      filters={[{ key: 'v', label: 'Vendor', options: db.vendors.map((v) => ({ value: v.id, label: v.name })), test: (g, v) => g.vendorId === v }]}
      columns={[
        { key: 'i', header: 'Invoice', render: (g) => <span><b className="small mono">{g.invoiceNo}</b><span className="cell-sub" style={{ display: 'block' }}>PO {g.poNo ?? '—'}</span></span>, exportValue: (g) => g.invoiceNo },
        { key: 'v', header: 'Vendor', render: (g) => nameOf.vendor(db, g.vendorId), sort: (g) => nameOf.vendor(db, g.vendorId), exportValue: (g) => nameOf.vendor(db, g.vendorId) },
        { key: 'd', header: 'Date', render: (g) => fmtDate(g.date), sort: (g) => g.date ?? '', exportValue: (g) => g.date },
        { key: 'b', header: 'Branch', render: (g) => nameOf.branch(db, g.branchId) },
        { key: 'a', header: 'Assets', render: (g) => <span className="small">{g.assets.map((a) => <span key={a.id} style={{ display: 'block' }}><AssetLink id={a.id} /></span>)}</span>, exportValue: (g) => g.assets.map((a) => a.code).join(' ') },
        { key: 't', header: 'Amount', className: 'num', render: (g) => inr(g.total), sort: (g) => g.total, exportValue: (g) => g.total },
        { key: 'doc', header: 'Invoice on file', render: (g) => (db.docs.some((d) => d.number === g.invoiceNo) ? <Badge tone="success"><Receipt size={11} /> Yes</Badge> : <Badge tone="warning">Missing</Badge>) },
      ]} />
  );
}


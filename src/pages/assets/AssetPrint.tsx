import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Printer } from 'lucide-react';
import { useDb } from '../../lib/store';
import { assetInScope, useCurrentUser } from '../../lib/session';
import { currentCoverages, lifecycleCost, nameOf } from '../../lib/compute';
import { booksNbv } from '../../lib/depreciation';
import { fmtDate, fmtDateTime, inr, label, today } from '../../lib/utils';
import { QrCode } from '../../components/ui/Qr';
import { TenantLogo } from '../../components/layout/TenantLogo';
import { Empty } from '../../components/ui/Misc';

/** One-page asset PDF (PRD §7.3.6) — print or "Save as PDF" from the browser. */
export function AssetPrintPage() {
  const { id } = useParams();
  const db = useDb();
  const user = useCurrentUser();
  const a = db.assets.find((x) => x.id === id);
  if (!a || !assetInScope(user, a)) return <div className="card"><Empty icon={<Printer size={20} />} title="Asset not found" /></div>;
  const brand = db.settings.brandingPublished.tokens;
  const sub = db.subcategories.find((s) => s.id === a.subcategoryId);
  const covs = currentCoverages(db, a.id);
  const obs = db.obligations.filter((o) => o.assetId === a.id && o.status === 'open').sort((x, y) => x.dueDate.localeCompare(y.dueDate)).slice(0, 6);
  const svc = db.serviceLogs.filter((s) => s.assetId === a.id).sort((x, y) => y.date.localeCompare(x.date)).slice(0, 5);
  const docs = db.docs.filter((d) => d.ownerType === 'asset' && d.ownerId === a.id);
  const contacts = db.assetContacts.filter((m) => m.assetId === a.id);
  const row = (k: string, v?: string) => <tr><th>{k}</th><td>{v || '—'}</td></tr>;
  return (
    <div className="print-wrap">
      <div className="row no-print" style={{ marginBottom: 14 }}>
        <Link className="btn btn-sm" to={`/assets/${a.id}`}><ArrowLeft size={14} /> Back to 360°</Link>
        <span className="grow" />
        <span className="xs muted">Use “Save as PDF” in the print dialog to download.</span>
        <button className="btn btn-primary btn-sm" onClick={() => window.print()}><Printer size={14} /> Print / Save PDF</button>
      </div>
      <article className="print-page">
        <header className="pp-head">
          <div className="row"><TenantLogo tokens={brand} size={36} /><div><b>{brand.displayName}</b><div className="xs muted">Asset 360° summary</div></div></div>
          <QrCode value={`${window.location.origin}${import.meta.env.BASE_URL}assets/${a.id}`} size={84} />
        </header>
        <h1 style={{ fontSize: '1.3rem', margin: '10px 0 2px' }}>{a.name}</h1>
        <p className="small muted">{nameOf.category(db, a.categoryId)} › {sub?.name} · {a.code} · Status: {nameOf.status(db, a.statusId)}</p>
        <div className="pp-grid">
          <section><h4>Key details</h4><table className="pp-table"><tbody>
            {row('Serial no.', a.serialNo)}{row('Branch / location', `${nameOf.branch(db, a.branchId)} / ${nameOf.location(db, a.locationId)}`)}{row('Department', nameOf.department(db, a.departmentId))}{row('Custodian', a.custodianId ? nameOf.user(db, a.custodianId) : 'In store')}
            {sub?.fields.filter((f) => a.fields[f.key] !== undefined).slice(0, 8).map((f) => <tr key={f.key}><th>{f.label}</th><td>{String(a.fields[f.key])}{f.unit ? ` ${f.unit}` : ''}</td></tr>)}
          </tbody></table></section>
          <section><h4>Cost & value</h4><table className="pp-table"><tbody>
            {row('Purchased', `${fmtDate(a.purchaseDate)} · ${nameOf.vendor(db, a.vendorId)}`)}{row('Invoice / PO', [a.invoiceNo, a.poNo].filter(Boolean).join(' · '))}{row('Purchase cost', inr(a.purchaseCost))}{row('Book value today', inr(booksNbv(db, a, today())))}{row('Lifecycle cost', inr(lifecycleCost(db, a)))}
          </tbody></table></section>
        </div>
        <section><h4>Coverage</h4><table className="pp-table wide"><thead><tr><th>Type</th><th>Provider</th><th>Number</th><th>Valid</th></tr></thead><tbody>
          {covs.length ? covs.map((c) => <tr key={c.id}><td>{c.type === 'insurance' ? c.policyType : label(c.type)}</td><td>{nameOf.vendor(db, c.vendorId)}</td><td>{c.number}</td><td>{fmtDate(c.startDate)} – {fmtDate(c.endDate)}</td></tr>) : <tr><td colSpan={4}>None</td></tr>}
        </tbody></table></section>
        <div className="pp-grid">
          <section><h4>Due & reminders</h4><table className="pp-table wide"><tbody>{obs.length ? obs.map((o) => <tr key={o.id}><td>{fmtDate(o.dueDate)}</td><td>{o.title}</td><td>{o.amount ? inr(o.amount) : ''}</td></tr>) : <tr><td>Nothing due</td></tr>}</tbody></table></section>
          <section><h4>Recent service</h4><table className="pp-table wide"><tbody>{svc.length ? svc.map((s) => <tr key={s.id}><td>{fmtDate(s.date)}</td><td>{s.workDone}</td><td>{s.cost ? inr(s.cost) : ''}</td></tr>) : <tr><td>No service history</td></tr>}</tbody></table></section>
        </div>
        <div className="pp-grid">
          <section><h4>Documents ({docs.length})</h4><p className="xs">{docs.map((d) => d.title).join(' · ') || 'None'}</p></section>
          <section><h4>Contacts</h4><p className="xs">{contacts.map((m) => { const c = db.contacts.find((x) => x.id === m.contactId); return c ? `${m.purpose}: ${c.name} (${c.phone})` : ''; }).join(' · ') || 'None'}</p></section>
        </div>
        <footer className="pp-foot"><span>{brand.pdfFooter}</span><span>Generated {fmtDateTime(new Date().toISOString())} by {user?.name}</span></footer>
      </article>
    </div>
  );
}

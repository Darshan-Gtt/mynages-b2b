import { Fragment, useEffect, useMemo, useState, type ReactNode } from 'react';
const keyed = (xs: ReactNode[]) => xs.map((el, i) => <Fragment key={i}>{el}</Fragment>);
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import {
  AlertTriangle, Archive, ArrowLeft, ArrowLeftRight, BellRing, Calculator, CalendarCheck, Check, ChevronDown, ClipboardCheck, ClipboardList, Copy, Edit3, ExternalLink, FileText, Gauge,
  History, IndianRupee, Info, Layers, LayoutGrid, Link2, LogIn, LogOut, MapPin, MessageCircle, Moon, Phone, Plus, Printer, QrCode, RefreshCw, RotateCcw, ScanLine, Send, Share2,
  ShieldCheck, Table2, ToggleRight, Trash2, UserCheck, Wrench, X,
} from 'lucide-react';
import { useDb } from '../../lib/store';
import { assetInScope, currentUserId, useCan, useCurrentUser } from '../../lib/session';
import {
  archiveAsset, cancelObligation, deleteCoverage, deleteDoc, deleteService, removeRow, saveAsset, setTaskStatus, snoozeObligation, unmapContact, upsert,
} from '../../lib/actions';
import {
  assetAlerts, coverageState, currentCoverages, latestCalibration, lifecycleCost, nameOf, nextDueFor, nextReminderDate, obligationState, taskOverdue, userWithRole,
  ASSET_CLASS_LABEL, CRITICALITY_LABEL, custodyLabel,
} from '../../lib/compute';
import { booksNbv, booksSchedule, itSchedule } from '../../lib/depreciation';
import { addDays, cx, daysUntil, fileSize, fmtDate, fmtDateTime, inr, label as lbl, timeAgo, today, uid } from '../../lib/utils';
import { AssetStatus, CoverageBadge, DateCell, ObligationBadge, Priority, TaskStatus } from '../../components/common';
import { Badge, Empty, KV, RowMenu, Segmented } from '../../components/ui/Misc';
import { PhotoStrip } from '../../components/ui/Pickers';
import { ConfirmDialog, Modal } from '../../components/ui/Modal';
import { Input } from '../../components/ui/Form';
import { QrCode as Qr } from '../../components/ui/Qr';
import { TrendChart } from '../../components/ui/Charts';
import { useToast } from '../../components/ui/Toast';
import { useEditors } from '../../components/editors/Editors';
import { CatIcon } from '../../components/Icons';
import type { Asset, Doc } from '../../lib/types';

type SecId = 'details' | 'coverage' | 'cost' | 'due' | 'tasks' | 'timeline' | 'documents' | 'service' | 'calibration' | 'contacts' | 'custody' | 'scans' | 'depreciation' | 'approvals' | 'related';

const SECTIONS: { id: SecId; label: string; icon: typeof Info }[] = [
  { id: 'details', label: 'Key details', icon: Info }, { id: 'coverage', label: 'Coverage', icon: ShieldCheck }, { id: 'due', label: 'Due & reminders', icon: BellRing },
  { id: 'tasks', label: 'Tasks', icon: ClipboardList }, { id: 'documents', label: 'Documents', icon: FileText }, { id: 'service', label: 'Service', icon: Wrench },
  { id: 'calibration', label: 'Calibration', icon: Gauge }, { id: 'contacts', label: 'Contacts', icon: Phone }, { id: 'cost', label: 'Cost & value', icon: IndianRupee },
  { id: 'custody', label: 'Custody & transfers', icon: ArrowLeftRight }, { id: 'scans', label: 'Location & scans', icon: MapPin }, { id: 'depreciation', label: 'Depreciation', icon: Calculator },
  { id: 'approvals', label: 'Approvals', icon: ClipboardCheck }, { id: 'related', label: 'Related assets', icon: Layers }, { id: 'timeline', label: 'Timeline', icon: History },
];

const COLLAPSE_KEY = 'mynages.b2b.a360.collapsed';
function useCollapsed() {
  const [c, setC] = useState<Record<string, boolean>>(() => { try { return JSON.parse(localStorage.getItem(COLLAPSE_KEY) ?? '{}'); } catch { return {}; } });
  const toggle = (id: string, v?: boolean) => setC((cur) => { const n = { ...cur, [id]: v ?? !cur[id] }; try { localStorage.setItem(COLLAPSE_KEY, JSON.stringify(n)); } catch { /* ignore */ } return n; });
  const setAll = (v: boolean) => { const n = Object.fromEntries(SECTIONS.map((s) => [s.id, v])); setC(n); try { localStorage.setItem(COLLAPSE_KEY, JSON.stringify(n)); } catch { /* ignore */ } };
  return { c, toggle, setAll };
}

function Sec({ id, title, icon, count, actions, children, collapsed, onToggle, className }: {
  id: SecId; title: string; icon: ReactNode; count?: number; actions?: ReactNode; children: ReactNode; collapsed: boolean; onToggle: () => void; className?: string;
}) {
  return (
    <section className={cx('card a-sec', className)} id={id}>
      <div className="card-head">
        <button className="sec-toggle" onClick={onToggle} aria-expanded={!collapsed} aria-controls={`${id}-body`}>
          <ChevronDown size={16} style={{ transform: collapsed ? 'rotate(-90deg)' : undefined, transition: 'transform .15s' }} />
          <span className="icon-tile sm">{icon}</span>
          <h3>{title}{count !== undefined && <span className="muted" style={{ fontWeight: 500 }}> · {count}</span>}</h3>
        </button>
        <span className="grow" />
        {!collapsed && actions}
      </div>
      {!collapsed && <div className="card-body" id={`${id}-body`}>{children}</div>}
    </section>
  );
}

export function Asset360Page() {
  const { id } = useParams();
  const db = useDb();
  const user = useCurrentUser();
  const a = db.assets.find((x) => x.id === id);
  if (!a || !assetInScope(user, a)) {
    return (
      <div className="card"><Empty icon={<ScanLine size={22} />} title={a ? 'You don’t have access to this asset' : 'Asset not found'}>
        <p className="small">{a ? 'It belongs to a branch or department outside your scope.' : 'It may have been deleted, or the link is wrong.'}</p>
        <Link className="btn btn-sm" to="/assets">Back to assets</Link>
      </Empty></div>
    );
  }
  return <Asset360 a={a} />;
}

function Asset360({ a }: { a: Asset }) {
  const db = useDb();
  const user = useCurrentUser()!;
  const can = useCan();
  const toast = useToast();
  const navigate = useNavigate();
  const loc = useLocation();
  const { open } = useEditors();
  const { c: collapsed, toggle, setAll } = useCollapsed();
  const [layout, setLayout] = useState<'columns' | 'table'>(() => (localStorage.getItem('mynages.b2b.a360.layout') as 'columns' | 'table') || 'columns');
  const [compactHead, setCompactHead] = useState(false);
  const [confirm, setConfirm] = useState<null | { title: string; message: string; run: () => void; label?: string; safe?: boolean }>(null);
  const [qrOpen, setQrOpen] = useState(false);
  const [docView, setDocView] = useState<Doc | null>(null);
  const [showAllTimeline, setShowAllTimeline] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [showDone, setShowDone] = useState(false);
  const [book, setBook] = useState<'books' | 'it'>('books');
  const [inline, setInline] = useState<null | 'notes' | 'tags'>(null);
  const [inlineVal, setInlineVal] = useState('');

  useEffect(() => { try { localStorage.setItem('mynages.b2b.a360.layout', layout); } catch { /* ignore */ } }, [layout]);
  useEffect(() => {
    const onScroll = () => setCompactHead(window.scrollY > 170);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);
  const jump = (sid: string) => {
    toggle(sid, false);
    setTimeout(() => document.getElementById(sid)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 40);
  };
  useEffect(() => { if (loc.hash) jump(loc.hash.slice(1)); else window.scrollTo(0, 0); }, [a.id, loc.hash]); // eslint-disable-line react-hooks/exhaustive-deps

  const t = today();
  const cat = db.categories.find((c) => c.id === a.categoryId);
  const sub = db.subcategories.find((s) => s.id === a.subcategoryId);
  const covs = currentCoverages(db, a.id);
  const history = db.coverages.filter((c) => c.assetId === a.id && c.supersededById);
  const obs = db.obligations.filter((o) => o.assetId === a.id);
  const openObs = obs.filter((o) => o.status === 'open').sort((x, y) => x.dueDate.localeCompare(y.dueDate));
  const tasks = db.tasks.filter((k) => k.assetId === a.id);
  const openTasks = tasks.filter((k) => k.status === 'pending' || k.status === 'in_progress').sort((x, y) => x.dueDate.localeCompare(y.dueDate));
  const doneTasks = tasks.filter((k) => k.status === 'done' || k.status === 'cancelled');
  const docs = db.docs.filter((d) => d.ownerType === 'asset' && d.ownerId === a.id);
  const services = db.serviceLogs.filter((s) => s.assetId === a.id).sort((x, y) => y.date.localeCompare(x.date));
  const schedules = db.schedules.filter((s) => s.assetId === a.id);
  const cals = db.calibrations.filter((c) => c.assetId === a.id).sort((x, y) => y.calibratedOn.localeCompare(x.calibratedOn));
  const contacts = db.assetContacts.filter((m) => m.assetId === a.id);
  const expenses = db.expenses.filter((e) => e.assetId === a.id).sort((x, y) => y.date.localeCompare(x.date));
  const transfers = db.transfers.filter((x) => x.assetId === a.id).sort((x, y) => y.createdAt.localeCompare(x.createdAt));
  const checkouts = db.checkouts.filter((c) => c.assetId === a.id).sort((x, y) => y.outAt.localeCompare(x.outAt));
  const activeOut = checkouts.find((c) => c.status === 'out');
  const acks = db.acks.filter((k) => k.assetId === a.id).sort((x, y) => y.createdAt.localeCompare(x.createdAt));
  const scans = db.scans.filter((s) => s.assetId === a.id).sort((x, y) => y.at.localeCompare(x.at));
  const requests = db.requests.filter((r) => r.assetId === a.id).sort((x, y) => y.createdAt.localeCompare(x.createdAt));
  const additions = db.additions.filter((x) => x.assetId === a.id);
  const children = db.assets.filter((x) => x.parentId === a.id);
  const parent = db.assets.find((x) => x.id === a.parentId);
  const events = db.events.filter((e) => e.assetId === a.id).sort((x, y) => y.at.localeCompare(x.at));
  const alerts = assetAlerts(db, a);
  const nbv = booksNbv(db, a, t);
  const lcc = lifecycleCost(db, a);
  const nextDue = nextDueFor(db, a.id);
  const ins = covs.find((c) => c.type === 'insurance');
  const war = covs.find((c) => c.type !== 'insurance');
  const status = db.statuses.find((s) => s.id === a.statusId);
  const disposed = /dispos|sold/i.test(status?.name ?? '');
  const editable = can('assets', 'edit') && !a.archived;
  const created = db.users.find((u) => u.id === a.createdBy);

  const valueTrend = useMemo(() => {
    const pts = [];
    const start = new Date((a.putToUseDate || a.purchaseDate || t) + 'T00:00:00');
    const months = Math.max(2, Math.min(36, Math.round((Date.now() - start.getTime()) / (30.4 * 86_400_000))));
    for (let i = months; i >= 0; i -= Math.max(1, Math.round(months / 12))) {
      const d = new Date(); d.setMonth(d.getMonth() - i);
      const iso = d.toISOString().slice(0, 10);
      pts.push({ label: d.toLocaleDateString('en-IN', { month: 'short', year: '2-digit' }), value: booksNbv(db, a, iso) });
    }
    return pts;
  }, [db, a, t]);

  const quick: { label: string; icon: ReactNode; run: () => void; show: boolean }[] = [
    { label: 'Document', icon: <FileText size={15} />, run: () => open({ kind: 'document', ownerType: 'asset', ownerId: a.id }), show: can('documents', 'create') },
    { label: 'Reminder', icon: <BellRing size={15} />, run: () => open({ kind: 'obligation', assetId: a.id }), show: can('renewals', 'create') },
    { label: 'Task', icon: <ClipboardList size={15} />, run: () => open({ kind: 'task', assetId: a.id }), show: can('tasks', 'create') },
    { label: 'Log service', icon: <Wrench size={15} />, run: () => open({ kind: 'service', assetId: a.id }), show: can('maintenance', 'create') },
    { label: 'Expense', icon: <IndianRupee size={15} />, run: () => open({ kind: 'expense', assetId: a.id }), show: can('assets', 'edit') },
    { label: 'Coverage', icon: <ShieldCheck size={15} />, run: () => open({ kind: 'coverage', assetId: a.id }), show: can('warranties', 'create') || can('insurance', 'create') },
    { label: 'Calibrate', icon: <Gauge size={15} />, run: () => open({ kind: 'calibration', assetId: a.id }), show: !!sub?.requiresCalibration && can('maintenance', 'create') },
    { label: 'Map contact', icon: <Phone size={15} />, run: () => open({ kind: 'mapContact', assetId: a.id }), show: can('contacts', 'edit') || can('assets', 'edit') },
    { label: 'Change status', icon: <ToggleRight size={15} />, run: () => open({ kind: 'status', assetId: a.id }), show: editable },
    { label: 'Transfer', icon: <ArrowLeftRight size={15} />, run: () => open({ kind: 'transfer', assetIds: [a.id] }), show: can('custody', 'create') && !disposed },
    { label: a.custodianId ? 'Reassign' : 'Assign', icon: <UserCheck size={15} />, run: () => open({ kind: 'assign', assetId: a.id }), show: can('custody', 'create') && !disposed },
    { label: activeOut ? 'Check in' : 'Check out', icon: activeOut ? <LogIn size={15} /> : <LogOut size={15} />, run: () => (activeOut ? open({ kind: 'checkin', checkout: activeOut }) : open({ kind: 'checkout', assetId: a.id })), show: can('custody', 'create') && !disposed },
    { label: 'Request', icon: <Send size={15} />, run: () => open({ kind: 'request', type: 'repair', assetId: a.id }), show: can('requests', 'create') },
    { label: 'Print QR', icon: <QrCode size={15} />, run: () => navigate(`/labels/print?ids=${a.id}`), show: can('labels') },
    { label: 'One-page PDF', icon: <Printer size={15} />, run: () => navigate(`/assets/${a.id}/print`), show: true },
  ];

  const sec = (id: SecId) => ({ collapsed: !!collapsed[id], onToggle: () => toggle(id) });
  const confirmDel = (title: string, message: string, run: () => void, label = 'Delete') => setConfirm({ title, message, run, label });
  const show = (id: SecId) => {
    if (id === 'calibration') return !!sub?.requiresCalibration || cals.length > 0;
    if (id === 'depreciation') return can('finance');
    if (id === 'related') return children.length > 0 || !!parent;
    if (id === 'service') return db.settings.modules.maintenance !== false;
    return true;
  };

  const saveInline = () => {
    if (inline === 'tags' && inlineVal.split(',').some((x) => x.trim().length > 30)) { toast({ type: 'error', title: 'Keep each tag under 30 characters' }); return; }
    if (inline === 'tags' && inlineVal.split(',').filter((x) => x.trim()).length > 15) { toast({ type: 'error', title: 'Up to 15 tags per asset' }); return; }
    const next = inline === 'tags' ? { ...a, tags: inlineVal.split(',').map((x) => x.trim()).filter(Boolean) } : { ...a, notes: inlineVal.trim() || undefined };
    saveAsset(next, false);
    toast({ type: 'success', title: inline === 'tags' ? 'Tags updated' : 'Notes updated' });
    setInline(null);
  };

  // ---------------------------------------------------------------- sections
  const S_details = (
    <Sec id="details" title="Key details" icon={<Info size={15} />} {...sec('details')}
      actions={editable && <button className="btn btn-sm" onClick={() => open({ kind: 'asset', asset: a })}><Edit3 size={14} /> Edit</button>}>
      <div className="stack">
        <KV rows={[
          ['Asset ID', <span className="mono">{a.code}</span>], ['Category', `${cat?.name} › ${sub?.name}`], ['Serial number', a.serialNo],
          ['Item master', db.items.find((i) => i.id === a.itemId)?.itemCode], ['Branch', nameOf.branch(db, a.branchId)], ['Location', nameOf.location(db, a.locationId)],
          ['Department', nameOf.department(db, a.departmentId)], ['Cost centre', nameOf.costCentre(db, a.costCentreId)],
          ['Vendor', nameOf.vendor(db, a.vendorId)], ['Invoice / PO', [a.invoiceNo, a.poNo].filter(Boolean).join(' · ')], ['GRN', a.grnNo], ['Purchased', fmtDate(a.purchaseDate)], ['Put to use', fmtDate(a.putToUseDate)],
          ...((a.assetClass || a.criticality || a.manufactureDate) ? [
            ['Asset class', a.assetClass && ASSET_CLASS_LABEL[a.assetClass]], ['Criticality', a.criticality && CRITICALITY_LABEL[a.criticality]], ['Manufactured', a.manufactureDate && fmtDate(a.manufactureDate)],
          ] as [string, string | undefined][] : []),
        ]} />
        {!!a.photos?.length && <PhotoStrip photos={a.photos} />}
        {sub && sub.fields.length > 0 && (
          <div className="stack-sm">
            <span className="xs muted strong" style={{ textTransform: 'uppercase', letterSpacing: '.06em' }}>{sub.name} details</span>
            <KV rows={sub.fields.map((f) => [f.label, a.fields[f.key] !== undefined ? `${Array.isArray(a.fields[f.key]) ? (a.fields[f.key] as string[]).join(', ') : f.type === 'date' ? fmtDate(String(a.fields[f.key])) : typeof a.fields[f.key] === 'number' && !/year/i.test(f.key) ? (a.fields[f.key] as number).toLocaleString('en-IN') : String(a.fields[f.key])}${f.unit ? ` ${f.unit}` : ''}` : undefined])} />
          </div>
        )}
        <div className="inline-edit">
          <span className="xs muted">Tags</span>
          {inline === 'tags' ? (
            <div className="row"><Input autoFocus maxLength={300} value={inlineVal} onChange={(e) => setInlineVal(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') saveInline(); if (e.key === 'Escape') setInline(null); }} placeholder="comma separated" /><button className="btn btn-sm btn-primary" onClick={saveInline}><Check size={14} /></button><button className="btn btn-sm btn-ghost" onClick={() => setInline(null)}><X size={14} /></button></div>
          ) : (
            <div className="row-wrap">{a.tags.length ? a.tags.map((tg) => <Badge key={tg} tone="brand">{tg}</Badge>) : <span className="muted small">No tags</span>}{editable && <button className="btn btn-ghost btn-xs" onClick={() => { setInline('tags'); setInlineVal(a.tags.join(', ')); }}><Edit3 size={12} /> Edit</button>}</div>
          )}
        </div>
        <div className="inline-edit">
          <span className="xs muted">Notes</span>
          {inline === 'notes' ? (
            <div className="stack-sm"><textarea className="textarea" autoFocus maxLength={1000} value={inlineVal} onChange={(e) => setInlineVal(e.target.value)} /><div className="row"><button className="btn btn-sm btn-primary" onClick={saveInline}>Save notes</button><button className="btn btn-sm" onClick={() => setInline(null)}>Cancel</button></div></div>
          ) : (
            <div className="row" style={{ alignItems: 'flex-start' }}><p className="small grow">{a.notes || <span className="muted">No notes</span>}</p>{editable && <button className="btn btn-ghost btn-xs" onClick={() => { setInline('notes'); setInlineVal(a.notes ?? ''); }}><Edit3 size={12} /> Edit</button>}</div>
          )}
        </div>
      </div>
    </Sec>
  );

  const S_coverage = (
    <Sec id="coverage" title="Coverage" icon={<ShieldCheck size={15} />} count={covs.length} {...sec('coverage')}
      actions={(can('insurance', 'create') || can('warranties', 'create')) && <button className="btn btn-sm" onClick={() => open({ kind: 'coverage', assetId: a.id })}><Plus size={14} /> Add</button>}>
      {covs.length === 0 ? (
        <Empty small icon={<ShieldCheck size={18} />} title="No insurance or warranty yet">{(can('insurance', 'create') || can('warranties', 'create')) && <button className="btn btn-sm btn-primary" onClick={() => open({ kind: 'coverage', assetId: a.id })}><Plus size={14} /> Add coverage</button>}</Empty>
      ) : (
        <div className="table-mini">
          <table className="table compact">
            <thead><tr><th>Type</th><th>Provider · number</th><th>Ends</th><th>Status</th><th /></tr></thead>
            <tbody>
              {covs.map((c) => (
                <tr key={c.id}>
                  <td><b className="small">{c.type === 'insurance' ? c.policyType : lbl(c.type)}</b>{c.sumInsured ? <span className="cell-sub" style={{ display: 'block' }}>SI {inr(c.sumInsured, { compact: true })}</span> : null}</td>
                  <td className="small">{nameOf.vendor(db, c.vendorId)}<span className="cell-sub mono" style={{ display: 'block' }}>{c.number}</span></td>
                  <td><DateCell d={c.endDate} warnDays={30} /></td>
                  <td><CoverageBadge c={c} /></td>
                  <td className="actions">
                    <RowMenu items={[
                      { label: 'Renew', icon: <RefreshCw size={14} />, onClick: () => open({ kind: 'renewCoverage', coverage: c }), hidden: !editable },
                      { label: 'Edit', icon: <Edit3 size={14} />, onClick: () => open({ kind: 'coverage', coverage: c }), hidden: !editable },
                      { label: 'Delete', icon: <Trash2 size={14} />, danger: true, onClick: () => confirmDel('Delete coverage?', `${c.number} and its open renewal reminder will be deleted.`, () => { deleteCoverage(c.id); toast({ type: 'success', title: 'Coverage deleted' }); }), hidden: !can('assets', 'delete') && !can('insurance', 'delete') },
                    ]} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {history.length > 0 && (
        <div style={{ marginTop: 10 }}>
          <button className="link-btn small" onClick={() => setShowHistory(!showHistory)}><History size={13} /> History ({history.length})</button>
          {showHistory && history.map((c) => <div key={c.id} className="list-row small"><div className="meta"><b>{c.type === 'insurance' ? c.policyType : lbl(c.type)} · <span className="mono">{c.number}</span></b><span>{fmtDate(c.startDate)} – {fmtDate(c.endDate)} · {nameOf.vendor(db, c.vendorId)}{c.cost ? ` · ${inr(c.cost)}` : ''}</span></div><Badge>Expired</Badge></div>)}
        </div>
      )}
    </Sec>
  );

  const S_due = (
    <Sec id="due" title="Due & reminders" icon={<BellRing size={15} />} count={openObs.length} {...sec('due')}
      actions={can('renewals', 'create') && <button className="btn btn-sm" onClick={() => open({ kind: 'obligation', assetId: a.id })}><Plus size={14} /> Add</button>}>
      {openObs.length === 0 ? <Empty small icon={<BellRing size={18} />} title="Nothing due">{can('renewals', 'create') && <button className="btn btn-sm btn-primary" onClick={() => open({ kind: 'obligation', assetId: a.id })}><Plus size={14} /> Add reminder</button>}</Empty> : (
        <div className="stack-sm">
          {openObs.slice(0, 5).map((o) => {
            const nr = nextReminderDate(db, o.dueDate, o.reminders);
            return (
              <div key={o.id} className={cx('due-row', obligationState(o))}>
                <div className="grow" style={{ minWidth: 0 }}>
                  <b className="small ellipsis" style={{ display: 'block' }}>{o.title}</b>
                  <span className="xs muted">{fmtDate(o.dueDate)}{o.amount ? ` · ${inr(o.amount)}` : ''} · {o.recurrence !== 'none' ? lbl(o.recurrence) : 'One-off'} · notifies {o.notifyIds.map((id) => nameOf.user(db, id).split(' ')[0]).join(', ')}</span>
                  {nr && <span className="xs muted" style={{ display: 'block' }}><Moon size={10} style={{ display: 'inline' }} /> Next reminder {fmtDateTime(nr)}{o.snoozedUntil ? ` · snoozed till ${fmtDate(o.snoozedUntil)}` : ''}</span>}
                </div>
                <ObligationBadge o={o} />
                {can('renewals', 'edit') && <button className="btn btn-sm" onClick={() => open({ kind: 'completeObligation', obligation: o })}><CalendarCheck size={14} /> Renewed</button>}
                <RowMenu items={[
                  { label: 'Snooze until tomorrow', icon: <Moon size={14} />, onClick: () => { snoozeObligation(o.id, addDays(t, 1)); toast({ type: 'info', title: 'Snoozed until tomorrow 9 AM' }); }, hidden: !can('renewals', 'edit') },
                  { label: 'Snooze for a week', icon: <Moon size={14} />, onClick: () => { snoozeObligation(o.id, addDays(t, 7)); toast({ type: 'info', title: 'Snoozed for a week' }); }, hidden: !can('renewals', 'edit') },
                  { label: 'Edit', icon: <Edit3 size={14} />, onClick: () => open({ kind: 'obligation', obligation: o }), hidden: !can('renewals', 'edit') },
                  { label: 'Cancel (stop reminders)', icon: <X size={14} />, onClick: () => confirmDel('Cancel this renewal?', 'Pending reminders stop. The item stays in history as cancelled.', () => { cancelObligation(o.id); toast({ type: 'success', title: 'Cancelled' }); }, 'Cancel renewal'), hidden: !can('renewals', 'edit'), danger: true, divider: true },
                ]} />
              </div>
            );
          })}
          {openObs.length > 5 && <Link className="link-btn small" to={`/renewals?q=${encodeURIComponent(a.code)}`}>View all {openObs.length}</Link>}
        </div>
      )}
    </Sec>
  );

  const S_tasks = (
    <Sec id="tasks" title="Tasks" icon={<ClipboardList size={15} />} count={openTasks.length} {...sec('tasks')}
      actions={can('tasks', 'create') && <button className="btn btn-sm" onClick={() => open({ kind: 'task', assetId: a.id })}><Plus size={14} /> Add</button>}>
      {openTasks.length === 0 ? <Empty small icon={<ClipboardList size={18} />} title="No open tasks">{can('tasks', 'create') && <button className="btn btn-sm btn-primary" onClick={() => open({ kind: 'task', assetId: a.id })}><Plus size={14} /> Add task</button>}</Empty> : (
        <div className="stack-sm">
          {openTasks.slice(0, 5).map((k) => (
            <div key={k.id} className={cx('task-row', taskOverdue(k) && 'overdue')}>
              <input type="checkbox" className="task-check" aria-label={`Mark "${k.title}" done`} disabled={!can('tasks', 'edit')} checked={false}
                onChange={() => setConfirm({ title: 'Mark as done?', label: 'Yes, done', safe: true, message: `“${k.title}” moves to done.${k.recurrence !== 'none' ? ' The next one is created automatically.' : ''}`, run: () => { setTaskStatus(k.id, 'done'); toast({ type: 'success', title: 'Task done', message: k.recurrence !== 'none' ? 'Next occurrence created' : k.title }); } })} />
              <div className="grow" style={{ minWidth: 0 }}>
                <b className="small ellipsis" style={{ display: 'block' }}>{k.title}</b>
                <span className="xs muted">{userWithRole(db, k.assigneeId)} · {fmtDate(k.dueDate)}{k.dueTime ? ` ${k.dueTime}` : ''}</span>
              </div>
              <Priority p={k.priority} />
              <TaskStatus t={k} />
              <RowMenu items={[
                { label: k.status === 'in_progress' ? 'Mark pending' : 'Start (in progress)', icon: <RotateCcw size={14} />, onClick: () => setTaskStatus(k.id, k.status === 'in_progress' ? 'pending' : 'in_progress'), hidden: !can('tasks', 'edit') },
                { label: 'Edit', icon: <Edit3 size={14} />, onClick: () => open({ kind: 'task', task: k }), hidden: !can('tasks', 'edit') },
                { label: 'Cancel task', icon: <X size={14} />, onClick: () => setTaskStatus(k.id, 'cancelled'), hidden: !can('tasks', 'edit') },
                { label: 'Delete', icon: <Trash2 size={14} />, danger: true, divider: true, onClick: () => confirmDel('Delete task?', k.title, () => { removeRow('tasks', k.id, 'Task', k.title); toast({ type: 'success', title: 'Task deleted' }); }), hidden: !can('tasks', 'delete') },
              ]} />
            </div>
          ))}
        </div>
      )}
      {doneTasks.length > 0 && (
        <div style={{ marginTop: 10 }}>
          <button className="link-btn small" onClick={() => setShowDone(!showDone)}>{showDone ? 'Hide' : 'Show'} completed ({doneTasks.length})</button>
          {showDone && doneTasks.map((k) => (
            <div key={k.id} className="list-row small"><div className="meta"><b style={{ textDecoration: 'line-through', color: 'var(--ink-3)' }}>{k.title}</b><span>{k.status === 'done' ? `Done ${fmtDate(k.completedAt)} by ${nameOf.user(db, k.completedBy)}` : 'Cancelled'}</span></div>
              {can('tasks', 'edit') && <button className="btn btn-xs" onClick={() => { setTaskStatus(k.id, 'pending'); toast({ type: 'info', title: 'Task reopened' }); }}><RotateCcw size={12} /> Reopen</button>}</div>
          ))}
        </div>
      )}
    </Sec>
  );

  const S_documents = (
    <Sec id="documents" title="Documents" icon={<FileText size={15} />} count={docs.length} {...sec('documents')}
      actions={can('documents', 'create') && <button className="btn btn-sm" onClick={() => open({ kind: 'document', ownerType: 'asset', ownerId: a.id })}><Plus size={14} /> Upload</button>}>
      {docs.length === 0 ? <Empty small icon={<FileText size={18} />} title="Add the invoice, policy or warranty card">{can('documents', 'create') && <button className="btn btn-sm btn-primary" onClick={() => open({ kind: 'document', ownerType: 'asset', ownerId: a.id, category: 'Purchase invoice' })}><Plus size={14} /> Upload</button>}</Empty> : (
        <div className="doc-grid">
          {docs.map((d) => {
            const v = d.versions[d.versions.length - 1];
            const exp = d.expiryDate ? daysUntil(d.expiryDate) : undefined;
            return (
              <div key={d.id} className="doc-card" role="button" tabIndex={0} onClick={() => setDocView(d)} onKeyDown={(e) => e.key === 'Enter' && setDocView(d)}>
                <div className="doc-thumb"><FileText size={22} /><span>{v.fileName.split('.').pop()?.toUpperCase()}</span></div>
                <div className="grow" style={{ minWidth: 0 }}>
                  <b className="small ellipsis" style={{ display: 'block' }}>{d.title}</b>
                  <span className="xs muted">{d.category}{d.versions.length > 1 ? ` · v${v.version}` : ''}</span>
                  {exp !== undefined && <span className={cx('xs', exp < 0 ? 'text-danger' : exp <= 30 ? 'text-warning' : 'muted')} style={{ display: 'block' }}>{exp < 0 ? 'Expired' : 'Expires'} {fmtDate(d.expiryDate)}</span>}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </Sec>
  );

  const S_service = (
    <Sec id="service" title="Service & maintenance" icon={<Wrench size={15} />} count={services.length} {...sec('service')}
      actions={can('maintenance', 'create') && <div className="row"><button className="btn btn-sm" onClick={() => open({ kind: 'schedule', assetId: a.id })}><CalendarCheck size={14} /> Schedule</button><button className="btn btn-sm" onClick={() => open({ kind: 'service', assetId: a.id })}><Plus size={14} /> Log service</button></div>}>
      {schedules.length > 0 && (
        <div className="row-wrap" style={{ marginBottom: 12 }}>
          {schedules.map((s) => (
            <div key={s.id} className={cx('sched-chip', daysUntil(s.nextDue) < 0 && 'over', daysUntil(s.nextDue) >= 0 && daysUntil(s.nextDue) <= 7 && 'soon')}>
              <CalendarCheck size={14} />
              <span><b className="small">{s.title}</b><em className="xs">Next {fmtDate(s.nextDue)} · {s.basis === 'date' ? `every ${s.intervalDays} days` : `every ${s.meterInterval?.toLocaleString('en-IN')} ${s.meterUnit}`}</em></span>
              {can('maintenance', 'create') && <button className="btn btn-xs" onClick={() => open({ kind: 'service', assetId: a.id, scheduleId: s.id })}>Done</button>}
              {can('maintenance', 'edit') && <button className="btn btn-ghost btn-xs btn-icon" aria-label="Edit schedule" onClick={() => open({ kind: 'schedule', schedule: s })}><Edit3 size={12} /></button>}
            </div>
          ))}
        </div>
      )}
      {services.length === 0 ? <Empty small icon={<Wrench size={18} />} title="No service history">{can('maintenance', 'create') && <button className="btn btn-sm btn-primary" onClick={() => open({ kind: 'service', assetId: a.id })}><Plus size={14} /> Log service</button>}</Empty> : (
        <div className="table-mini">
          <table className="table compact">
            <thead><tr><th>Date</th><th>Work done</th><th>Provider</th><th>Reading</th><th className="num">Downtime</th><th className="num">Cost</th><th /></tr></thead>
            <tbody>
              {services.slice(0, 6).map((s) => (
                <tr key={s.id}>
                  <td className="nowrap">{fmtDate(s.date)}<span className="cell-sub" style={{ display: 'block' }}>{lbl(s.type)}</span></td>
                  <td className="small" style={{ minWidth: 220 }}>{s.workDone}</td>
                  <td className="small">{s.vendorId ? nameOf.vendor(db, s.vendorId) : s.performedBy ?? 'In-house'}</td>
                  <td className="small nowrap">{s.reading ?? '—'}</td>
                  <td className="num">{s.downtimeHours ? `${s.downtimeHours} h` : '—'}</td>
                  <td className="num">{s.cost ? inr(s.cost) : '—'}</td>
                  <td className="actions"><RowMenu items={[
                    { label: 'Edit', icon: <Edit3 size={14} />, onClick: () => open({ kind: 'service', log: s }), hidden: !can('maintenance', 'edit') },
                    { label: 'Delete', icon: <Trash2 size={14} />, danger: true, onClick: () => confirmDel('Delete service entry?', 'Its linked expense is removed too.', () => { deleteService(s.id); toast({ type: 'success', title: 'Service entry deleted' }); }), hidden: !can('maintenance', 'delete') },
                  ]} /></td>
                </tr>
              ))}
            </tbody>
          </table>
          {services.length > 6 && <Link className="link-btn small" style={{ marginTop: 8 }} to={`/maintenance/log?q=${encodeURIComponent(a.code)}`}>All {services.length} entries</Link>}
        </div>
      )}
    </Sec>
  );

  const lastCal = latestCalibration(db, a.id);
  const S_cal = (
    <Sec id="calibration" title="Calibration" icon={<Gauge size={15} />} count={cals.length} {...sec('calibration')}
      actions={can('maintenance', 'create') && <button className="btn btn-sm" onClick={() => open({ kind: 'calibration', assetId: a.id })}><Plus size={14} /> Record</button>}>
      {lastCal && (
        <div className={cx('cal-hero', daysUntil(lastCal.nextDue) < 0 ? 'over' : daysUntil(lastCal.nextDue) <= 15 ? 'soon' : 'ok')}>
          <Gauge size={18} />
          <span className="grow"><b className="small">Next calibration {fmtDate(lastCal.nextDue)}</b><em className="xs" style={{ display: 'block' }}>Every {sub?.calibrationMonths ?? 12} months · last {lastCal.result} on {fmtDate(lastCal.calibratedOn)}</em></span>
          <Badge tone={daysUntil(lastCal.nextDue) < 0 ? 'danger' : daysUntil(lastCal.nextDue) <= 15 ? 'warning' : 'success'}>{daysUntil(lastCal.nextDue) < 0 ? `Overdue ${-daysUntil(lastCal.nextDue)}d` : `${daysUntil(lastCal.nextDue)} days`}</Badge>
        </div>
      )}
      {cals.length === 0 ? <Empty small icon={<Gauge size={18} />} title="No calibration recorded" /> : (
        <table className="table compact" style={{ marginTop: 10 }}>
          <thead><tr><th>Date</th><th>Certificate</th><th>By</th><th>Result</th><th>Next due</th><th /></tr></thead>
          <tbody>{cals.map((c) => (
            <tr key={c.id}><td>{fmtDate(c.calibratedOn)}</td><td className="mono small">{c.certificateNo}</td><td className="small">{c.performedBy === 'internal' ? 'Internal' : nameOf.vendor(db, c.agencyId)}</td>
              <td><Badge tone={c.result === 'pass' ? 'success' : c.result === 'fail' ? 'danger' : 'info'}>{c.result}</Badge></td><td>{fmtDate(c.nextDue)}</td>
              <td className="actions"><RowMenu items={[{ label: 'Edit', icon: <Edit3 size={14} />, onClick: () => open({ kind: 'calibration', record: c }), hidden: !can('maintenance', 'edit') }, { label: 'Delete', icon: <Trash2 size={14} />, danger: true, onClick: () => confirmDel('Delete calibration record?', c.certificateNo, () => removeRow('calibrations', c.id, 'Calibration', c.certificateNo)), hidden: !can('maintenance', 'delete') }]} /></td></tr>
          ))}</tbody>
        </table>
      )}
    </Sec>
  );

  const S_contacts = (
    <Sec id="contacts" title="Contacts" icon={<Phone size={15} />} count={contacts.length} {...sec('contacts')}
      actions={(can('contacts', 'edit') || can('assets', 'edit')) && <button className="btn btn-sm" onClick={() => open({ kind: 'mapContact', assetId: a.id })}><Plus size={14} /> Map</button>}>
      {contacts.length === 0 ? <Empty small icon={<Phone size={18} />} title="Who repairs this?">{(can('contacts', 'edit') || can('assets', 'edit')) && <button className="btn btn-sm btn-primary" onClick={() => open({ kind: 'mapContact', assetId: a.id })}><Plus size={14} /> Map contact</button>}</Empty> : (
        <div className="contact-grid">
          {contacts.map((m) => {
            const c = db.contacts.find((x) => x.id === m.contactId);
            if (!c) return null;
            return (
              <div key={m.id} className="contact-card">
                <div className="grow" style={{ minWidth: 0 }}>
                  <Badge tone="brand">{m.purpose}</Badge>
                  <b className="small" style={{ display: 'block', marginTop: 6 }}>{c.name}</b>
                  <span className="xs muted">{nameOf.vendor(db, c.vendorId)} · {c.phone}</span>
                </div>
                <div className="row" style={{ gap: 4 }}>
                  <a className="btn btn-sm btn-icon" href={`tel:${c.phone.replace(/\s/g, '')}`} aria-label={`Call ${c.name}`}><Phone size={14} /></a>
                  <a className="btn btn-sm btn-icon" href={`https://wa.me/91${c.phone.replace(/\D/g, '').slice(-10)}`} target="_blank" rel="noreferrer" aria-label={`WhatsApp ${c.name}`}><MessageCircle size={14} /></a>
                  {(can('contacts', 'edit') || can('assets', 'edit')) && <button className="btn btn-ghost btn-sm btn-icon" aria-label="Remove mapping" onClick={() => confirmDel('Remove contact from this asset?', `${c.name} — ${m.purpose}`, () => unmapContact(m.id), 'Remove')}><X size={14} /></button>}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </Sec>
  );

  const S_cost = (
    <Sec id="cost" title="Cost & value" icon={<IndianRupee size={15} />} {...sec('cost')}
      actions={can('assets', 'edit') && <div className="row"><button className="btn btn-sm" onClick={() => open({ kind: 'expense', assetId: a.id })}><Plus size={14} /> Expense</button>{can('finance', 'create') && <button className="btn btn-sm" onClick={() => open({ kind: 'addition', assetId: a.id })}><Plus size={14} /> Addition</button>}</div>}>
      <div className="value-tiles">
        <span><em>Purchase cost</em><b>{inr(a.purchaseCost)}</b></span>
        <span><em>Book value today</em><b>{inr(nbv)}</b></span>
        <span><em>Expenses to date</em><b>{inr(lcc - a.purchaseCost)}</b></span>
        <span><em>Lifecycle cost</em><b>{inr(lcc)}</b></span>
      </div>
      {valueTrend.length > 2 && <TrendChart data={valueTrend} series={[{ key: 'value', label: 'Book value' }]} format={(n) => inr(n, { compact: true })} height={150} />}
      {a.costBreakup && <p className="xs muted" style={{ marginTop: 6 }}>Cost breakup: {a.costBreakup.map((c) => `${lbl(c.component)} ${inr(c.amount)}`).join(' · ')}</p>}
      {additions.length > 0 && <p className="xs muted">Capital additions: {additions.map((x) => `${x.no} ${inr(x.amount)} (${x.status})`).join(' · ')}</p>}
      {expenses.length === 0 ? <Empty small icon={<IndianRupee size={18} />} title="No expenses" /> : (
        <table className="table compact" style={{ marginTop: 10 }}>
          <thead><tr><th>Date</th><th>Type</th><th>Paid to</th><th className="num">Amount</th><th /></tr></thead>
          <tbody>
            {expenses.slice(0, 5).map((e) => (
              <tr key={e.id}><td className="nowrap">{fmtDate(e.date)}</td><td className="small">{lbl(e.type)}{e.notes && <span className="cell-sub" style={{ display: 'block' }}>{e.notes}</span>}</td><td className="small">{nameOf.vendor(db, e.vendorId)}</td><td className="num">{inr(e.amount)}</td>
                <td className="actions">{!e.reference?.startsWith('SRV:') && <RowMenu items={[{ label: 'Edit', icon: <Edit3 size={14} />, onClick: () => open({ kind: 'expense', expense: e }), hidden: !can('assets', 'edit') }, { label: 'Delete', icon: <Trash2 size={14} />, danger: true, onClick: () => confirmDel('Delete expense?', inr(e.amount), () => removeRow('expenses', e.id, 'Expense', `₹${e.amount}`)), hidden: !can('assets', 'edit') }]} />}</td></tr>
            ))}
          </tbody>
        </table>
      )}
    </Sec>
  );

  const S_custody = (
    <Sec id="custody" title="Custody & transfers" icon={<ArrowLeftRight size={15} />} count={transfers.length} {...sec('custody')}
      actions={can('custody', 'create') && !disposed && <div className="row"><button className="btn btn-sm" onClick={() => open({ kind: 'assign', assetId: a.id })}><UserCheck size={14} /> {a.custodianId ? 'Reassign' : 'Assign'}</button><button className="btn btn-sm" onClick={() => open({ kind: 'transfer', assetIds: [a.id] })}><ArrowLeftRight size={14} /> Transfer</button></div>}>
      <div className="grid-2" style={{ marginBottom: 12 }}>
        <div className="mini-card">
          <span className="xs muted">Current custodian</span>
          <b className="small">{a.custodianId ? userWithRole(db, a.custodianId) : custodyLabel(db, a)}</b>
          {acks[0] && a.custodianId && <Badge tone={acks[0].status === 'accepted' ? 'success' : acks[0].status === 'rejected' ? 'danger' : 'warning'}>{acks[0].status === 'pending' ? 'Acknowledgement pending' : `Acknowledged ${fmtDate(acks[0].respondedAt)}`}</Badge>}
        </div>
        <div className="mini-card">
          <span className="xs muted">Check-out</span>
          {activeOut ? <><b className="small">Out with {nameOf.user(db, activeOut.userId)}</b><span className={cx('xs', daysUntil(activeOut.expectedReturn) < 0 ? 'text-danger' : 'muted')}>Due back {fmtDate(activeOut.expectedReturn)}</span></> : <b className="small">Available</b>}
        </div>
      </div>
      {transfers.length === 0 && checkouts.length === 0 ? <Empty small icon={<ArrowLeftRight size={18} />} title="No transfers yet" /> : (
        <table className="table compact">
          <thead><tr><th>Date</th><th>Movement</th><th>Type</th><th>Status</th></tr></thead>
          <tbody>
            {transfers.map((x) => (
              <tr key={x.id}><td className="nowrap">{fmtDate(x.date)}<span className="cell-sub mono" style={{ display: 'block' }}>{x.no}</span></td>
                <td className="small">{x.fromBranchId !== x.toBranchId ? `${nameOf.branch(db, x.fromBranchId)} → ${nameOf.branch(db, x.toBranchId)}` : x.fromLocationId !== x.toLocationId ? `${nameOf.location(db, x.fromLocationId)} → ${nameOf.location(db, x.toLocationId)}` : 'Custody change'}
                  {x.toCustodianId !== x.fromCustodianId && <span className="cell-sub" style={{ display: 'block' }}>Custodian: {nameOf.user(db, x.fromCustodianId)} → {nameOf.user(db, x.toCustodianId)}</span>}{x.reason && <span className="cell-sub" style={{ display: 'block' }}>{x.reason}</span>}</td>
                <td><Badge tone={x.scope === 'inter_unit' ? 'info' : 'neutral'}>{x.scope === 'inter_unit' ? 'Inter-unit' : 'Intra-unit'}</Badge></td>
                <td><Badge tone={x.status === 'completed' ? 'success' : x.status === 'pending' ? 'warning' : 'danger'}>{x.status}</Badge></td></tr>
            ))}
            {checkouts.map((c) => (
              <tr key={c.id}><td className="nowrap">{fmtDate(c.outAt)}</td><td className="small">Checked out to {nameOf.user(db, c.userId)}{c.notes && <span className="cell-sub" style={{ display: 'block' }}>{c.notes}</span>}</td><td><Badge>Check-out</Badge></td>
                <td><Badge tone={c.status === 'out' ? (daysUntil(c.expectedReturn) < 0 ? 'danger' : 'warning') : 'success'}>{c.status === 'out' ? (daysUntil(c.expectedReturn) < 0 ? 'Overdue' : 'Out') : `Returned · ${c.condition?.replace('_', ' ')}`}</Badge></td></tr>
            ))}
          </tbody>
        </table>
      )}
    </Sec>
  );

  const S_scans = (
    <Sec id="scans" title="Location & scan history" icon={<MapPin size={15} />} count={scans.length} {...sec('scans')}>
      <p className="small" style={{ marginBottom: 8 }}><MapPin size={13} style={{ display: 'inline', verticalAlign: -2 }} /> <b>{nameOf.branch(db, a.branchId)}</b> · {nameOf.location(db, a.locationId)}</p>
      {scans.length === 0 ? <Empty small icon={<ScanLine size={18} />} title="Never scanned" /> : scans.slice(0, 6).map((s) => (
        <div key={s.id} className="list-row small"><ScanLine size={14} className="muted" /><div className="meta"><b>{s.locationId ? nameOf.location(db, s.locationId) : nameOf.branch(db, s.branchId)}</b><span>{fmtDateTime(s.at)} · {nameOf.user(db, s.by)}{s.sessionId ? ` · ${db.auditSessions.find((x) => x.id === s.sessionId)?.name}` : ''}</span></div></div>
      ))}
    </Sec>
  );

  const bRows = booksSchedule(db, a, t);
  const iRows = itSchedule(db, a, t);
  const S_dep = (
    <Sec id="depreciation" title="Depreciation" icon={<Calculator size={15} />} {...sec('depreciation')}
      actions={<Segmented label="Book" value={book} onChange={setBook} options={[{ value: 'books', label: 'Books' }, { value: 'it', label: 'Income-Tax' }]} />}>
      <p className="xs muted" style={{ marginBottom: 8 }}>
        {book === 'books' ? `${sub?.booksMethod === 'slm' ? 'Straight line' : 'Written-down value'} · useful life ${sub?.usefulLifeYears} yrs${sub?.booksMethod === 'wdv' ? ` · ${sub.booksRate}%` : ''} · residual ${a.salvagePercent}%` : `Block ${db.itBlocks.find((b) => b.id === sub?.itBlockId)?.code} — ${db.itBlocks.find((b) => b.id === sub?.itBlockId)?.description} · ${db.itBlocks.find((b) => b.id === sub?.itBlockId)?.rate}% WDV · half rate if used < 180 days`}
      </p>
      <div className="table-mini">
        <table className="table compact">
          <thead><tr><th>FY</th><th className="num">Opening</th><th className="num">Additions</th><th className="num">Depreciation</th><th className="num">Closing</th></tr></thead>
          <tbody>
            {(book === 'books' ? bRows : iRows).map((r) => (
              <tr key={r.fy}><td>{r.fy}{'halfRate' in r && r.halfRate ? <Badge tone="info">½ rate</Badge> : null}{r.fy === (book === 'books' ? bRows : iRows).at(-1)?.fy ? <span className="cell-sub"> (to date)</span> : null}</td>
                <td className="num">{inr(r.opening)}</td><td className="num">{r.additions ? inr(r.additions) : '—'}</td><td className="num">{inr(r.depreciation)}</td><td className="num"><b>{inr(r.closing)}</b></td></tr>
            ))}
          </tbody>
        </table>
      </div>
    </Sec>
  );

  const S_approvals = (
    <Sec id="approvals" title="Approvals" icon={<ClipboardCheck size={15} />} count={requests.length} {...sec('approvals')}
      actions={can('requests', 'create') && <button className="btn btn-sm" onClick={() => open({ kind: 'request', assetId: a.id, type: 'repair' })}><Send size={14} /> New request</button>}>
      {requests.length === 0 ? <Empty small icon={<ClipboardCheck size={18} />} title="No requests for this asset" /> : requests.map((r) => (
        <Link key={r.id} to={`/requests/${r.status === 'pending' ? 'inbox' : 'all'}?q=${r.no}`} className="list-row" style={{ color: 'inherit', textDecoration: 'none' }}>
          <div className="meta"><b>{r.no} · {r.title}</b><span>{lbl(r.type)} · {nameOf.user(db, r.requestedBy)} · {fmtDate(r.createdAt)}{r.status === 'pending' ? ` · level ${r.currentLevel}` : ''}</span></div>
          <Badge tone={r.status === 'approved' ? 'success' : r.status === 'rejected' ? 'danger' : r.status === 'pending' ? 'warning' : 'neutral'}>{r.status}</Badge>
        </Link>
      ))}
    </Sec>
  );

  const S_related = (
    <Sec id="related" title="Related assets" icon={<Layers size={15} />} count={children.length + (parent ? 1 : 0)} {...sec('related')}>
      {parent && <div className="list-row"><Link2 size={14} className="muted" /><div className="meta"><b>Installed on / part of</b><span><Link to={`/assets/${parent.id}`}>{parent.code} · {parent.name}</Link></span></div></div>}
      {children.map((c) => <div key={c.id} className="list-row"><Link2 size={14} className="muted" /><div className="meta"><b><Link to={`/assets/${c.id}`}>{c.code} · {c.name}</Link></b><span>Attached component</span></div><AssetStatus statusId={c.statusId} /></div>)}
    </Sec>
  );

  const S_timeline = (
    <Sec id="timeline" title="Timeline" icon={<History size={15} />} count={events.length} {...sec('timeline')}>
      <ol className="timeline">
        {(showAllTimeline ? events : events.slice(0, 10)).map((e) => (
          <li key={e.id} className={`tl-${e.type}`}>
            <span className="tl-dot" />
            <div><b className="small">{e.text}</b>{e.reason && <span className="xs muted" style={{ display: 'block' }}>{e.reason}</span>}<span className="xs muted">{fmtDateTime(e.at)} · {nameOf.user(db, e.by)}</span></div>
          </li>
        ))}
      </ol>
      {events.length > 10 && <button className="link-btn small" onClick={() => setShowAllTimeline(!showAllTimeline)}>{showAllTimeline ? 'Show less' : `Show all ${events.length}`}</button>}
    </Sec>
  );

  const left = [S_details, S_coverage, S_cost].filter(Boolean);
  const right = [S_due, S_tasks, S_timeline];
  const full = [S_documents, show('service') && S_service, show('calibration') && S_cal, S_contacts, S_custody, S_scans, show('depreciation') && S_dep, S_approvals, show('related') && S_related].filter(Boolean);

  return (
    <div className="a360">
      <div className="row no-print" style={{ marginBottom: 10 }}>
        <button className="link-btn small" onClick={() => (window.history.length > 1 ? navigate(-1) : navigate('/assets'))}><ArrowLeft size={14} /> Back</button>
        <span className="xs muted">/ <Link to="/assets">Assets</Link> / <Link to={`/assets?category=${a.categoryId}`}>{cat?.name}</Link> / {a.code}</span>
      </div>

      {a.archived && (
        <div className="alert alert-warning" style={{ marginBottom: 12 }}><Archive size={16} /><span className="grow">This asset is archived — hidden from lists, history kept.</span>{can('assets', 'delete') && <button className="btn btn-sm" onClick={() => { archiveAsset(a.id, false); toast({ type: 'success', title: 'Restored' }); }}><RotateCcw size={14} /> Restore</button>}</div>
      )}

      <header className={cx('a-head card', compactHead && 'compact')}>
        <div className="a-head-main">
          <span className="a-photo" style={{ background: `linear-gradient(135deg, ${a.photoColor ?? 'var(--brand)'}, color-mix(in srgb, ${a.photoColor ?? 'var(--brand)'} 55%, #0F2D3D))`, overflow: 'hidden' }}>{a.photos?.length ? <img src={a.photos[0]} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : <CatIcon name={cat?.icon} size={compactHead ? 20 : 30} />}</span>
          <div className="a-id">
            <div className="row-wrap" style={{ gap: 8 }}>
              <h1>{a.name}</h1>
              <AssetStatus statusId={a.statusId} />
              {a.tags.includes('critical') && <Badge tone="danger">Critical</Badge>}
            </div>
            <span className="small muted">{cat?.name} › {sub?.name} · <span className="mono">{a.code}</span>{a.serialNo ? <> · S/N <span className="mono">{a.serialNo}</span></> : null}</span>
            {!compactHead && (
              <span className="xs muted" style={{ display: 'block', marginTop: 2 }}>
                <MapPin size={11} style={{ display: 'inline', verticalAlign: -1 }} /> {nameOf.branch(db, a.branchId)} · {nameOf.location(db, a.locationId)} · <UserCheck size={11} style={{ display: 'inline', verticalAlign: -1 }} /> {custodyLabel(db, a)}{a.custodianId ? ` · ${nameOf.department(db, a.departmentId)}` : ''}
              </span>
            )}
          </div>
          <button className="a-qr no-print" onClick={() => setQrOpen(true)} aria-label="Show QR code"><Qr value={`${window.location.origin}${import.meta.env.BASE_URL}assets/${a.id}`} size={compactHead ? 40 : 76} label={`QR for ${a.code}`} /></button>
        </div>
        {!compactHead && (
          <div className="a-facts">
            <span><em>Purchase cost</em><b>{inr(a.purchaseCost)}</b></span>
            <span><em>Book value today</em><b>{inr(nbv)}</b></span>
            <span><em>Lifecycle cost</em><b>{inr(lcc)}</b></span>
            <span><em>Insurance</em>{ins ? <b className={coverageState(ins) === 'lapsed' ? 'text-danger' : coverageState(ins) === 'expiring' ? 'text-warning' : 'text-success'}>{coverageState(ins) === 'lapsed' ? 'Lapsed' : `${daysUntil(ins.endDate)} days left`}</b> : <b className="muted">None</b>}</span>
            <span><em>Warranty / AMC</em>{war ? <b className={coverageState(war) === 'lapsed' ? 'text-danger' : coverageState(war) === 'expiring' ? 'text-warning' : 'text-success'}>{coverageState(war) === 'lapsed' ? 'Expired' : `${daysUntil(war.endDate)} days left`}</b> : <b className="muted">None</b>}</span>
            <span><em>Next due</em>{nextDue ? <b title={nextDue.label}>{fmtDate(nextDue.date)}{nextDue.amount ? ` · ${inr(nextDue.amount, { compact: true })}` : ''}</b> : <b className="muted">—</b>}</span>
            <span><em>Open</em><b>{openTasks.length} tasks · {docs.length} docs · {openObs.length} reminders</b></span>
            <span><em>Added by</em><b className="small">{created?.name ?? '—'} · {fmtDate(a.createdAt)}</b>{a.updatedAt && <em>Updated {timeAgo(a.updatedAt)} by {nameOf.user(db, a.updatedBy)}</em>}</span>
          </div>
        )}
      </header>

      {alerts.length > 0 && (
        <div className="alert-strip no-print">
          {alerts.map((al, i) => (
            <button key={i} className={cx('alert-chip', al.tone)} onClick={() => jump(al.section)}><AlertTriangle size={13} /> {al.text}</button>
          ))}
        </div>
      )}

      <div className="quick-bar no-print" role="toolbar" aria-label="Quick actions">
        {quick.filter((q) => q.show).map((q) => <button key={q.label} className="qa" onClick={q.run}>{q.icon}<span>{q.label}</span></button>)}
        {editable && (
          <RowMenu label="More asset actions" items={[
            { label: 'Edit asset', icon: <Edit3 size={14} />, onClick: () => open({ kind: 'asset', asset: a }) },
            { label: 'Copy asset link', icon: <Copy size={14} />, onClick: () => { navigator.clipboard?.writeText(`${window.location.origin}${import.meta.env.BASE_URL}assets/${a.id}`).catch(() => {}); toast({ type: 'success', title: 'Link copied' }); } },
            { label: 'Duplicate as new asset', icon: <Plus size={14} />, onClick: () => open({ kind: 'asset', preset: { ...a, id: '', code: '', serialNo: undefined, custodianId: undefined, name: `${a.name} (copy)` } }), hidden: !can('assets', 'create') },
            { label: 'Archive', icon: <Archive size={14} />, danger: true, divider: true, onClick: () => confirmDel('Archive this asset?', 'It is hidden from lists; documents, history and ledger stay.', () => { archiveAsset(a.id, true); toast({ type: 'success', title: 'Asset archived' }); }, 'Archive'), hidden: !can('assets', 'delete') },
          ]} />
        )}
      </div>

      <div className="sec-bar no-print">
        <nav className="sec-chips" aria-label="Jump to section">
          {SECTIONS.filter((s) => show(s.id)).map((s) => <button key={s.id} onClick={() => jump(s.id)}><s.icon size={13} /> {s.label}</button>)}
        </nav>
        <div className="row" style={{ gap: 6 }}>
          <button className="btn btn-ghost btn-sm" onClick={() => setAll(false)}>Expand all</button>
          <button className="btn btn-ghost btn-sm" onClick={() => setAll(true)}>Collapse all</button>
          <Segmented label="Layout" value={layout} onChange={setLayout} options={[{ value: 'columns', label: <><LayoutGrid size={13} /> Dashboard</> }, { value: 'table', label: <><Table2 size={13} /> Table view</> }]} />
        </div>
      </div>

      {layout === 'columns' ? (
        <>
          <div className="a-cols">
            <div className="stack">{keyed(left)}</div>
            <div className="stack">{keyed(right)}</div>
          </div>
          <div className="stack" style={{ marginTop: 14 }}>{keyed(full)}</div>
        </>
      ) : (
        <div className="stack a-table-view">{keyed([S_details, S_coverage, S_due, S_tasks, ...full, S_cost, S_timeline])}</div>
      )}

      <Modal open={qrOpen} onClose={() => setQrOpen(false)} title={`QR code — ${a.code}`} subtitle="Scan with any phone camera to open this asset’s 360° page." size="sm"
        footer={<><button className="btn" onClick={() => setQrOpen(false)}>Close</button>{can('labels') && <button className="btn btn-primary" onClick={() => navigate(`/labels/print?ids=${a.id}`)}><Printer size={15} /> Print label</button>}</>}>
        <div style={{ display: 'grid', justifyItems: 'center', gap: 10 }}>
          <Qr value={`${window.location.origin}${import.meta.env.BASE_URL}assets/${a.id}`} size={220} />
          <span className="mono small">{a.code}</span>
          <span className="xs muted" style={{ wordBreak: 'break-all', textAlign: 'center' }}>{window.location.origin}/assets/{a.id}</span>
        </div>
      </Modal>

      <DocViewer doc={docView} onClose={() => setDocView(null)} onDelete={(d) => confirmDel('Delete document?', `${d.title} and all its versions will be deleted.`, () => { deleteDoc(d.id); setDocView(null); toast({ type: 'success', title: 'Document deleted' }); })} />

      <ConfirmDialog open={!!confirm} title={confirm?.title ?? ''} message={confirm?.message ?? ''} confirmLabel={confirm?.label} danger={!confirm?.safe}
        onConfirm={() => { try { confirm?.run(); } catch (e) { toast({ type: 'error', title: e instanceof Error ? e.message : 'Could not complete' }); } }} onClose={() => setConfirm(null)} />
    </div>
  );
}

/** Document detail: metadata, versions, share link, new version, delete. Used on 360° and Documents. */
export function DocViewer({ doc, onClose, onDelete }: { doc: Doc | null; onClose: () => void; onDelete: (d: Doc) => void }) {
  const db = useDb();
  const can = useCan();
  const toast = useToast();
  const { open } = useEditors();
  const d = doc ? db.docs.find((x) => x.id === doc.id) ?? doc : null;
  if (!d) return null;
  const v = d.versions[d.versions.length - 1];
  const owner = d.ownerType === 'asset' ? nameOf.asset(db, d.ownerId) : d.ownerType === 'vendor' ? nameOf.vendor(db, d.ownerId) : d.ownerType === 'branch' ? nameOf.branch(db, d.ownerId) : d.ownerType === 'user' ? nameOf.user(db, d.ownerId) : db.compliance.find((c) => c.id === d.ownerId)?.licenceType ?? '—';
  const downloadFile = () => {
    const blob = new Blob([`Mynages demo file\n\n${d.title}\nCategory: ${d.category}\nNumber: ${d.number ?? '—'}\nVersion: v${v.version} (${v.fileName})\n\nIn the product this downloads the stored file.`], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const el = document.createElement('a'); el.href = url; el.download = v.fileName.replace(/\.\w+$/, '') + '.txt'; el.click();
    setTimeout(() => URL.revokeObjectURL(url), 800);
  };
  return (
    <Modal open onClose={onClose} title={d.title} subtitle={`${d.category} · ${owner}`} size="lg"
      footer={<>
        {can('documents', 'delete') && <button className="btn btn-danger-outline" onClick={() => onDelete(d)}><Trash2 size={14} /> Delete</button>}
        <span className="grow" />
        {can('documents', 'edit') && <button className="btn" onClick={() => { onClose(); open({ kind: 'docVersion', doc: d }); }}><RefreshCw size={14} /> New version</button>}
        {can('documents', 'edit') && <button className="btn" onClick={() => { onClose(); open({ kind: 'document', doc: d }); }}><Edit3 size={14} /> Edit</button>}
        {can('documents', 'create') && <button className="btn" onClick={() => {
          const token = Math.random().toString(36).slice(2, 10);
          upsert('shareLinks', { id: uid('sl'), docId: d.id, token, sharedWith: 'Link recipient', allowDownload: true, expiresAt: addDays(today(), 7), createdAt: new Date().toISOString(), createdBy: currentUserId(), revoked: false }, 'Share link', d.title);
          navigator.clipboard?.writeText(`${window.location.origin}${import.meta.env.BASE_URL}s/${token}`).catch(() => {});
          toast({ type: 'success', title: 'Share link created (7 days)', message: 'Copied — manage it in Documents → Shared links' });
        }}><Share2 size={14} /> Share link</button>}
        <button className="btn btn-primary" onClick={downloadFile}><ExternalLink size={14} /> Download</button>
      </>}>
      <div className="doc-view">
        <div className="doc-page" aria-hidden="true">
          <div className="dp-head"><span style={{ background: 'var(--brand)', width: 26, height: 26, borderRadius: 6 }} /><b>{d.issuer ?? 'Document'}</b></div>
          <b style={{ fontSize: '0.95rem' }}>{d.title}</b>
          {[90, 75, 82, 60, 88, 70, 40].map((w, i) => <span key={i} className="dp-line" style={{ width: `${w}%` }} />)}
          <span className="dp-stamp">{d.number ?? v.fileName}</span>
        </div>
        <div className="stack">
          <KV rows={[['Number', d.number], ['Issuer', d.issuer], ['Issue date', fmtDate(d.issueDate)], ['Expiry', d.expiryDate ? <DateCell d={d.expiryDate} warnDays={30} /> : undefined], ['Belongs to', owner], ['Tags', d.tags.join(', ')], ['Added', `${fmtDateTime(d.createdAt)} by ${nameOf.user(db, d.createdBy)}`], ['Notes', d.notes]]} />
          <div>
            <b className="small">Versions</b>
            {[...d.versions].reverse().map((x) => (
              <div key={x.version} className="list-row small"><FileText size={14} className="muted" /><div className="meta"><b>v{x.version} · {x.fileName}</b><span>{fileSize(x.size)} · {fmtDateTime(x.uploadedAt)} · {nameOf.user(db, x.uploadedBy)}</span></div>{x.version === v.version && <Badge tone="brand">Current</Badge>}</div>
            ))}
          </div>
        </div>
      </div>
    </Modal>
  );
}

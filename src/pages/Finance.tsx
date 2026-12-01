import { useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Calculator, CheckCircle2, Lock, LockOpen, Play, Plus, RotateCcw, Save, Undo2 } from 'lucide-react';
import { setDb, useDb } from '../lib/store';
import { scopedAssets, useCan, useCurrentUser } from '../lib/session';
import { postDepreciation, previewDepreciation, reverseDepreciation, saveAddition, setAccountsAmount, setPeriodStatus, upsert, withLog } from '../lib/actions';
import { isDisposed, lifecycleCost, nameOf } from '../lib/compute';
import { booksNbv, itSchedule } from '../lib/depreciation';
import { cx, fmtDate, fmtDateTime, inr, label, sum, today, uid } from '../lib/utils';
import { DataTable } from '../components/ui/DataTable';
import { Badge, Empty, PageHeader, RouteTabs, Segmented, Stat } from '../components/ui/Misc';
import { ConfirmDialog } from '../components/ui/Modal';
import { Field, Input, Select } from '../components/ui/Form';
import { CrudTab } from '../components/CrudTab';
import { useToast } from '../components/ui/Toast';
import { AssetLink, Guard } from '../components/common';
import { useEditors } from '../components/editors/Editors';
import { opt } from '../components/editors/options';
import type { ItBlock, Subcategory } from '../lib/types';
import { RX } from '../lib/rules';

export function FinancePage() {
  const { tab = 'schedule' } = useParams();
  return (
    <Guard module="finance">
      <PageHeader title="Depreciation & Finance" subtitle="Books (Companies Act) and Income-Tax depreciation, capital additions, the fixed assets ledger, monthly runs and period lock." />
      <RouteTabs tabs={[
        { to: '/finance/schedule', label: 'Book value & schedule' }, { to: '/finance/run', label: 'Run depreciation & post' }, { to: '/finance/ledger', label: 'Fixed assets ledger' },
        { to: '/finance/additions', label: 'Capital additions' }, { to: '/finance/periods', label: 'Financial periods & lock' }, { to: '/finance/settings', label: 'Depreciation settings' },
        { to: '/finance/it-blocks', label: 'Income-Tax blocks' }, { to: '/finance/tco', label: 'Total cost of ownership' },
      ]} />
      {tab === 'schedule' && <Schedule />}
      {tab === 'run' && <Run />}
      {tab === 'ledger' && <Ledger />}
      {tab === 'additions' && <Additions />}
      {tab === 'periods' && <Periods />}
      {tab === 'settings' && <Settings />}
      {tab === 'it-blocks' && <Blocks />}
      {tab === 'tco' && <Tco />}
    </Guard>
  );
}

function Schedule() {
  const db = useDb();
  const user = useCurrentUser();
  const [asOf, setAsOf] = useState(today());
  const rows = scopedAssets(db, user).filter((a) => !isDisposed(db, a)).map((a) => {
    const nbv = booksNbv(db, a, asOf);
    const gross = a.purchaseCost + sum(db.additions.filter((x) => x.assetId === a.id && x.status === 'capitalised' && x.putToUseDate <= asOf), (x) => x.amount);
    const it = itSchedule(db, a, asOf).at(-1);
    return { a, gross, acc: gross - nbv, nbv, itWdv: it?.closing ?? a.purchaseCost };
  });
  return (
    <div className="stack">
      <div className="stats">
        <Stat label="Gross block" value={inr(sum(rows, (r) => r.gross), { compact: true })} icon={<Calculator size={19} />} />
        <Stat label="Accumulated depreciation (Books)" value={inr(sum(rows, (r) => r.acc), { compact: true })} icon={<Calculator size={19} />} tone="info" />
        <Stat label="Net block (Books)" value={inr(sum(rows, (r) => r.nbv), { compact: true })} icon={<Calculator size={19} />} />
        <Stat label="WDV as per Income-Tax" value={inr(sum(rows, (r) => r.itWdv), { compact: true })} icon={<Calculator size={19} />} tone="neutral" />
      </div>
      <DataTable rows={rows} rowKey={(r) => r.a.id} exportName={`book-value-${asOf}`} search={(r) => `${r.a.code} ${r.a.name}`}
        toolbar={<Field><Input type="date" value={asOf} max={today()} onChange={(e) => setAsOf(e.target.value || today())} aria-label="As of date" style={{ height: 34 }} /></Field>}
        filters={[{ key: 'c', label: 'Category', options: opt.categories(db), test: (r, v) => r.a.categoryId === v }, { key: 'b', label: 'Branch', options: opt.branches(db), test: (r, v) => r.a.branchId === v }, { key: 'cc', label: 'Cost centre', options: opt.costCentres(db), test: (r, v) => r.a.costCentreId === v }]}
        footer={<tfoot><tr><td colSpan={3}>Total ({rows.length})</td><td className="num">{inr(sum(rows, (r) => r.gross))}</td><td className="num">{inr(sum(rows, (r) => r.acc))}</td><td className="num">{inr(sum(rows, (r) => r.nbv))}</td><td className="num">{inr(sum(rows, (r) => r.itWdv))}</td></tr></tfoot>}
        columns={[
          { key: 'a', header: 'Asset', render: (r) => <AssetLink id={r.a.id} />, sort: (r) => r.a.code, exportValue: (r) => `${r.a.code} ${r.a.name}` },
          { key: 'm', header: 'Method', render: (r) => { const s = db.subcategories.find((x) => x.id === r.a.subcategoryId); return <span className="small">{s?.booksMethod === 'slm' ? `SLM ${s.usefulLifeYears}y` : `WDV ${s?.booksRate}%`}</span>; } },
          { key: 'p', header: 'Put to use', render: (r) => fmtDate(r.a.putToUseDate), sort: (r) => r.a.putToUseDate ?? '', exportValue: (r) => r.a.putToUseDate },
          { key: 'g', header: 'Gross', className: 'num', render: (r) => inr(r.gross), sort: (r) => r.gross, exportValue: (r) => r.gross },
          { key: 'ac', header: 'Acc. dep.', className: 'num', render: (r) => inr(r.acc), sort: (r) => r.acc, exportValue: (r) => r.acc },
          { key: 'n', header: 'NBV (Books)', className: 'num', render: (r) => <b>{inr(r.nbv)}</b>, sort: (r) => r.nbv, exportValue: (r) => r.nbv },
          { key: 'i', header: 'WDV (IT)', className: 'num', render: (r) => inr(r.itWdv), sort: (r) => r.itWdv, exportValue: (r) => r.itWdv },
        ]} />
    </div>
  );
}

function Run() {
  const db = useDb();
  const user = useCurrentUser()!;
  const can = useCan();
  const toast = useToast();
  const open = db.periods.filter((p) => p.status === 'open' && p.start <= today());
  const [periodId, setPeriodId] = useState(open[0]?.id ?? '');
  const [confirm, setConfirm] = useState(false);
  const [rev, setRev] = useState<string | null>(null);
  const ids = scopedAssets(db, user).filter((a) => !isDisposed(db, a)).map((a) => a.id);
  const preview = useMemo(() => (periodId ? previewDepreciation(db, periodId, ids) : []), [db, periodId, ids]);
  const period = db.periods.find((p) => p.id === periodId);
  const runs = db.depRuns.filter((r) => r.book === 'books');
  return (
    <div className="stack">
      <div className="card">
        <div className="card-head"><span className="icon-tile sm"><Play size={15} /></span><h3>Run monthly depreciation (Books)</h3></div>
        <div className="card-body stack">
          {open.length === 0 ? <div className="alert alert-success small"><CheckCircle2 size={15} /> All periods up to today are posted.</div> : (
            <>
              <div className="row-wrap" style={{ alignItems: 'flex-end' }}>
                <Field label="Period"><Select value={periodId} onChange={(e) => setPeriodId(e.target.value)} style={{ width: 220 }}>{open.map((p) => <option key={p.id} value={p.id}>{new Date(p.start).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })} ({p.fy})</option>)}</Select></Field>
                <span className="grow" />
                <div className="stack-sm" style={{ textAlign: 'right' }}><span className="xs muted">Preview total · {preview.length} assets</span><b style={{ fontSize: '1.3rem' }}>{inr(sum(preview, (l) => l.charge))}</b></div>
                {can('finance', 'create') && <button className="btn btn-primary" disabled={!preview.length} onClick={() => setConfirm(true)}><CheckCircle2 size={15} /> Post depreciation</button>}
              </div>
              <div className="table-mini" style={{ maxHeight: 320, overflow: 'auto' }}>
                <table className="table compact">
                  <thead><tr><th>Asset</th><th>Cost centre</th><th>Method</th><th className="num">Charge for {period ? new Date(period.start).toLocaleDateString('en-IN', { month: 'short' }) : ''}</th></tr></thead>
                  <tbody>{preview.map((l) => <tr key={l.asset.id}><td><AssetLink id={l.asset.id} /></td><td className="small">{nameOf.costCentre(db, l.asset.costCentreId)}</td><td className="small">{db.subcategories.find((s) => s.id === l.asset.subcategoryId)?.booksMethod.toUpperCase()}</td><td className="num">{inr(l.charge)}</td></tr>)}</tbody>
                </table>
              </div>
            </>
          )}
        </div>
      </div>
      <div className="card">
        <div className="card-head"><h3>Posted runs & accounts amounts</h3><span className="xs muted">Enter the amount booked in your accounting system to catch mismatches</span></div>
        <div className="card-body stack">
          {runs.length === 0 && <Empty small icon={<Calculator size={18} />} title="No runs posted yet" />}
          {runs.map((r) => {
            const p = db.periods.find((x) => x.id === r.periodId)!;
            return (
              <details key={r.id} className="run-card">
                <summary className="row between">
                  <span><b className="small">{new Date(p.start).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })}</b> <span className="xs muted">· posted {fmtDateTime(r.postedAt)} by {nameOf.user(db, r.postedBy)}</span></span>
                  <span className="row">
                    {r.postings.some((x) => x.accountsAmount !== undefined && x.accountsAmount !== x.amount) && <Badge tone="danger">Mismatch</Badge>}
                    <Badge tone={r.status === 'posted' ? 'success' : 'neutral'}>{r.status}</Badge><b>{inr(r.total)}</b>
                  </span>
                </summary>
                <table className="table compact" style={{ marginTop: 8 }}>
                  <thead><tr><th>Cost centre</th><th className="num">Mynages</th><th>Accounts amount</th><th>Voucher</th><th className="num">Difference</th></tr></thead>
                  <tbody>{r.postings.map((x) => <PostingRow key={x.costCentreId} runId={r.id} p={x} disabled={!can('finance', 'edit') || r.status !== 'posted'} />)}</tbody>
                </table>
                {r.status === 'posted' && can('finance', 'edit') && p.status !== 'locked' && <button className="btn btn-sm" style={{ marginTop: 8 }} onClick={() => setRev(r.id)}><Undo2 size={13} /> Reverse run</button>}
                {p.status === 'locked' && <p className="xs muted" style={{ marginTop: 6 }}><Lock size={11} style={{ display: 'inline' }} /> Period locked</p>}
              </details>
            );
          })}
        </div>
      </div>
      <ConfirmDialog open={confirm} danger={false} confirmLabel="Post" title={`Post depreciation for ${period ? new Date(period.start).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' }) : ''}?`}
        message={`${preview.length} ledger entries totalling ${inr(sum(preview, (l) => l.charge))} will be posted and the period closed.`}
        onConfirm={() => { try { const r = postDepreciation(periodId, ids); toast({ type: 'success', title: 'Depreciation posted', message: inr(r.total) }); setPeriodId(db.periods.find((p) => p.status === 'open' && p.id !== periodId && p.start <= today())?.id ?? ''); } catch (e) { toast({ type: 'error', title: e instanceof Error ? e.message : 'Could not post' }); } }}
        onClose={() => setConfirm(false)} />
      <ConfirmDialog open={!!rev} title="Reverse this run?" confirmLabel="Reverse" message="Reversal entries are added to the ledger (nothing is edited) and the period re-opens."
        onConfirm={() => { try { if (rev) reverseDepreciation(rev); toast({ type: 'success', title: 'Run reversed' }); } catch (e) { toast({ type: 'error', title: e instanceof Error ? e.message : 'Could not reverse' }); } }} onClose={() => setRev(null)} />
    </div>
  );
}

function PostingRow({ runId, p, disabled }: { runId: string; p: { costCentreId: string; amount: number; accountsAmount?: number; voucher?: string }; disabled: boolean }) {
  const db = useDb();
  const toast = useToast();
  const [amt, setAmt] = useState(p.accountsAmount?.toString() ?? '');
  const [v, setV] = useState(p.voucher ?? '');
  const diff = p.accountsAmount !== undefined ? p.accountsAmount - p.amount : undefined;
  const dirty = amt !== (p.accountsAmount?.toString() ?? '') || v !== (p.voucher ?? '');
  return (
    <tr>
      <td className="small">{nameOf.costCentre(db, p.costCentreId)}</td>
      <td className="num">{inr(p.amount)}</td>
      <td><Input value={amt} disabled={disabled} inputMode="numeric" maxLength={12} onChange={(e) => setAmt(e.target.value.replace(/[^\d]/g, ''))} style={{ height: 30, width: 130 }} aria-label="Accounts amount" /></td>
      <td><div className="row" style={{ gap: 4 }}><Input value={v} disabled={disabled} maxLength={40} invalid={!!v.trim() && !RX.reference.test(v.trim())} onChange={(e) => setV(e.target.value)} style={{ height: 30, width: 170 }} aria-label="Voucher" />{dirty && !disabled && <button className="btn btn-xs btn-primary" onClick={() => { if (v.trim() && !RX.reference.test(v.trim())) { toast({ type: 'error', title: 'Voucher can use letters, numbers and / - . only' }); return; } setAccountsAmount(runId, p.costCentreId, amt ? Number(amt) : undefined, v.trim()); toast({ type: 'success', title: 'Accounts amount saved' }); }}><Save size={12} /></button>}</div></td>
      <td className={cx('num', diff ? 'text-danger' : '')}>{diff === undefined ? '—' : diff === 0 ? '✓' : inr(diff)}</td>
    </tr>
  );
}

function Ledger() {
  const db = useDb();
  const user = useCurrentUser();
  const ids = new Set(scopedAssets(db, user, true).map((a) => a.id));
  return (
    <DataTable rows={db.ledger.filter((e) => ids.has(e.assetId))} rowKey={(e) => e.id} exportName="fixed-assets-ledger" initialSort={{ key: 'no', dir: 'desc' }} search={(e) => `${e.no} ${nameOf.asset(db, e.assetId)}`}
      filters={[
        { key: 'b', label: 'Book', options: [{ value: 'books', label: 'Books' }, { value: 'income_tax', label: 'Income-Tax' }], test: (e, v) => e.book === v },
        { key: 't', label: 'Entry type', options: ['acquisition', 'addition', 'depreciation', 'transfer_out', 'transfer_in', 'disposal', 'reversal'].map((t) => ({ value: t, label: label(t) })), test: (e, v) => e.type === v },
        { key: 'br', label: 'Branch', options: opt.branches(db), test: (e, v) => e.branchId === v },
        { key: 'bd', label: 'Backdated', options: [{ value: 'y', label: 'Backdated only' }], test: (e) => e.isBackdated },
      ]}
      columns={[
        { key: 'no', header: 'Entry', render: (e) => <span className="mono small">{e.no}</span>, sort: (e) => e.createdAt, exportValue: (e) => e.no },
        { key: 'd', header: 'Effective', render: (e) => <span>{fmtDate(e.date)}{e.isBackdated && <Badge tone="warning">backdated</Badge>}</span>, sort: (e) => e.date, exportValue: (e) => e.date },
        { key: 'a', header: 'Asset', render: (e) => <AssetLink id={e.assetId} />, exportValue: (e) => nameOf.asset(db, e.assetId) },
        { key: 'bk', header: 'Book', render: (e) => <Badge tone={e.book === 'books' ? 'brand' : 'neutral'}>{e.book === 'books' ? 'Books' : 'IT'}</Badge>, exportValue: (e) => e.book },
        { key: 't', header: 'Type', render: (e) => label(e.type), exportValue: (e) => e.type },
        { key: 'br', header: 'Branch · CC', render: (e) => <span className="small">{nameOf.branch(db, e.branchId)}<span className="cell-sub" style={{ display: 'block' }}>{nameOf.costCentre(db, e.costCentreId)}</span></span> },
        { key: 'g', header: 'Gross ±', className: 'num', render: (e) => (e.gross ? inr(e.gross) : '—'), exportValue: (e) => e.gross },
        { key: 'dp', header: 'Depreciation ±', className: 'num', render: (e) => (e.depreciation ? inr(e.depreciation) : '—'), exportValue: (e) => e.depreciation },
        { key: 'c', header: 'Recorded', render: (e) => <span className="small muted">{fmtDateTime(e.createdAt)}</span> },
      ]} />
  );
}

function Additions() {
  const db = useDb();
  const can = useCan();
  const toast = useToast();
  const { open } = useEditors();
  return (
    <DataTable rows={db.additions} rowKey={(a) => a.id} exportName="capital-additions" initialSort={{ key: 'd', dir: 'desc' }} search={(a) => `${a.no} ${a.description} ${nameOf.asset(db, a.assetId)}`}
      toolbar={can('finance', 'create') && <button className="btn btn-primary btn-sm" onClick={() => open({ kind: 'addition' })}><Plus size={14} /> Add capital addition</button>}
      empty={<Empty icon={<Plus size={20} />} title="No capital additions" />}
      columns={[
        { key: 'n', header: 'No.', render: (a) => <span className="mono small">{a.no}</span>, exportValue: (a) => a.no },
        { key: 'a', header: 'Asset', render: (a) => <AssetLink id={a.assetId} />, exportValue: (a) => nameOf.asset(db, a.assetId) },
        { key: 'ds', header: 'Description', render: (a) => <span className="small">{a.description}<span className="cell-sub" style={{ display: 'block' }}>{nameOf.vendor(db, a.vendorId)} · {a.invoiceNo ?? ''}</span></span>, exportValue: (a) => a.description },
        { key: 'd', header: 'Put to use', render: (a) => fmtDate(a.putToUseDate), sort: (a) => a.putToUseDate, exportValue: (a) => a.putToUseDate },
        { key: 'm', header: 'Amount', className: 'num', render: (a) => inr(a.amount), sort: (a) => a.amount, exportValue: (a) => a.amount },
        { key: 's', header: 'Status', render: (a) => <Badge tone={a.status === 'capitalised' ? 'success' : a.status === 'draft' ? 'warning' : 'neutral'}>{a.status}</Badge>, exportValue: (a) => a.status },
        { key: 'x', header: '', className: 'actions', render: (a) => a.status === 'draft' && can('finance', 'edit') && (
          <div className="row" style={{ justifyContent: 'flex-end', gap: 4 }}>
            <button className="btn btn-sm" onClick={() => open({ kind: 'addition', addition: a })}>Edit</button>
            <button className="btn btn-sm btn-primary" onClick={() => { try { saveAddition(a, true); toast({ type: 'success', title: `${a.no} capitalised`, message: 'Posted to the ledger' }); } catch (e) { toast({ type: 'error', title: e instanceof Error ? e.message : 'Failed' }); } }}>Capitalise</button>
          </div>
        ) },
      ]} />
  );
}

function Periods() {
  const db = useDb();
  const can = useCan();
  const toast = useToast();
  return (
    <DataTable rows={db.periods} rowKey={(p) => p.id} pageSize={12}
      columns={[
        { key: 'p', header: 'Period', render: (p) => <b className="small">{new Date(p.start).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })}</b> },
        { key: 'fy', header: 'FY', render: (p) => p.fy },
        { key: 'r', header: 'Range', render: (p) => <span className="small">{fmtDate(p.start)} – {fmtDate(p.end)}</span> },
        { key: 'run', header: 'Depreciation', render: (p) => { const r = db.depRuns.find((x) => x.periodId === p.id && x.status === 'posted'); return r ? <span className="small">{inr(r.total)}</span> : <span className="muted small">Not posted</span>; } },
        { key: 's', header: 'Status', render: (p) => <Badge tone={p.status === 'locked' ? 'neutral' : p.status === 'closed' ? 'info' : 'success'} icon={p.status === 'locked' ? <Lock size={10} /> : undefined}>{p.status}</Badge> },
        { key: 'l', header: 'Locked', render: (p) => <span className="small muted">{p.lockedAt ? `${fmtDate(p.lockedAt)} · ${nameOf.user(db, p.lockedBy)}` : '—'}</span> },
        { key: 'x', header: '', className: 'actions', render: (p) => can('finance', 'approve') && (
          p.status === 'locked'
            ? <button className="btn btn-sm" onClick={() => { setPeriodStatus(p.id, db.depRuns.some((r) => r.periodId === p.id && r.status === 'posted') ? 'closed' : 'open'); toast({ type: 'info', title: 'Period unlocked' }); }}><LockOpen size={13} /> Unlock</button>
            : p.status === 'closed' ? <button className="btn btn-sm" onClick={() => { setPeriodStatus(p.id, 'locked'); toast({ type: 'success', title: 'Period locked', message: 'Backdated changes in this period are blocked' }); }}><Lock size={13} /> Lock</button> : null
        ) },
      ]} />
  );
}

function Settings() {
  const db = useDb();
  const can = useCan();
  const toast = useToast();
  const [drafts, setDrafts] = useState<Record<string, Partial<Subcategory>>>({});
  const set = (id: string, p: Partial<Subcategory>) => setDrafts({ ...drafts, [id]: { ...drafts[id], ...p } });
  const dirty = Object.keys(drafts).length > 0;
  return (
    <div className="stack">
      <div className="alert alert-info small"><Calculator size={15} /> Books: straight-line over useful life, or written-down value at a rate. Income-Tax: WDV by block, half rate when put to use for fewer than 180 days in the year. Changes apply from the next run; posted runs are never recalculated.</div>
      <div className="dt">
        <div className="dt-toolbar"><b className="small">Per subcategory</b><span className="grow" />{can('finance', 'edit') && <><button className="btn btn-sm" disabled={!dirty} onClick={() => setDrafts({})}><RotateCcw size={13} /> Discard</button><button className="btn btn-primary btn-sm" disabled={!dirty} onClick={() => { setDb((d) => withLog({ ...d, subcategories: d.subcategories.map((s) => (drafts[s.id] ? { ...s, ...drafts[s.id] } : s)) }, 'updated', 'Depreciation settings', `${Object.keys(drafts).length} subcategories`)); setDrafts({}); toast({ type: 'success', title: 'Depreciation settings saved' }); }}><Save size={13} /> Save changes</button></>}</div>
        <div className="dt-scroll">
          <table className="table compact">
            <thead><tr><th>Category › subcategory</th><th>Books method</th><th>Useful life (yrs)</th><th>WDV rate %</th><th>IT block</th><th className="num">Assets</th></tr></thead>
            <tbody>
              {db.subcategories.map((s) => {
                const v = { ...s, ...drafts[s.id] };
                const dis = !can('finance', 'edit');
                return (
                  <tr key={s.id} className={cx(drafts[s.id] && 'selected')}>
                    <td className="small">{nameOf.category(db, s.categoryId)} › <b>{s.name}</b></td>
                    <td><Select value={v.booksMethod} disabled={dis} onChange={(e) => set(s.id, { booksMethod: e.target.value as 'slm' | 'wdv' })} style={{ height: 30, width: 110 }}><option value="slm">SLM</option><option value="wdv">WDV</option></Select></td>
                    <td><Input value={v.usefulLifeYears} disabled={dis} inputMode="numeric" onChange={(e) => set(s.id, { usefulLifeYears: Math.min(100, Number(e.target.value.replace(/\D/g, '').slice(0, 3)) || 1) })} style={{ height: 30, width: 70 }} /></td>
                    <td><Input value={v.booksRate} disabled={dis || v.booksMethod === 'slm'} inputMode="decimal" onChange={(e) => set(s.id, { booksRate: Math.min(100, Number(e.target.value.replace(/[^\d.]/g, '').slice(0, 6)) || 0) })} style={{ height: 30, width: 80 }} /></td>
                    <td><Select value={v.itBlockId} disabled={dis} onChange={(e) => set(s.id, { itBlockId: e.target.value })} style={{ height: 30, width: 200 }}>{db.itBlocks.map((b) => <option key={b.id} value={b.id}>{b.code} · {b.rate}%</option>)}</Select></td>
                    <td className="num">{db.assets.filter((a) => a.subcategoryId === s.id).length}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

function Blocks() {
  const db = useDb();
  return (
    <CrudTab<ItBlock> collection="itBlocks" entity="IT block" module="finance" rows={db.itBlocks} emptyIcon={<Calculator size={20} />} title={(b) => b.code}
      inUse={(b) => (db.subcategories.some((s) => s.itBlockId === b.id) ? 'Subcategories use this block.' : undefined)}
      columns={[
        { key: 'c', header: 'Code', render: (b) => <span className="mono">{b.code}</span> },
        { key: 'd', header: 'Description', render: (b) => b.description },
        { key: 'r', header: 'WDV rate', className: 'num', render: (b) => `${b.rate}%` },
        { key: 'n', header: 'Subcategories', className: 'num', render: (b) => db.subcategories.filter((s) => s.itBlockId === b.id).length },
      ]}
      fields={[{ key: 'code', label: 'Code', type: 'text', required: true }, { key: 'description', label: 'Description', type: 'text', required: true, full: true }, { key: 'rate', label: 'Rate %', type: 'number', required: true, min: 0 }]}
      defaults={{ rate: 15 }} fromForm={(v, cur) => ({ ...(cur ?? {}), ...v, rate: Number(v.rate), id: cur?.id ?? uid('it') } as ItBlock)} />
  );
}

function Tco() {
  const db = useDb();
  const user = useCurrentUser();
  const [by, setBy] = useState<'asset' | 'category'>('asset');
  const assets = scopedAssets(db, user);
  const rows = assets.map((a) => {
    const ex = db.expenses.filter((e) => e.assetId === a.id);
    const add = sum(db.additions.filter((x) => x.assetId === a.id && x.status === 'capitalised'), (x) => x.amount);
    return { id: a.id, label: a.name, a: a as typeof a | undefined, purchase: a.purchaseCost, additions: add, maint: sum(ex.filter((e) => ['repair', 'service', 'spares'].includes(e.type)), (e) => e.amount), amc: sum(ex.filter((e) => e.type === 'amc'), (e) => e.amount), ins: sum(ex.filter((e) => e.type === 'insurance'), (e) => e.amount), other: sum(ex.filter((e) => !['repair', 'service', 'spares', 'amc', 'insurance'].includes(e.type)), (e) => e.amount) };
  });
  const cats = db.categories.map((c) => {
    const xs = rows.filter((r) => r.a?.categoryId === c.id);
    return { id: c.id, label: c.name, a: undefined, purchase: sum(xs, (r) => r.purchase), additions: sum(xs, (r) => r.additions), maint: sum(xs, (r) => r.maint), amc: sum(xs, (r) => r.amc), ins: sum(xs, (r) => r.ins), other: sum(xs, (r) => r.other) };
  }).filter((r) => r.purchase > 0);
  const data = by === 'asset' ? rows : cats;
  const total = (r: (typeof data)[number]) => r.purchase + r.additions + r.maint + r.amc + r.ins + r.other;
  return (
    <DataTable rows={data} rowKey={(r) => r.id} exportName={`tco-by-${by}`} initialSort={{ key: 't', dir: 'desc' }} search={(r) => r.label}
      toolbar={<Segmented label="Group by" value={by} onChange={setBy} options={[{ value: 'asset', label: 'By asset' }, { value: 'category', label: 'By category' }]} />}
      columns={[
        { key: 'n', header: by === 'asset' ? 'Asset' : 'Category', render: (r) => (r.a ? <AssetLink id={r.a.id} /> : <b className="small">{r.label}</b>), sort: (r) => r.label, exportValue: (r) => r.label },
        { key: 'p', header: 'Purchase', className: 'num', render: (r) => inr(r.purchase), sort: (r) => r.purchase, exportValue: (r) => r.purchase },
        { key: 'ad', header: 'Additions', className: 'num', render: (r) => inr(r.additions), exportValue: (r) => r.additions },
        { key: 'm', header: 'Repair & service', className: 'num', render: (r) => inr(r.maint), sort: (r) => r.maint, exportValue: (r) => r.maint },
        { key: 'amc', header: 'AMC', className: 'num', render: (r) => inr(r.amc), exportValue: (r) => r.amc },
        { key: 'i', header: 'Insurance', className: 'num', render: (r) => inr(r.ins), exportValue: (r) => r.ins },
        { key: 'o', header: 'Other', className: 'num', render: (r) => inr(r.other), exportValue: (r) => r.other },
        { key: 't', header: 'TCO', className: 'num', render: (r) => <b>{inr(total(r))}</b>, sort: total, exportValue: total },
      ]} />
  );
}

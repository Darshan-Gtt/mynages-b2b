import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertTriangle, ArrowRight, BellRing, Boxes, CalendarClock, ClipboardCheck, ClipboardList, Gauge, IndianRupee, Package, ShieldAlert, Wrench, UserCheck, Send, Plus,
} from 'lucide-react';
import { useDb } from '../lib/store';
import { can, scopeLabel, scopedAssetIds, scopedAssets, useCurrentUser } from '../lib/session';
import { coverageState, currentCoverages, grossBlockTrend, latestCalibration, nameOf, obligationState, taskOverdue } from '../lib/compute';
import { booksNbv, grossCost } from '../lib/depreciation';
import { canAct } from '../lib/actions';
import { daysUntil, fmtDate, inr, num, timeAgo, today } from '../lib/utils';
import { Donut, HBars, TrendChart } from '../components/ui/Charts';
import { Avatar, Badge, Empty, PageHeader, Segmented, Stat } from '../components/ui/Misc';
import { AssetCell, AssetStatus, ObligationBadge, TaskStatus } from '../components/common';
import { useEditors } from '../components/editors/Editors';

export function DashboardPage() {
  const db = useDb();
  const user = useCurrentUser()!;
  if (user.role === 'employee') return <EmployeeDashboard />;
  return <CompanyDashboard />;
}

function CompanyDashboard() {
  const db = useDb();
  const user = useCurrentUser()!;
  const navigate = useNavigate();
  const { open } = useEditors();
  const [mode, setMode] = useState<'value' | 'count'>('value');
  const [months, setMonths] = useState<'6' | '12'>('12');
  const assets = scopedAssets(db, user);
  const ids = scopedAssetIds(db, user);
  const live = assets.filter((a) => !/dispos|sold/i.test(db.statuses.find((s) => s.id === a.statusId)?.name ?? ''));
  const t = today();

  const m = useMemo(() => {
    const gross = live.reduce((s, a) => s + grossCost(db, a, t), 0);
    const nbv = live.reduce((s, a) => s + booksNbv(db, a, t), 0);
    const inbox = db.requests.filter((r) => canAct(db, user, r)).length;
    const pendingAll = db.requests.filter((r) => r.status === 'pending' && (!r.assetId || ids.has(r.assetId))).length;
    const maint = db.schedules.filter((s) => s.isActive && ids.has(s.assetId) && daysUntil(s.nextDue) <= 7);
    const maintOver = maint.filter((s) => daysUntil(s.nextDue) < 0).length;
    const obs = db.obligations.filter((o) => o.status === 'open' && (!o.assetId || ids.has(o.assetId)) && (user.scopeType !== 'branch' || !o.branchId || o.branchId === user.scopeId));
    const ren30 = obs.filter((o) => daysUntil(o.dueDate) <= 30);
    const renOver = obs.filter((o) => obligationState(o) === 'overdue').length;
    const tasks = db.tasks.filter((k) => (!k.assetId || ids.has(k.assetId)) && (k.status === 'pending' || k.status === 'in_progress'));
    const tasksOver = tasks.filter(taskOverdue).length;
    const calAssets = live.filter((a) => db.subcategories.find((s) => s.id === a.subcategoryId)?.requiresCalibration);
    const calDue = calAssets.filter((a) => { const c = latestCalibration(db, a.id); return !c || daysUntil(c.nextDue) <= 15; });
    const calOver = calAssets.filter((a) => { const c = latestCalibration(db, a.id); return c && daysUntil(c.nextDue) < 0; }).length;
    const covExp = db.coverages.filter((c) => ids.has(c.assetId) && !c.supersededById && ['expiring', 'lapsed'].includes(coverageState(c)));
    return { gross, nbv, inbox, pendingAll, maint, maintOver, obs, ren30, renOver, tasks, tasksOver, calDue, calOver, covExp };
  }, [db, user, live, ids, t]);

  const byCat = db.categories.map((c) => ({ key: c.id, label: c.name, value: live.filter((a) => a.categoryId === c.id).reduce((s, a) => s + (mode === 'value' ? grossCost(db, a, t) : 1), 0) })).filter((x) => x.value > 0);
  const byBranch = db.branches.map((b) => {
    const xs = live.filter((a) => a.branchId === b.id);
    return { key: b.id, label: b.name, sub: `${xs.length} assets`, value: xs.reduce((s, a) => s + (mode === 'value' ? grossCost(db, a, t) : 1), 0) };
  }).filter((x) => x.sub !== '0 assets');
  const byLocation = db.locations.filter((l) => live.some((a) => a.locationId === l.id)).map((l) => ({ key: l.id, label: l.name, value: live.filter((a) => a.locationId === l.id).reduce((s, a) => s + (mode === 'value' ? grossCost(db, a, t) : 1), 0) })).sort((a, b) => b.value - a.value).slice(0, 8);
  const trend = grossBlockTrend(db, live, Number(months));
  const fmt = (n: number) => (mode === 'value' ? inr(n, { compact: true }) : num(n));
  const hq = user.scopeType === 'all';
  const recent = db.events.filter((e) => ids.has(e.assetId)).sort((a, b) => b.at.localeCompare(a.at)).slice(0, 8);
  const upcoming = [...m.obs].sort((a, b) => a.dueDate.localeCompare(b.dueDate)).slice(0, 7);
  const myInbox = db.requests.filter((r) => canAct(db, user, r)).slice(0, 4);

  if (!db.assets.length) {
    return (
      <>
        <PageHeader title={`Welcome, ${user.name.split(' ')[0]}`} subtitle={`${db.settings.company.name} · ${scopeLabel(db, user)}`} />
        <div className="card card-pad">
          <Empty icon={<Package size={22} />} title="No assets yet">
            <p className="small">Add your first asset — pick a category and fill only what matters. Or import your register from a CSV.</p>
            <div className="row-wrap" style={{ justifyContent: 'center' }}>
              {can(db, user, 'assets', 'create') && <button className="btn btn-primary" onClick={() => open({ kind: 'asset' })}><Plus size={15} /> Add first asset</button>}
              {can(db, user, 'reports') && <Link className="btn" to="/reports/import">Import from CSV</Link>}
              {can(db, user, 'organisation') && <Link className="btn" to="/organisation/users">Invite your team</Link>}
            </div>
          </Empty>
        </div>
      </>
    );
  }

  return (
    <>
      <PageHeader
        title={hq ? 'Company overview' : `${scopeLabel(db, user)} overview`}
        subtitle={`${db.settings.company.name} · ${num(live.length)} active assets in your scope · ${fmtDate(t)}`}
        actions={<Segmented label="Measure" value={mode} onChange={setMode} options={[{ value: 'value', label: 'By value' }, { value: 'count', label: 'By count' }]} />}
      />
      <div className="stats">
        <Stat label="Total assets" value={num(live.length)} sub={assets.length - live.length ? `${assets.length - live.length} disposed / sold not counted (${assets.length} in register)` : 'All in use, storage or repair'} icon={<Package size={19} />} onClick={() => navigate('/assets')} />
        <Stat label="Asset value (gross)" value={inr(m.gross, { compact: true })} sub={`Cost incl. capitalised additions · NBV ${inr(m.nbv, { compact: true })}`} icon={<IndianRupee size={19} />} onClick={() => navigate('/finance/schedule')} />
        <Stat label="Pending approvals" value={m.inbox} sub={`${m.pendingAll} open in scope`} icon={<ClipboardCheck size={19} />} tone={m.inbox ? 'warn' : undefined} onClick={() => navigate('/requests/inbox')} />
        <Stat label="Maintenance due (7 days)" value={m.maint.length} sub={m.maintOver ? `${m.maintOver} overdue` : 'None overdue'} icon={<Wrench size={19} />} tone={m.maintOver ? 'danger' : undefined} onClick={() => navigate('/maintenance/schedules?due=7')} />
        <Stat label="Renewals due (30 days)" value={m.ren30.length} sub={m.renOver ? `${m.renOver} overdue` : 'None overdue'} icon={<CalendarClock size={19} />} tone={m.renOver ? 'danger' : 'warn'} onClick={() => navigate('/renewals?view=due30')} />
        <Stat label="Open tasks" value={m.tasks.length} sub={`${m.tasksOver} overdue`} icon={<ClipboardList size={19} />} tone={m.tasksOver ? 'danger' : undefined} onClick={() => navigate('/tasks/all?status=overdue')} />
        <Stat label="Calibration due (15 days)" value={m.calDue.length} sub={`${m.calOver} overdue`} icon={<Gauge size={19} />} tone={m.calOver ? 'danger' : 'info'} onClick={() => navigate('/maintenance/calibration')} />
        <Stat label="Cover expiring / lapsed" value={m.covExp.length} sub="Insurance, warranty, AMC" icon={<ShieldAlert size={19} />} tone={m.covExp.length ? 'warn' : undefined} onClick={() => navigate('/insurance?state=attention')} />
      </div>

      <div className="dash-grid">
        <section className="card">
          <div className="card-head"><h3>Asset portfolio by category</h3><span className="xs muted">{mode === 'value' ? 'Gross block' : 'Count'} · click to filter</span></div>
          <div className="card-body"><Donut data={byCat} centerLabel={mode === 'value' ? 'Gross block' : 'Assets'} format={fmt} onSelect={(k) => navigate(`/assets?category=${k}`)} /></div>
        </section>
        <section className="card">
          <div className="card-head">
            <h3>Asset value trend</h3>
            <Segmented label="Period" value={months} onChange={setMonths} options={[{ value: '6', label: '6 months' }, { value: '12', label: '12 months' }]} />
          </div>
          <div className="card-body"><TrendChart data={trend} series={[{ key: 'gross', label: 'Gross block' }, { key: 'nbv', label: 'Net book value (Books)' }]} format={(n) => inr(n, { compact: true })} /></div>
        </section>
        <section className="card">
          <div className="card-head"><h3>{hq ? 'Branch-wise' : 'By location'}</h3><span className="xs muted">{mode === 'value' ? 'Gross block' : 'Count'}</span></div>
          <div className="card-body">
            {hq ? <HBars data={byBranch} format={fmt} onSelect={(k) => navigate(`/assets?branch=${k}`)} /> : <HBars data={byLocation} format={fmt} colorIndex={1} />}
          </div>
        </section>
        <section className="card">
          <div className="card-head"><h3>Upcoming renewals</h3><Link to="/renewals" className="small">View all <ArrowRight size={13} style={{ display: 'inline', verticalAlign: -2 }} /></Link></div>
          <div className="card-body" style={{ paddingTop: 4 }}>
            {upcoming.length === 0 && <Empty small icon={<BellRing size={18} />} title="Nothing due" />}
            {upcoming.map((o) => (
              <div key={o.id} className="list-row">
                <span className={`icon-tile sm ${obligationState(o) === 'overdue' ? 'danger' : obligationState(o) === 'due' ? 'warn' : ''}`}><CalendarClock size={15} /></span>
                <div className="meta"><b>{o.title}</b><span>{fmtDate(o.dueDate)}{o.amount ? ` · ${inr(o.amount)}` : ''}</span></div>
                <ObligationBadge o={o} />
              </div>
            ))}
          </div>
        </section>
        <section className="card">
          <div className="card-head"><h3>Needs your approval</h3><Link to="/requests/inbox" className="small">Inbox</Link></div>
          <div className="card-body" style={{ paddingTop: 4 }}>
            {myInbox.length === 0 && <Empty small icon={<ClipboardCheck size={18} />} title="No approvals waiting for you" />}
            {myInbox.map((r) => (
              <Link key={r.id} to="/requests/inbox" className="list-row" style={{ color: 'inherit', textDecoration: 'none' }}>
                <Avatar name={nameOf.user(db, r.requestedBy)} size="sm" />
                <div className="meta"><b>{r.no} · {r.title}</b><span>{nameOf.user(db, r.requestedBy)} · level {r.currentLevel} · {r.estimatedValue ? inr(r.estimatedValue) : ''}</span></div>
                <Badge tone="warning">Pending</Badge>
              </Link>
            ))}
          </div>
        </section>
        <section className="card">
          <div className="card-head"><h3>Recent activity</h3></div>
          <div className="card-body" style={{ paddingTop: 4 }}>
            {recent.map((e) => (
              <Link key={e.id} to={`/assets/${e.assetId}#timeline`} className="list-row" style={{ color: 'inherit', textDecoration: 'none' }}>
                <span className="icon-tile sm neutral"><Boxes size={14} /></span>
                <div className="meta"><b>{e.text}</b><span>{db.assets.find((a) => a.id === e.assetId)?.code} · {nameOf.user(db, e.by)} · {timeAgo(e.at)}</span></div>
              </Link>
            ))}
          </div>
        </section>
      </div>

      {(m.calOver > 0 || m.renOver > 0 || m.tasksOver > 0) && (
        <section className="card" style={{ marginTop: 16 }}>
          <div className="card-head"><span className="icon-tile sm danger"><AlertTriangle size={15} /></span><h3>Needs attention</h3></div>
          <div className="card-body row-wrap">
            {m.renOver > 0 && <Link className="btn btn-sm" to="/renewals?view=overdue">{m.renOver} overdue renewals</Link>}
            {m.tasksOver > 0 && <Link className="btn btn-sm" to="/tasks/all?status=overdue">{m.tasksOver} overdue tasks</Link>}
            {m.calOver > 0 && <Link className="btn btn-sm" to="/maintenance/calibration">{m.calOver} overdue calibrations</Link>}
            {m.maintOver > 0 && <Link className="btn btn-sm" to="/maintenance/schedules?due=7">{m.maintOver} overdue maintenance</Link>}
          </div>
        </section>
      )}
    </>
  );
}

function EmployeeDashboard() {
  const db = useDb();
  const user = useCurrentUser()!;
  const { open } = useEditors();
  const mine = db.assets.filter((a) => a.custodianId === user.id && !a.archived);
  const acks = db.acks.filter((k) => k.userId === user.id && k.status === 'pending');
  const tasks = db.tasks.filter((t) => t.assigneeId === user.id && (t.status === 'pending' || t.status === 'in_progress'));
  const reqs = db.requests.filter((r) => r.requestedBy === user.id).slice(0, 5);
  const outs = db.checkouts.filter((c) => c.userId === user.id && c.status === 'out');
  return (
    <>
      <PageHeader title={`Hello, ${user.name.split(' ')[0]}`} subtitle={`${user.designation} · ${nameOf.department(db, user.departmentId)}, ${nameOf.branch(db, user.branchId)}`}
        actions={<button className="btn btn-primary" onClick={() => open({ kind: 'request' })}><Send size={15} /> Raise a request</button>} />
      {acks.length > 0 && (
        <div className="alert alert-warning" style={{ marginBottom: 16 }}>
          <UserCheck size={17} />
          <span className="grow">You have {acks.length} asset{acks.length > 1 ? 's' : ''} waiting for your custody acknowledgement.</span>
          <Link className="btn btn-sm" to="/custody/acknowledgements">Review now</Link>
        </div>
      )}
      <div className="stats">
        <Stat label="Assets in my custody" value={mine.length} icon={<Package size={19} />} />
        <Stat label="Checked out to me" value={outs.length} sub={outs.some((c) => daysUntil(c.expectedReturn) < 0) ? 'Return overdue' : undefined} icon={<Boxes size={19} />} tone={outs.some((c) => daysUntil(c.expectedReturn) < 0) ? 'danger' : undefined} />
        <Stat label="My open tasks" value={tasks.length} sub={`${tasks.filter(taskOverdue).length} overdue`} icon={<ClipboardList size={19} />} />
        <Stat label="My requests" value={db.requests.filter((r) => r.requestedBy === user.id && r.status === 'pending').length} sub="pending" icon={<Send size={19} />} />
      </div>
      <div className="grid-2">
        <section className="card">
          <div className="card-head"><h3>My assets</h3><Link className="small" to="/assets">View all</Link></div>
          <div className="card-body" style={{ paddingTop: 4 }}>
            {mine.length === 0 && <Empty small icon={<Package size={18} />} title="No assets assigned to you" />}
            {mine.map((a) => <div key={a.id} className="list-row"><AssetCell a={a} /><span className="grow" /><AssetStatus statusId={a.statusId} /></div>)}
          </div>
        </section>
        <section className="card">
          <div className="card-head"><h3>My tasks</h3><Link className="small" to="/tasks">Open tasks</Link></div>
          <div className="card-body" style={{ paddingTop: 4 }}>
            {tasks.length === 0 && <Empty small icon={<ClipboardList size={18} />} title="No open tasks" />}
            {tasks.map((t) => <div key={t.id} className="list-row"><div className="meta"><b>{t.title}</b><span>Due {fmtDate(t.dueDate)}{t.dueTime ? ` ${t.dueTime}` : ''}</span></div><TaskStatus t={t} /></div>)}
          </div>
        </section>
        <section className="card">
          <div className="card-head"><h3>My requests</h3><Link className="small" to="/requests/mine">All</Link></div>
          <div className="card-body" style={{ paddingTop: 4 }}>
            {reqs.length === 0 && <Empty small icon={<Send size={18} />} title="No requests yet" />}
            {reqs.map((r) => <div key={r.id} className="list-row"><div className="meta"><b>{r.no} · {r.title}</b><span>{fmtDate(r.createdAt)}</span></div><Badge tone={r.status === 'approved' ? 'success' : r.status === 'rejected' ? 'danger' : r.status === 'cancelled' ? 'neutral' : 'warning'}>{r.status}</Badge></div>)}
          </div>
        </section>
      </div>
    </>
  );
}

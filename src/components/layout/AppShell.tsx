import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowLeftRight, BarChart3, Bell, Building2, Calculator, CalendarClock, CheckCheck, ChevronDown, ClipboardCheck, ClipboardList, Contact, FileText, FlaskConical,
  LayoutDashboard, LogOut, Menu, Moon, Package, Plus, QrCode, ScrollText, Search, Settings, ShieldCheck, Sun, Truck, UserCog, Wrench, X, type LucideIcon,
} from 'lucide-react';
import { useDb } from '../../lib/store';
import { can, scopeLabel, scopedAssets, signOut, useCurrentUser } from '../../lib/session';
import { markNotifications } from '../../lib/actions';
import { cx, timeAgo } from '../../lib/utils';
import { applyBrand } from '../../lib/branding';
import type { ModuleId } from '../../lib/types';
import { Avatar } from '../ui/Misc';
import { MynagesMark, TenantLogo } from './TenantLogo';
import { useEditors } from '../editors/Editors';
import { DemoPanel } from './DemoPanel';

interface NavItem { to: string; label: string; icon: LucideIcon; module: ModuleId; badge?: number; employeeLabel?: string }

function useNav(): { group?: string; items: NavItem[] }[] {
  const db = useDb();
  const user = useCurrentUser();
  const inbox = db.requests.filter((r) => r.status === 'pending').length;
  const acks = db.acks.filter((k) => k.status === 'pending' && k.userId === user?.id).length;
  const groups: { group?: string; items: NavItem[] }[] = [
    { items: [
      { to: '/', label: 'Dashboard', icon: LayoutDashboard, module: 'dashboard' },
      { to: '/assets', label: 'Assets', employeeLabel: 'My assets', icon: Package, module: 'assets' },
      { to: '/documents', label: 'Documents', icon: FileText, module: 'documents' },
      { to: '/renewals', label: 'Renewals & Reminders', icon: CalendarClock, module: 'renewals' },
      { to: '/tasks', label: 'Tasks', icon: ClipboardList, module: 'tasks' },
      { to: '/contacts', label: 'Contacts', icon: Contact, module: 'contacts' },
    ] },
    { group: 'Operations', items: [
      { to: '/custody', label: 'Asset Custody', icon: ArrowLeftRight, module: 'custody', badge: acks || undefined },
      { to: '/requests', label: 'Requests & Approvals', icon: ClipboardCheck, module: 'requests', badge: user && user.role !== 'employee' ? inbox || undefined : undefined },
      { to: '/maintenance', label: 'Maintenance', icon: Wrench, module: 'maintenance' },
      { to: '/warranties', label: 'Warranties & AMC', icon: ShieldCheck, module: 'warranties' },
      { to: '/insurance', label: 'Insurance', icon: ShieldCheck, module: 'insurance' },
      { to: '/labels', label: 'QR / Barcode & Audit', icon: QrCode, module: 'labels' },
      { to: '/compliance', label: 'Compliance Register', icon: ScrollText, module: 'compliance' },
    ] },
    { group: 'Finance & insight', items: [
      { to: '/finance', label: 'Depreciation & Finance', icon: Calculator, module: 'finance' },
      { to: '/vendors', label: 'Vendors & Procurement', icon: Truck, module: 'vendors' },
      { to: '/reports', label: 'Reports', icon: BarChart3, module: 'reports' },
    ] },
    { group: 'Administration', items: [
      { to: '/organisation', label: 'Organisation & Users', icon: Building2, module: 'organisation' },
      { to: '/settings', label: 'Settings', icon: Settings, module: 'settings' },
      { to: '/account', label: 'Account & Audit', icon: UserCog, module: 'audit' },
    ] },
  ];
  return groups.map((g) => ({ ...g, items: g.items.filter((i) => can(db, user, i.module, 'view')) })).filter((g) => g.items.length);
}

function GlobalSearch() {
  const db = useDb();
  const user = useCurrentUser();
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [hi, setHi] = useState(0);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const h = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const k = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); ref.current?.querySelector('input')?.focus(); } };
    document.addEventListener('mousedown', h);
    document.addEventListener('keydown', k);
    return () => { document.removeEventListener('mousedown', h); document.removeEventListener('keydown', k); };
  }, []);
  const results = useMemo(() => {
    const t = q.trim().toLowerCase();
    if (t.length < 2) return [];
    const out: { label: string; sub: string; to: string; kind: string }[] = [];
    const assets = scopedAssets(db, user, true);
    const ids = new Set(assets.map((a) => a.id));
    for (const a of assets) {
      const hay = [a.code, a.name, a.serialNo, ...a.tags, ...Object.values(a.fields).map(String)].join(' ').toLowerCase();
      if (hay.includes(t)) out.push({ label: `${a.code} · ${a.name}`, sub: `${db.branches.find((b) => b.id === a.branchId)?.name}${a.archived ? ' · archived' : ''}`, to: `/assets/${a.id}`, kind: 'Asset' });
    }
    if (can(db, user, 'documents')) for (const d of db.docs) if ((d.ownerType !== 'asset' || ids.has(d.ownerId)) && [d.title, d.number, ...d.tags].join(' ').toLowerCase().includes(t)) out.push({ label: d.title, sub: d.category, to: d.ownerType === 'asset' ? `/assets/${d.ownerId}#documents` : `/documents?q=${encodeURIComponent(d.title)}`, kind: 'Document' });
    if (can(db, user, 'insurance')) for (const c of db.coverages) if (ids.has(c.assetId) && c.number.toLowerCase().includes(t)) out.push({ label: c.number, sub: `${c.type === 'insurance' ? c.policyType : c.type.toUpperCase()} · ${db.assets.find((a) => a.id === c.assetId)?.name}`, to: `/assets/${c.assetId}#coverage`, kind: 'Coverage' });
    if (can(db, user, 'contacts')) for (const c of db.contacts) if ([c.name, c.phone].join(' ').toLowerCase().includes(t)) out.push({ label: c.name, sub: db.vendors.find((v) => v.id === c.vendorId)?.name ?? c.type, to: `/contacts?q=${encodeURIComponent(c.name)}`, kind: 'Contact' });
    if (can(db, user, 'tasks')) for (const k of db.tasks) if (k.title.toLowerCase().includes(t) && (user?.role !== 'employee' || k.assigneeId === user.id)) out.push({ label: k.title, sub: k.status.replace('_', ' '), to: `/tasks?q=${encodeURIComponent(k.title)}`, kind: 'Task' });
    if (can(db, user, 'organisation')) for (const u of db.users) if ([u.name, u.email, u.employeeCode].join(' ').toLowerCase().includes(t)) out.push({ label: u.name, sub: u.designation, to: `/organisation/users?q=${encodeURIComponent(u.name)}`, kind: 'User' });
    return out.slice(0, 12);
  }, [q, db, user]);
  const go = (to: string) => { navigate(to); setOpen(false); setQ(''); };
  return (
    <div className="gsearch" ref={ref}>
      <Search size={16} />
      <input
        value={q} placeholder="Search assets, serials, policies, documents…  (Ctrl K)" aria-label="Global search"
        onChange={(e) => { setQ(e.target.value); setOpen(true); setHi(0); }} onFocus={() => setOpen(true)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') { e.preventDefault(); setHi((h) => Math.min(results.length - 1, h + 1)); }
          if (e.key === 'ArrowUp') { e.preventDefault(); setHi((h) => Math.max(0, h - 1)); }
          if (e.key === 'Enter' && results[hi]) go(results[hi].to);
          if (e.key === 'Escape') setOpen(false);
        }}
      />
      {open && q.trim().length >= 2 && (
        <div className="gsearch-pop">
          {results.length ? results.map((r, i) => (
            <button key={r.kind + r.to + i} className={cx(i === hi && 'hi')} onMouseEnter={() => setHi(i)} onClick={() => go(r.to)}>
              <span className="badge tone-neutral">{r.kind}</span>
              <span className="grow ellipsis"><b>{r.label}</b><em>{r.sub}</em></span>
            </button>
          )) : <p className="muted small" style={{ padding: 14 }}>No results for “{q}” in what you can access.</p>}
        </div>
      )}
    </div>
  );
}

function Notifications() {
  const db = useDb();
  const user = useCurrentUser()!;
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const h = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, [open]);
  const mine = db.notifications.filter((n) => n.userId === user.id || n.userId === 'all').sort((a, b) => b.at.localeCompare(a.at));
  const unread = mine.filter((n) => !n.read).length;
  return (
    <div className="pop-wrap" ref={ref}>
      <button className="btn btn-ghost btn-icon top-icon" aria-label={`Notifications, ${unread} unread`} onClick={() => setOpen(!open)}>
        <Bell size={19} />
        {unread > 0 && <span className="bubble">{unread > 9 ? '9+' : unread}</span>}
      </button>
      {open && (
        <div className="popover notif-pop">
          <div className="row between" style={{ padding: '12px 14px', borderBottom: '1px solid var(--line-2)' }}>
            <b>Notifications</b>
            <button className="link-btn xs" disabled={!unread} onClick={() => markNotifications('all', user.id)}><CheckCheck size={13} /> Mark all read</button>
          </div>
          <div className="notif-list">
            {mine.length === 0 && <p className="muted small" style={{ padding: 16 }}>You’re all caught up.</p>}
            {mine.slice(0, 30).map((n) => (
              <button key={n.id} className={cx('notif', !n.read && 'unread')} onClick={() => { markNotifications([n.id], user.id); setOpen(false); if (n.link) navigate(n.link); }}>
                <span className={cx('dot', !n.read && 'on')} />
                <span className="grow"><span className="small">{n.text}</span><em className="xs muted">{timeAgo(n.at)}</em></span>
              </button>
            ))}
          </div>
          <Link to="/tasks/notifications" className="notif-all" onClick={() => setOpen(false)}>View all notifications</Link>
        </div>
      )}
    </div>
  );
}

function UserMenu({ onDemo }: { onDemo: () => void }) {
  const db = useDb();
  const user = useCurrentUser()!;
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const h = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, [open]);
  const role = db.roles.find((r) => r.id === user.role);
  const dark = document.documentElement.dataset.theme === 'dark';
  return (
    <div className="pop-wrap" ref={ref}>
      <button className="user-btn" onClick={() => setOpen(!open)} aria-expanded={open}>
        <Avatar name={user.name} />
        <span className="hide-sm" style={{ textAlign: 'left', lineHeight: 1.2 }}><b className="small">{user.name}</b><em className="xs muted" style={{ display: 'block', fontStyle: 'normal' }}>{role?.name} · {scopeLabel(db, user)}</em></span>
        <ChevronDown size={15} className="hide-sm" />
      </button>
      {open && (
        <div className="popover menu-pop">
          <div style={{ padding: '10px 12px' }}><b className="small">{user.email}</b><p className="xs muted">{user.designation}</p></div>
          <hr />
          <Link to="/settings/profile" className="menu-item" onClick={() => setOpen(false)}><UserCog size={15} /> My profile</Link>
          <button className="menu-item" onClick={() => {
            document.documentElement.dataset.theme = dark ? 'light' : 'dark';
            setOpen(false);
          }}>{dark ? <Sun size={15} /> : <Moon size={15} />} {dark ? 'Light' : 'Dark'} mode (this session)</button>
          <button className="menu-item" onClick={() => { setOpen(false); onDemo(); }}><FlaskConical size={15} /> Demo: switch user / data</button>
          <hr />
          <button className="menu-item danger" onClick={() => signOut()}><LogOut size={15} /> Sign out</button>
        </div>
      )}
    </div>
  );
}

function QuickAdd() {
  const db = useDb();
  const user = useCurrentUser();
  const { open } = useEditors();
  const [show, setShow] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!show) return;
    const h = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setShow(false);
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, [show]);
  const items: { label: string; run: () => void; ok: boolean }[] = [
    { label: 'Asset', run: () => open({ kind: 'asset' }), ok: can(db, user, 'assets', 'create') },
    { label: 'Document', run: () => open({ kind: 'document' }), ok: can(db, user, 'documents', 'create') },
    { label: 'Renewal / reminder', run: () => open({ kind: 'obligation' }), ok: can(db, user, 'renewals', 'create') },
    { label: 'Task', run: () => open({ kind: 'task' }), ok: can(db, user, 'tasks', 'create') },
    { label: 'Service log', run: () => open({ kind: 'service' }), ok: can(db, user, 'maintenance', 'create') },
    { label: 'Request', run: () => open({ kind: 'request' }), ok: can(db, user, 'requests', 'create') },
  ].filter((i) => i.ok);
  if (!items.length) return null;
  return (
    <div className="pop-wrap" ref={ref}>
      <button className="btn btn-primary btn-sm" onClick={() => setShow(!show)} aria-expanded={show}><Plus size={16} /> <span className="hide-sm">Add</span></button>
      {show && (
        <div className="popover menu-pop" style={{ minWidth: 190 }}>
          {items.map((i) => <button key={i.label} className="menu-item" onClick={() => { setShow(false); i.run(); }}><Plus size={14} /> {i.label}</button>)}
        </div>
      )}
    </div>
  );
}

export function AppShell() {
  const db = useDb();
  const user = useCurrentUser()!;
  const nav = useNav();
  const loc = useLocation();
  const [mobile, setMobile] = useState(false);
  const [demo, setDemo] = useState(false);
  const brand = db.settings.brandingPublished.tokens;
  useEffect(() => applyBrand(brand), [brand]);
  useEffect(() => setMobile(false), [loc.pathname]);

  const link = (i: NavItem): ReactNode => (
    <NavLink key={i.to} to={i.to} end={i.to === '/'} className={({ isActive }) => cx('side-link', isActive && 'active')}>
      <i.icon size={17} />
      <span className="grow">{user.role === 'employee' && i.employeeLabel ? i.employeeLabel : i.label}</span>
      {i.badge ? <span className="side-badge">{i.badge}</span> : null}
    </NavLink>
  );

  return (
    <div className={cx('app', mobile && 'nav-open')}>
      <aside className="sidebar" aria-label="Main navigation">
        <div className="side-brand">
          <TenantLogo tokens={brand} size={34} onDark />
          <div className="grow" style={{ minWidth: 0 }}>
            <b className="ellipsis" style={{ display: 'block' }}>{brand.displayName}</b>
            <span className="xs" style={{ opacity: 0.7 }}>{db.settings.company.slug}.mynages.com</span>
          </div>
          <button className="btn btn-ghost btn-icon side-close" onClick={() => setMobile(false)} aria-label="Close menu"><X size={18} /></button>
        </div>
        <nav className="side-nav">
          {nav.map((g, gi) => (
            <div key={gi} className="side-group">
              {g.group && <span className="side-group-label">{g.group}</span>}
              {g.items.map(link)}
            </div>
          ))}
        </nav>
        <div className="side-foot">
          <MynagesMark size={18} light />
          <span className="grow">Powered by Mynages</span>
          <button className="side-demo" onClick={() => setDemo(true)} title="Demo controls"><FlaskConical size={13} /> Demo</button>
        </div>
      </aside>
      <div className="scrim" onClick={() => setMobile(false)} />
      <div className="main">
        <header className="topbar">
          <button className="btn btn-ghost btn-icon burger" onClick={() => setMobile(true)} aria-label="Open menu"><Menu size={20} /></button>
          <GlobalSearch />
          <span className="grow" />
          <QuickAdd />
          <Notifications />
          <UserMenu onDemo={() => setDemo(true)} />
        </header>
        <main className="content" id="main">
          <Outlet />
        </main>
      </div>
      <button className="demo-fab no-print" onClick={() => setDemo(true)} title="Demo controls"><FlaskConical size={16} /> <span>Demo</span></button>
      <DemoPanel open={demo} onClose={() => setDemo(false)} />
    </div>
  );
}

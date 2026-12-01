import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowDown, ArrowUp, Bell, Building, Check, Edit3, Eye, Grid3x3, History, Lock, Palette, Plus, RotateCcw, Save, Send, Settings2, ShieldCheck, SlidersHorizontal, ToggleRight, Trash2, Upload, User as UserIcon, CalendarDays, Package, Globe,
} from 'lucide-react';
import { setDb, useDb } from '../lib/store';
import { useCan, useCurrentUser } from '../lib/session';
import { publishBrand, restoreBrand, saveBrandDraft, upsert, withLog } from '../lib/actions';
import { APPROVED_FONTS, THEME_PRESETS, checkBrand, contrast, isHex, previewStyle } from '../lib/branding';
import { cx, fmtDateTime, label, readFileAsDataUrl, uid } from '../lib/utils';
import { Badge, Empty, PageHeader, RouteTabs, Segmented } from '../components/ui/Misc';
import { ConfirmDialog, Drawer } from '../components/ui/Modal';
import { Checkbox, Field, FileDrop, Input, Select, Switch, Textarea, type PickedFile } from '../components/ui/Form';
import { EntityForm, FormDrawer } from '../components/ui/EntityForm';
import { useToast } from '../components/ui/Toast';
import { Guard } from '../components/common';
import { CatIcon } from '../components/Icons';
import { TenantLogo } from '../components/layout/TenantLogo';
import { DataTable } from '../components/ui/DataTable';
import { MODULES, ICONS, INDUSTRY_TEMPLATES, CATEGORIES, SUBCATEGORIES } from '../data/masters';
import type { BrandTokens, Category, FieldDef, FieldType, ReminderPreset, StatusDef, Subcategory } from '../lib/types';

export function SettingsPage() {
  const { tab = 'profile' } = useParams();
  const can = useCan();
  const admin = can('settings', 'edit');
  return (
    <div>
      <PageHeader title="Settings" subtitle="Your profile, workspace configuration, branding and the masters that drive every form." />
      <RouteTabs tabs={[
        { to: '/settings/profile', label: 'My profile' },
        { to: '/settings/workspace', label: 'Workspace', hidden: !admin },
        { to: '/settings/branding', label: 'Branding & appearance', hidden: !admin },
        { to: '/settings/security', label: 'Security', hidden: !admin },
        { to: '/settings/categories', label: 'Categories & field designer', hidden: !admin },
        { to: '/settings/statuses', label: 'Statuses & approvals', hidden: !admin },
        { to: '/settings/reminders', label: 'Reminder presets', hidden: !admin },
        { to: '/settings/templates', label: 'Templates & country pack', hidden: !admin },
        { to: '/settings/modules', label: 'Modules', hidden: !admin },
        { to: '/settings/notifications', label: 'Notifications' },
        { to: '/settings/financial-year', label: 'Financial year', hidden: !can('finance') },
      ]} />
      {tab === 'profile' && <Profile />}
      {tab === 'notifications' && <NotifPrefs />}
      {tab === 'financial-year' && <Guard module="finance"><FinancialYear /></Guard>}
      {!['profile', 'notifications', 'financial-year'].includes(tab) && (
        <Guard module="settings" action="edit">
          {tab === 'workspace' && <Workspace />}
          {tab === 'branding' && <Branding />}
          {tab === 'security' && <Security />}
          {tab === 'categories' && <Categories />}
          {tab === 'statuses' && <Statuses />}
          {tab === 'reminders' && <Reminders />}
          {tab === 'templates' && <Templates />}
          {tab === 'modules' && <Modules />}
        </Guard>
      )}
    </div>
  );
}

function Profile() {
  const db = useDb();
  const user = useCurrentUser()!;
  const toast = useToast();
  return (
    <div className="grid-2" style={{ alignItems: 'start' }}>
      <div className="card card-pad">
        <EntityForm<Record<string, unknown>>
          fields={[
            { key: 'name', label: 'Full name', type: 'text', required: true },
            { key: 'designation', label: 'Designation', type: 'text', required: true },
            { key: 'mobile', label: 'Mobile', type: 'tel', required: true, hint: 'Changing it requires OTP verification of the new number' },
            { key: 'email', label: 'Work email', type: 'email', required: true, disabled: true, hint: 'Your sign-in ID — ask an Admin to change it' },
          ]}
          initial={{ ...user }}
          submitLabel="Save profile"
          onSubmit={(v) => { upsert('users', { ...user, name: String(v.name), designation: String(v.designation), mobile: String(v.mobile) }, 'User', 'profile updated'); toast({ type: 'success', title: 'Profile saved' }); }}
        />
      </div>
      <div className="card card-pad stack-sm">
        <b className="small">Access</b>
        <dl className="kv">
          <dt>Role</dt><dd>{db.roles.find((r) => r.id === user.role)?.name}</dd>
          <dt>Branch</dt><dd>{db.branches.find((b) => b.id === user.branchId)?.name}</dd>
          <dt>Department</dt><dd>{db.departments.find((d) => d.id === user.departmentId)?.name}</dd>
          <dt>Employee code</dt><dd>{user.employeeCode}</dd>
        </dl>
        <b className="small" style={{ marginTop: 8 }}>Signed-in devices</b>
        <div className="list-row small"><Globe size={14} /><div className="meta"><b>This browser</b><span>Active now</span></div><Badge tone="success">Current</Badge></div>
        <div className="list-row small"><Globe size={14} /><div className="meta"><b>Mynages app · Android</b><span>Last active 2 days ago</span></div><button className="btn btn-xs" onClick={() => toast({ type: 'success', title: 'Device signed out' })}>Sign out</button></div>
      </div>
    </div>
  );
}

function Workspace() {
  const db = useDb();
  const toast = useToast();
  const s = db.settings;
  return (
    <div className="card card-pad" style={{ maxWidth: 820 }}>
      <EntityForm<Record<string, unknown>>
        fields={[
          { key: 'name', label: 'Company name', type: 'text', required: true, section: 'Company' },
          { key: 'gstin', label: 'GSTIN', type: 'text', validate: (v) => (v && !/^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(String(v)) ? 'Invalid GSTIN' : undefined) },
          { key: 'slug', label: 'Web address', type: 'text', disabled: true, hint: 'Custom domain can be verified by Mynages Support' },
          { key: 'industry', label: 'Industry', type: 'text', disabled: true },
          { key: 'language', label: 'Language', type: 'select', required: true, section: 'Regional', options: ['English', 'Hindi', 'Marathi'].map((x) => ({ value: x, label: x })), hint: 'Hindi and Marathi interface — planned' },
          { key: 'currency', label: 'Currency', type: 'select', required: true, options: [{ value: 'INR', label: 'INR — Indian rupee' }] },
          { key: 'timeZone', label: 'Time zone', type: 'select', required: true, options: [{ value: 'Asia/Kolkata', label: 'Asia/Kolkata (IST)' }] },
          { key: 'dateFormat', label: 'Date format', type: 'select', required: true, options: ['DD MMM YYYY', 'DD/MM/YYYY', 'YYYY-MM-DD'].map((x) => ({ value: x, label: x })) },
          { key: 'fyStartMonth', label: 'Financial year starts', type: 'select', required: true, options: [{ value: '4', label: 'April' }, { value: '1', label: 'January' }], hint: 'Indian companies use April' },
        ]}
        initial={{ ...s.company, ...s.regional, fyStartMonth: String(s.regional.fyStartMonth) }}
        submitLabel="Save workspace settings"
        onSubmit={(v) => {
          setDb((d) => withLog({ ...d, settings: { ...d.settings, company: { ...d.settings.company, name: String(v.name), gstin: (v.gstin as string) || undefined }, regional: { ...d.settings.regional, language: String(v.language), dateFormat: String(v.dateFormat), fyStartMonth: Number(v.fyStartMonth) } } }, 'updated', 'Workspace settings', String(v.name)));
          toast({ type: 'success', title: 'Workspace settings saved' });
        }}
      />
    </div>
  );
}

function ColorInput({ label: l, value, onChange, hint }: { label: string; value: string; onChange: (v: string) => void; hint?: string }) {
  return (
    <Field label={l} hint={hint} error={isHex(value) ? undefined : 'Use a hex colour like #14B8A6'}>
      <div className="row">
        <input type="color" value={isHex(value) ? (value.length === 4 ? `#${value[1]}${value[1]}${value[2]}${value[2]}${value[3]}${value[3]}` : value) : '#000000'} onChange={(e) => onChange(e.target.value.toUpperCase())} aria-label={l} style={{ width: 42, height: 38, border: 0, padding: 0, background: 'none', cursor: 'pointer' }} />
        <Input value={value} onChange={(e) => onChange(e.target.value.toUpperCase())} invalid={!isHex(value)} />
      </div>
    </Field>
  );
}

function Branding() {
  const db = useDb();
  const user = useCurrentUser()!;
  const toast = useToast();
  const s = db.settings;
  const [t, setT] = useState<BrandTokens>(s.brandingDraft);
  const [view, setView] = useState<'app' | 'login' | 'pdf'>('app');
  const [confirm, setConfirm] = useState<null | 'publish' | 'reset' | number>(null);
  const report = useMemo(() => checkBrand(t), [t]);
  const dirtyDraft = JSON.stringify(t) !== JSON.stringify(s.brandingDraft);
  const differsFromLive = JSON.stringify(t) !== JSON.stringify(s.brandingPublished.tokens);
  const upload = async (k: 'logo' | 'logoDark' | 'icon', f?: PickedFile) => {
    if (!f?.file) { setT({ ...t, [k]: undefined }); return; }
    setT({ ...t, [k]: await readFileAsDataUrl(f.file) });
  };
  const set = (p: Partial<BrandTokens>) => setT({ ...t, ...p });
  const valid = isHex(t.primary) && isHex(t.secondary) && isHex(t.accent) && report.ok && t.displayName.trim().length > 1;
  return (
    <div className="brand-layout">
      <div className="stack">
        <div className="card card-pad stack">
          <div className="row between"><h3><Palette size={16} style={{ display: 'inline', verticalAlign: -3 }} /> Identity</h3><Badge tone={differsFromLive ? 'warning' : 'success'}>{differsFromLive ? 'Unpublished changes' : `Live · v${s.brandingPublished.version}`}</Badge></div>
          <Field label="App display name" required><Input value={t.displayName} onChange={(e) => set({ displayName: e.target.value })} maxLength={40} /></Field>
          <div className="grid-2">
            <Field label="Logo (light background)" hint="PNG / JPG / SVG · 1 MB">{t.logo ? <div className="file-pill"><img src={t.logo} alt="" style={{ height: 26, maxWidth: 120, objectFit: 'contain' }} /><span className="grow" /><button className="btn btn-ghost btn-xs" onClick={() => set({ logo: undefined })}>Remove</button></div> : <FileDrop onChange={(f) => upload('logo', f)} accept=".png,.jpg,.jpeg,.svg" maxMb={1} hint="1 MB max" />}</Field>
            <Field label="Logo (dark sidebar)" optional>{t.logoDark ? <div className="file-pill" style={{ background: 'var(--side)' }}><img src={t.logoDark} alt="" style={{ height: 26, maxWidth: 120, objectFit: 'contain' }} /><span className="grow" /><button className="btn btn-ghost btn-xs" style={{ color: '#fff' }} onClick={() => set({ logoDark: undefined })}>Remove</button></div> : <FileDrop onChange={(f) => upload('logoDark', f)} accept=".png,.jpg,.jpeg,.svg" maxMb={1} hint="Falls back to the light logo" />}</Field>
          </div>
          <Field label="Square icon / favicon" optional>{t.icon ? <div className="file-pill"><img src={t.icon} alt="" style={{ height: 26, width: 26, objectFit: 'contain' }} /><span className="grow" /><button className="btn btn-ghost btn-xs" onClick={() => set({ icon: undefined })}>Remove</button></div> : <FileDrop onChange={(f) => upload('icon', f)} accept=".png,.svg" maxMb={1} hint="Square PNG or SVG" />}</Field>
        </div>
        <div className="card card-pad stack">
          <h3>Theme</h3>
          <Field label="Start from a preset"><div className="row-wrap">{THEME_PRESETS.map((p) => <button key={p.code} type="button" className="swatch" title={`${p.name}${p.industry ? ` (${p.industry})` : ''}`} aria-pressed={t.primary === p.primary && t.secondary === p.secondary} style={{ background: `linear-gradient(135deg, ${p.primary} 50%, ${p.secondary} 50%)` }} onClick={() => set({ primary: p.primary, secondary: p.secondary, accent: p.accent })} />)}</div></Field>
          <div className="grid-3">
            <ColorInput label="Primary" value={t.primary} onChange={(v) => set({ primary: v })} hint={`White text ${contrast(isHex(t.primary) ? t.primary : '#000', '#FFFFFF').toFixed(1)}:1`} />
            <ColorInput label="Sidebar (secondary)" value={t.secondary} onChange={(v) => set({ secondary: v })} />
            <ColorInput label="Accent" value={t.accent} onChange={(v) => set({ accent: v })} />
          </div>
          <div className="grid-3">
            <Field label="Mode"><Segmented label="Theme mode" value={t.mode} onChange={(v) => set({ mode: v })} options={[{ value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' }, { value: 'auto', label: 'Auto' }]} /></Field>
            <Field label="Font"><Select value={t.font} onChange={(e) => set({ font: e.target.value })}>{APPROVED_FONTS.map((f) => <option key={f}>{f}</option>)}</Select></Field>
            <Field label="Corners"><Segmented label="Corner style" value={t.radius} onChange={(v) => set({ radius: v })} options={[{ value: 'rounded', label: 'Rounded' }, { value: 'sharp', label: 'Sharp' }]} /></Field>
          </div>
          {report.messages.map((m) => <div key={m} className={cx('alert small', report.ok ? 'alert-info' : 'alert-danger')}><Eye size={15} /> {m}</div>)}
          {report.messages.length === 0 && <div className="alert alert-success small"><Check size={15} /> Colours pass WCAG AA contrast.</div>}
        </div>
        <div className="card card-pad stack">
          <h3>Login page, documents & labels</h3>
          <Field label="Login welcome text"><Textarea value={t.loginWelcome} onChange={(e) => set({ loginWelcome: e.target.value })} maxLength={255} /></Field>
          <Field label="PDF / report footer"><Input value={t.pdfFooter} onChange={(e) => set({ pdfFooter: e.target.value })} maxLength={200} /></Field>
          <Field label="Email footer"><Input value={t.emailFooter} onChange={(e) => set({ emailFooter: e.target.value })} maxLength={200} /></Field>
        </div>
        <div className="card card-pad row-wrap" style={{ position: 'sticky', bottom: 12, zIndex: 5, boxShadow: 'var(--sh-md)' }}>
          <button className="btn" disabled={!dirtyDraft} onClick={() => { saveBrandDraft(t); toast({ type: 'success', title: 'Draft saved', message: 'Not visible to users until published' }); }}><Save size={15} /> Save draft</button>
          <button className="btn btn-ghost" onClick={() => setConfirm('reset')}><RotateCcw size={15} /> Reset to default</button>
          <span className="grow" />
          <button className="btn btn-primary" disabled={!valid || !differsFromLive} onClick={() => setConfirm('publish')}><Send size={15} /> Publish</button>
        </div>
      </div>

      <div className="stack brand-side">
        <div className="card card-pad stack">
          <div className="row between"><h3>Live preview</h3><Segmented label="Preview" value={view} onChange={setView} options={[{ value: 'app', label: 'Dashboard' }, { value: 'login', label: 'Login' }, { value: 'pdf', label: 'PDF' }]} /></div>
          <div style={previewStyle(t)} data-theme={t.mode === 'dark' ? 'dark' : undefined}>
            {view === 'app' && (
              <div className="brand-preview">
                <div className="bp-side">
                  <div className="row" style={{ gap: 6, marginBottom: 8 }}><TenantLogo tokens={t} size={22} onDark /><b className="ellipsis" style={{ fontSize: '0.72rem' }}>{t.displayName}</b></div>
                  {['Dashboard', 'Assets', 'Renewals', 'Maintenance', 'Reports'].map((x, i) => <span key={x} className={cx('bp-link', i === 0 && 'on')}>{x}</span>)}
                </div>
                <div className="bp-main">
                  <b style={{ fontSize: '0.85rem' }}>Company overview</b>
                  <div className="grid-2" style={{ gap: 8 }}><div className="bp-card"><span className="muted">Total assets</span><div style={{ fontWeight: 700 }}>{db.assets.length}</div></div><div className="bp-card"><span className="muted">Renewals due</span><div style={{ fontWeight: 700, color: 'var(--brand-700)' }}>18</div></div></div>
                  <div className="bp-card row between"><span>Car insurance renewal</span><span className="badge" style={{ background: 'var(--accent)', color: 'var(--accent-ink)' }}>Due soon</span></div>
                  <div className="row"><span className="btn btn-primary btn-sm">Add asset</span><span className="btn btn-sm">Export</span></div>
                </div>
              </div>
            )}
            {view === 'login' && (
              <div className="brand-preview" style={{ gridTemplateColumns: '1fr 1fr' }}>
                <div className="bp-side" style={{ background: 'radial-gradient(circle at 90% 10%, color-mix(in srgb, var(--brand) 55%, transparent), transparent 50%), var(--side)', padding: 16, alignContent: 'space-between' }}>
                  <div className="row" style={{ gap: 6 }}><TenantLogo tokens={t} size={26} onDark /><b>{t.displayName}</b></div>
                  <p style={{ fontSize: '0.7rem', opacity: 0.85 }}>{t.loginWelcome}</p>
                </div>
                <div className="bp-main" style={{ alignContent: 'center' }}><b>Sign in</b><span className="input" style={{ display: 'flex', alignItems: 'center', fontSize: '0.7rem', color: 'var(--ink-3)' }}>you@company.com</span><span className="btn btn-primary btn-sm">Send OTP</span></div>
              </div>
            )}
            {view === 'pdf' && (
              <div className="print-page" style={{ padding: 16, fontSize: 10 }}>
                <div className="pp-head"><div className="row"><TenantLogo tokens={t} size={26} /><b>{t.displayName}</b></div><span className="xs">Asset 360° summary</span></div>
                {[80, 60, 90, 70].map((w, i) => <div key={i} className="dp-line" style={{ width: `${w}%`, margin: '8px 0' }} />)}
                <div className="pp-foot"><span>{t.pdfFooter}</span></div>
              </div>
            )}
          </div>
        </div>
        <div className="card">
          <div className="card-head"><span className="icon-tile sm"><History size={15} /></span><h3>Published versions</h3></div>
          <div className="card-body" style={{ paddingTop: 4 }}>
            <div className="list-row"><div className="meta"><b>v{s.brandingPublished.version} · live</b><span>{fmtDateTime(s.brandingPublished.publishedAt)} · {db.users.find((u) => u.id === s.brandingPublished.publishedBy)?.name ?? 'System'}</span></div><span className="dot" style={{ background: s.brandingPublished.tokens.primary, width: 16, height: 16 }} /></div>
            {s.brandingHistory.map((h) => (
              <div key={h.version} className="list-row"><div className="meta"><b>v{h.version}</b><span>{fmtDateTime(h.publishedAt)} · {db.users.find((u) => u.id === h.publishedBy)?.name ?? 'System'}</span></div><span className="dot" style={{ background: h.tokens.primary, width: 16, height: 16 }} /><button className="btn btn-xs" onClick={() => setConfirm(h.version)}>Restore</button></div>
            ))}
            {!s.brandingHistory.length && <p className="xs muted">Earlier versions appear here after you publish.</p>}
          </div>
        </div>
      </div>
      <ConfirmDialog open={confirm !== null} danger={false}
        title={confirm === 'publish' ? 'Publish branding?' : confirm === 'reset' ? 'Reset to Mynages default?' : `Restore version ${confirm}?`}
        message={confirm === 'publish' ? 'Everyone in the company sees the new logo, colours and font on their next page load — including the login page, PDFs and labels.' : confirm === 'reset' ? 'The editor is filled with the Mynages default theme. Nothing changes for users until you publish.' : 'This publishes that version again as a new version.'}
        confirmLabel={confirm === 'publish' ? 'Publish' : confirm === 'reset' ? 'Reset editor' : 'Restore'}
        onConfirm={() => {
          if (confirm === 'publish') { publishBrand(t); toast({ type: 'success', title: 'Branding published', message: 'The whole app now uses your brand' }); }
          else if (confirm === 'reset') { setT({ ...t, primary: '#14B8A6', secondary: '#0F2D3D', accent: '#F4C76B', font: 'Poppins', radius: 'rounded', mode: 'light', logo: undefined, logoDark: undefined, icon: undefined }); }
          else if (typeof confirm === 'number') { restoreBrand(confirm); setT(db.settings.brandingHistory.find((h) => h.version === confirm)!.tokens); toast({ type: 'success', title: `Version ${confirm} restored` }); }
        }} onClose={() => setConfirm(null)} />
    </div>
  );
}

function Security() {
  const db = useDb();
  const toast = useToast();
  const s = db.settings.security;
  const set = (p: Partial<typeof s>) => { setDb((d) => withLog({ ...d, settings: { ...d.settings, security: { ...d.settings.security, ...p } } }, 'updated', 'Security settings', JSON.stringify(p))); toast({ type: 'success', title: 'Security settings saved' }); };
  return (
    <div className="card" style={{ maxWidth: 720 }}>
      <div className="card-body stack">
        <div className="row between"><div><b className="small">Require multi-factor authentication</b><p className="xs muted">Admins and Finance must confirm sign-in with a second OTP.</p></div><Switch label="Require MFA" checked={s.mfaRequired} onChange={(v) => set({ mfaRequired: v })} /></div>
        <div className="row between"><div><b className="small">Session time-out</b><p className="xs muted">Sign users out after inactivity.</p></div>
          <Select value={s.sessionTimeoutMins} onChange={(e) => set({ sessionTimeoutMins: Number(e.target.value) })} style={{ width: 160 }}>{[15, 30, 60, 240, 480].map((m) => <option key={m} value={m}>{m < 60 ? `${m} minutes` : `${m / 60} hour${m > 60 ? 's' : ''}`}</option>)}</Select></div>
        <div className="row between"><div><b className="small">Sign-in methods</b><p className="xs muted">Email or mobile OTP, Google and Apple. Passwords are not used.</p></div><Badge tone="success"><Lock size={11} /> OTP only</Badge></div>
        <div className="row between"><div><b className="small">Support access</b><p className="xs muted">Mynages Support can see your data only with time-limited access granted here.</p></div><button className="btn btn-sm" onClick={() => toast({ type: 'success', title: 'Support access granted for 24 hours', message: 'Logged in the audit log' })}>Grant 24h access</button></div>
      </div>
    </div>
  );
}

const FIELD_TYPES: FieldType[] = ['text', 'number', 'currency', 'date', 'select', 'multiselect', 'boolean', 'textarea'];

function Categories() {
  const db = useDb();
  const toast = useToast();
  const [catId, setCatId] = useState(db.categories[0]?.id);
  const [subId, setSubId] = useState<string | undefined>(db.subcategories.find((s) => s.categoryId === db.categories[0]?.id)?.id);
  const [catEdit, setCatEdit] = useState<Category | 'new' | null>(null);
  const [subEdit, setSubEdit] = useState<Subcategory | 'new' | null>(null);
  const [fieldEdit, setFieldEdit] = useState<FieldDef | 'new' | null>(null);
  const [del, setDel] = useState<null | { kind: 'cat' | 'sub' | 'field'; id: string; name: string }>(null);
  const sub = db.subcategories.find((s) => s.id === subId);
  const subs = db.subcategories.filter((s) => s.categoryId === catId);
  useEffect(() => { if (!subs.some((s) => s.id === subId)) setSubId(subs[0]?.id); }, [catId]); // eslint-disable-line react-hooks/exhaustive-deps
  const saveSub = (s: Subcategory, msg: string) => { setDb((d) => withLog({ ...d, subcategories: d.subcategories.map((x) => (x.id === s.id ? s : x)) }, 'updated', 'Field designer', `${s.name}: ${msg}`)); };
  const move = (i: number, dir: -1 | 1) => {
    if (!sub) return;
    const f = [...sub.fields];
    const j = i + dir;
    if (j < 0 || j >= f.length) return;
    [f[i], f[j]] = [f[j], f[i]];
    saveSub({ ...sub, fields: f }, 'reordered fields');
  };
  const curCat = catEdit && catEdit !== 'new' ? catEdit : undefined;
  const curSub = subEdit && subEdit !== 'new' ? subEdit : undefined;
  const curField = fieldEdit && fieldEdit !== 'new' ? fieldEdit : undefined;
  return (
    <div className="designer">
      <div className="card">
        <div className="card-head"><h3>Categories</h3><button className="btn btn-sm" onClick={() => setCatEdit('new')}><Plus size={14} /> Add</button></div>
        <div className="card-body designer-list">
          {[...db.categories].sort((a, b) => a.sortOrder - b.sortOrder).map((c) => (
            <button key={c.id} className={cx('designer-item', c.id === catId && 'on')} onClick={() => setCatId(c.id)}>
              <span className="icon-tile sm"><CatIcon name={c.icon} size={15} /></span>
              <span className="grow"><b className="small">{c.name}</b><span className="xs muted" style={{ display: 'block' }}>{c.codePrefix}-#### · {db.assets.filter((a) => a.categoryId === c.id).length} assets</span></span>
              <span className="row" style={{ gap: 2 }} onClick={(e) => e.stopPropagation()}>
                <button className="btn btn-ghost btn-xs btn-icon" aria-label={`Edit ${c.name}`} onClick={() => setCatEdit(c)}><Edit3 size={12} /></button>
                <button className="btn btn-ghost btn-xs btn-icon" aria-label={`Delete ${c.name}`} onClick={() => db.assets.some((a) => a.categoryId === c.id) ? toast({ type: 'error', title: 'Category has assets', message: 'Move or delete them first' }) : setDel({ kind: 'cat', id: c.id, name: c.name })}><Trash2 size={12} /></button>
              </span>
            </button>
          ))}
        </div>
      </div>
      <div className="card">
        <div className="card-head"><h3>Subcategories</h3><button className="btn btn-sm" disabled={!catId} onClick={() => setSubEdit('new')}><Plus size={14} /> Add</button></div>
        <div className="card-body designer-list">
          {subs.length === 0 && <Empty small icon={<Grid3x3 size={18} />} title="No subcategories" />}
          {subs.map((s) => (
            <button key={s.id} className={cx('designer-item', s.id === subId && 'on')} onClick={() => setSubId(s.id)}>
              <span className="grow"><b className="small">{s.name}</b><span className="xs muted" style={{ display: 'block' }}>{s.fields.length} fields{s.requiresCalibration ? ` · calibration ${s.calibrationMonths}m` : ''}</span></span>
              <span className="row" style={{ gap: 2 }} onClick={(e) => e.stopPropagation()}>
                <button className="btn btn-ghost btn-xs btn-icon" aria-label={`Edit ${s.name}`} onClick={() => setSubEdit(s)}><Edit3 size={12} /></button>
                <button className="btn btn-ghost btn-xs btn-icon" aria-label={`Delete ${s.name}`} onClick={() => db.assets.some((a) => a.subcategoryId === s.id) ? toast({ type: 'error', title: 'Subcategory has assets' }) : setDel({ kind: 'sub', id: s.id, name: s.name })}><Trash2 size={12} /></button>
              </span>
            </button>
          ))}
        </div>
      </div>
      <div className="card">
        <div className="card-head"><span className="icon-tile sm"><SlidersHorizontal size={15} /></span><h3>Field designer{sub ? ` — ${sub.name}` : ''}</h3>{sub && <button className="btn btn-primary btn-sm" onClick={() => setFieldEdit('new')}><Plus size={14} /> Add field</button>}</div>
        <div className="card-body stack-sm">
          {!sub ? <Empty small icon={<SlidersHorizontal size={18} />} title="Choose a subcategory" /> : (
            <>
              <p className="xs muted">Base fields (name, serial, location, custodian, purchase, cost…) appear on every asset. These fields are added for <b>{sub.name}</b> only — the Add Asset form updates immediately.</p>
              {sub.fields.length === 0 && <Empty small icon={<SlidersHorizontal size={18} />} title="No extra fields" />}
              {sub.fields.map((f, i) => (
                <div key={f.id} className="field-row">
                  <span className="xs muted">{i + 1}</span>
                  <span style={{ minWidth: 0 }}><b className="small">{f.label}</b>{f.required && <span className="text-danger"> *</span>}<span className="xs muted" style={{ display: 'block' }}>{f.key}{f.options ? ` · ${f.options.length} options` : ''}{f.unit ? ` · ${f.unit}` : ''}</span></span>
                  <span className="hide-sm"><Badge>{f.type}</Badge></span>
                  <span className="xs muted hide-sm ellipsis">{f.section}</span>
                  <span className="hide-sm">{f.showInList && <Badge tone="brand">list</Badge>}</span>
                  <span className="row" style={{ gap: 2 }}>
                    <button className="btn btn-ghost btn-xs btn-icon" aria-label="Move up" disabled={i === 0} onClick={() => move(i, -1)}><ArrowUp size={12} /></button>
                    <button className="btn btn-ghost btn-xs btn-icon" aria-label="Move down" disabled={i === sub.fields.length - 1} onClick={() => move(i, 1)}><ArrowDown size={12} /></button>
                    <button className="btn btn-ghost btn-xs btn-icon" aria-label="Edit field" onClick={() => setFieldEdit(f)}><Edit3 size={12} /></button>
                    <button className="btn btn-ghost btn-xs btn-icon" aria-label="Delete field" onClick={() => setDel({ kind: 'field', id: f.id, name: f.label })}><Trash2 size={12} /></button>
                  </span>
                </div>
              ))}
            </>
          )}
        </div>
      </div>

      <FormDrawer<Record<string, unknown>> open={!!catEdit} onClose={() => setCatEdit(null)} title={curCat ? 'Edit category' : 'Add category'}
        fields={[
          { key: 'name', label: 'Name', type: 'text', required: true },
          { key: 'codePrefix', label: 'Asset ID prefix', type: 'text', required: true, hint: 'e.g. IT → IT-0001', validate: (v, f) => (!/^[A-Z]{2,5}$/.test(String(v)) ? '2–5 capital letters' : db.categories.some((c) => c.codePrefix === v && c.id !== f.id) ? 'Prefix already used' : undefined) },
          { key: 'icon', label: 'Icon', type: 'select', required: true, options: ICONS.map((i) => ({ value: i, label: i })) },
          { key: 'sortOrder', label: 'Order', type: 'number', min: 1 },
        ]}
        initial={curCat ? { ...curCat } : { icon: 'package', sortOrder: db.categories.length + 1, codePrefix: '' }}
        before={(v) => <div className="row" style={{ marginBottom: 12 }}><span className="icon-tile"><CatIcon name={String(v.icon)} /></span><span className="small muted">Icon preview</span></div>}
        onSubmit={(v) => { const row = { ...(curCat ?? {}), ...v, codePrefix: String(v.codePrefix).toUpperCase(), sortOrder: Number(v.sortOrder) || 1, id: curCat?.id ?? uid('cat') } as Category; upsert('categories', row, 'Category', row.name); setCatId(row.id); toast({ type: 'success', title: curCat ? 'Category updated' : 'Category added' }); setCatEdit(null); }} />

      <FormDrawer<Record<string, unknown>> open={!!subEdit} onClose={() => setSubEdit(null)} title={curSub ? 'Edit subcategory' : 'Add subcategory'}
        fields={[
          { key: 'name', label: 'Name', type: 'text', required: true, full: true },
          { key: 'usefulLifeYears', label: 'Useful life (years)', type: 'number', required: true, min: 1 },
          { key: 'booksMethod', label: 'Books method', type: 'select', required: true, options: [{ value: 'slm', label: 'Straight line' }, { value: 'wdv', label: 'Written-down value' }] },
          { key: 'booksRate', label: 'WDV rate %', type: 'number', min: 0, showIf: (v) => v.booksMethod === 'wdv' },
          { key: 'itBlockId', label: 'Income-Tax block', type: 'select', required: true, options: db.itBlocks.map((b) => ({ value: b.id, label: `${b.code} · ${b.rate}%` })) },
          { key: 'requiresCalibration', label: 'Calibration', type: 'checkbox', hint: 'Requires periodic calibration' },
          { key: 'calibrationMonths', label: 'Calibration every (months)', type: 'number', min: 1, required: (v) => !!v.requiresCalibration, showIf: (v) => !!v.requiresCalibration },
        ]}
        initial={curSub ? { ...curSub } : { usefulLifeYears: 5, booksMethod: 'slm', booksRate: 0, itBlockId: db.itBlocks[0]?.id, requiresCalibration: false }}
        onSubmit={(v) => {
          const row = { ...(curSub ?? { fields: [] }), ...v, categoryId: curSub?.categoryId ?? catId, usefulLifeYears: Number(v.usefulLifeYears), booksRate: Number(v.booksRate) || 0, calibrationMonths: v.calibrationMonths ? Number(v.calibrationMonths) : undefined, id: curSub?.id ?? uid('sub') } as Subcategory;
          upsert('subcategories', row, 'Subcategory', row.name); setSubId(row.id); toast({ type: 'success', title: curSub ? 'Subcategory updated' : 'Subcategory added', message: 'Now add its fields' }); setSubEdit(null);
        }} />

      <FormDrawer<Record<string, unknown>> open={!!fieldEdit} onClose={() => setFieldEdit(null)} title={curField ? `Edit field — ${curField.label}` : 'Add field'}
        fields={[
          { key: 'label', label: 'Label', type: 'text', required: true, effect: (v) => (curField ? {} : { key: String(v).toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') }) },
          { key: 'key', label: 'Key', type: 'text', required: true, disabled: !!curField, hint: 'Used in exports and imports', validate: (v) => (!/^[a-z][a-z0-9_]*$/.test(String(v)) ? 'lowercase letters, numbers, _' : sub?.fields.some((f) => f.key === v && f.id !== curField?.id) ? 'Key already used' : undefined) },
          { key: 'type', label: 'Type', type: 'select', required: true, options: FIELD_TYPES.map((t) => ({ value: t, label: label(t) })) },
          { key: 'options', label: 'Options (one per line)', type: 'textarea', required: (v) => v.type === 'select' || v.type === 'multiselect', showIf: (v) => v.type === 'select' || v.type === 'multiselect' },
          { key: 'unit', label: 'Unit', type: 'text', placeholder: 'km, kVA, hrs', showIf: (v) => v.type === 'number' },
          { key: 'section', label: 'Section', type: 'text', required: true, placeholder: 'Specifications' },
          { key: 'helpText', label: 'Help text', type: 'text', full: true },
          { key: 'required', label: 'Mandatory', type: 'checkbox', hint: 'Mandatory' },
          { key: 'showInList', label: 'Show in list', type: 'checkbox', hint: 'Show in asset lists' },
          { key: 'searchable', label: 'Searchable', type: 'checkbox', hint: 'Included in global search' },
        ]}
        initial={curField ? { ...curField, options: (curField.options ?? []).join('\n') } : { type: 'text', section: 'Specifications', required: false, label: '', key: '' }}
        onSubmit={(v) => {
          if (!sub) return;
          const f: FieldDef = { id: curField?.id ?? uid('fd'), key: String(v.key), label: String(v.label), type: v.type as FieldType, required: !!v.required, section: String(v.section), unit: (v.unit as string) || undefined, helpText: (v.helpText as string) || undefined, showInList: !!v.showInList, searchable: !!v.searchable, options: v.type === 'select' || v.type === 'multiselect' ? String(v.options ?? '').split('\n').map((x) => x.trim()).filter(Boolean) : undefined };
          saveSub({ ...sub, fields: curField ? sub.fields.map((x) => (x.id === f.id ? f : x)) : [...sub.fields, f] }, `${curField ? 'edited' : 'added'} field ${f.label}`);
          toast({ type: 'success', title: curField ? 'Field updated' : 'Field added', message: `The ${sub.name} form now ${curField ? 'uses' : 'asks for'} “${f.label}”` });
          setFieldEdit(null);
        }} />

      <ConfirmDialog open={!!del} title={`Delete ${del?.kind === 'cat' ? 'category' : del?.kind === 'sub' ? 'subcategory' : 'field'}?`}
        message={del?.kind === 'field' ? `“${del.name}” is removed from the form. Values already saved on assets are kept in exports.` : `${del?.name} will be deleted.`}
        onConfirm={() => {
          if (!del) return;
          if (del.kind === 'cat') setDb((d) => withLog({ ...d, categories: d.categories.filter((c) => c.id !== del.id), subcategories: d.subcategories.filter((s) => s.categoryId !== del.id) }, 'deleted', 'Category', del.name));
          if (del.kind === 'sub') setDb((d) => withLog({ ...d, subcategories: d.subcategories.filter((s) => s.id !== del.id) }, 'deleted', 'Subcategory', del.name));
          if (del.kind === 'field' && sub) saveSub({ ...sub, fields: sub.fields.filter((f) => f.id !== del.id) }, `deleted field ${del.name}`);
          toast({ type: 'success', title: 'Deleted' });
        }} onClose={() => setDel(null)} />
    </div>
  );
}

function Statuses() {
  const db = useDb();
  const toast = useToast();
  const [edit, setEdit] = useState<StatusDef | 'new' | null>(null);
  const [del, setDel] = useState<StatusDef | null>(null);
  const cur = edit && edit !== 'new' ? edit : undefined;
  return (
    <div className="stack">
      <div className="card card-pad row between">
        <div><b className="small">Approval for sensitive status changes</b><p className="xs muted">When on, Editors changing an asset to Lost, Disposed or Sold raise a request instead (Owner/Admin apply directly).</p></div>
        <Switch label="Status change approval" checked={db.settings.statusChangeApproval} onChange={(v) => { setDb((d) => withLog({ ...d, settings: { ...d.settings, statusChangeApproval: v } }, 'updated', 'Status approvals', String(v))); toast({ type: 'success', title: v ? 'Approvals on' : 'Approvals off' }); }} />
      </div>
      <DataTable rows={db.statuses} rowKey={(s) => s.id} onRowClick={(s) => setEdit(s)}
        toolbar={<button className="btn btn-primary btn-sm" onClick={() => setEdit('new')}><Plus size={14} /> Add status</button>}
        columns={[
          { key: 'n', header: 'Status', render: (s) => <Badge tone={s.tone}>{s.name}</Badge> },
          { key: 'r', header: 'Reasons', render: (s) => <span className="small">{s.reasons.join(', ')}</span> },
          { key: 'a', header: 'Needs approval', render: (s) => (s.needsApproval ? <Badge tone="warning"><ToggleRight size={11} /> Yes</Badge> : '—') },
          { key: 'u', header: 'Assets', className: 'num', render: (s) => db.assets.filter((a) => a.statusId === s.id).length },
          { key: 'x', header: '', className: 'actions', render: (s) => !s.isSystem && <button className="btn btn-ghost btn-sm btn-icon" aria-label="Delete status" onClick={(e) => { e.stopPropagation(); if (db.assets.some((a) => a.statusId === s.id)) toast({ type: 'error', title: 'Status in use' }); else setDel(s); }}><Trash2 size={14} /></button> },
        ]} />
      <FormDrawer<Record<string, unknown>> open={!!edit} onClose={() => setEdit(null)} title={cur ? `Edit ${cur.name}` : 'Add status'}
        fields={[
          { key: 'name', label: 'Name', type: 'text', required: true, disabled: !!cur?.isSystem },
          { key: 'tone', label: 'Colour', type: 'select', required: true, options: ['success', 'info', 'warning', 'danger', 'neutral'].map((t) => ({ value: t, label: label(t) })) },
          { key: 'reasons', label: 'Reasons (one per line)', type: 'textarea', required: true },
          { key: 'needsApproval', label: 'Approval', type: 'checkbox', hint: 'Changing to this status needs approval' },
        ]}
        initial={cur ? { ...cur, reasons: cur.reasons.join('\n') } : { tone: 'neutral', reasons: '' }}
        onSubmit={(v) => { const row = { ...(cur ?? {}), ...v, reasons: String(v.reasons).split('\n').map((x) => x.trim()).filter(Boolean), needsApproval: !!v.needsApproval, id: cur?.id ?? uid('st') } as StatusDef; upsert('statuses', row, 'Status', row.name); toast({ type: 'success', title: 'Status saved' }); setEdit(null); }} />
      <ConfirmDialog open={!!del} title="Delete status?" message={del?.name ?? ''} onConfirm={() => { if (del) setDb((d) => withLog({ ...d, statuses: d.statuses.filter((s) => s.id !== del.id) }, 'deleted', 'Status', del.name)); }} onClose={() => setDel(null)} />
    </div>
  );
}

function Reminders() {
  const db = useDb();
  const toast = useToast();
  const [edit, setEdit] = useState<ReminderPreset | 'new' | null>(null);
  const cur = edit && edit !== 'new' ? edit : undefined;
  const UNITS: Record<string, number> = { minutes: 1, hours: 60, days: 1440, weeks: 10080, months: 43200 };
  return (
    <>
      <DataTable rows={[...db.reminderPresets].sort((a, b) => a.minutesBefore - b.minutesBefore)} rowKey={(p) => p.id} onRowClick={(p) => setEdit(p)}
        toolbar={<button className="btn btn-primary btn-sm" onClick={() => setEdit('new')}><Plus size={14} /> Add custom preset</button>}
        columns={[
          { key: 'l', header: 'Preset', render: (p) => <b className="small">{p.label}</b> },
          { key: 'm', header: 'Before event', render: (p) => <span className="small">{p.minutesBefore === 0 ? 'At time' : p.minutesBefore >= 1440 ? `${p.minutesBefore / 1440} day(s)` : p.minutesBefore >= 60 ? `${p.minutesBefore / 60} hour(s)` : `${p.minutesBefore} min`}</span> },
          { key: 'u', header: 'Used on', className: 'num', render: (p) => db.obligations.filter((o) => o.reminders.includes(p.id)).length + db.tasks.filter((t) => t.reminders.includes(p.id)).length },
          { key: 'd', header: 'Default', render: (p) => (p.isDefault ? <Badge tone="brand">Default</Badge> : '') },
          { key: 'x', header: '', className: 'actions', render: (p) => <button className="btn btn-ghost btn-sm btn-icon" aria-label="Delete preset" onClick={(e) => { e.stopPropagation(); if (db.obligations.some((o) => o.reminders.includes(p.id)) || db.tasks.some((t) => t.reminders.includes(p.id))) toast({ type: 'error', title: 'Preset in use', message: 'Remove it from renewals and tasks first' }); else setDb((d) => withLog({ ...d, reminderPresets: d.reminderPresets.filter((x) => x.id !== p.id) }, 'deleted', 'Reminder preset', p.label)); }}><Trash2 size={14} /></button> },
        ]} />
      <FormDrawer<Record<string, unknown>> open={!!edit} onClose={() => setEdit(null)} title={cur ? 'Edit preset' : 'Custom reminder preset'}
        fields={[
          { key: 'n', label: 'Number', type: 'number', required: true, min: 0 },
          { key: 'unit', label: 'Unit', type: 'select', required: true, options: Object.keys(UNITS).map((u) => ({ value: u, label: u })) },
          { key: 'label', label: 'Label', type: 'text', required: true, full: true, placeholder: 'e.g. 2 months before at 10:00 AM' },
          { key: 'isDefault', label: 'Default', type: 'checkbox', hint: 'Default for new items' },
        ]}
        initial={cur ? { n: cur.minutesBefore >= 1440 ? cur.minutesBefore / 1440 : cur.minutesBefore, unit: cur.minutesBefore >= 1440 ? 'days' : 'minutes', label: cur.label, isDefault: cur.isDefault } : { n: 2, unit: 'months', label: '2 months before at 9:00 AM' }}
        onSubmit={(v) => { const row: ReminderPreset = { id: cur?.id ?? uid('rp'), label: String(v.label), minutesBefore: Number(v.n) * UNITS[String(v.unit)], isDefault: !!v.isDefault }; upsert('reminderPresets', row, 'Reminder preset', row.label); toast({ type: 'success', title: 'Preset saved' }); setEdit(null); }} />
    </>
  );
}

function Templates() {
  const db = useDb();
  const toast = useToast();
  const [confirm, setConfirm] = useState(false);
  const missingCats = CATEGORIES.filter((c) => !db.categories.some((x) => x.id === c.id));
  const missingSubs = SUBCATEGORIES.filter((s) => !db.subcategories.some((x) => x.id === s.id));
  return (
    <div className="grid-2" style={{ alignItems: 'start' }}>
      <div className="card card-pad stack">
        <div className="row"><span className="icon-tile"><Package size={18} /></span><div><b>India country pack · {db.settings.company.industry} template</b><p className="xs muted">Applied at sign-up: categories, fields, document categories, reminder presets, IT blocks and statuses.</p></div></div>
        <dl className="kv"><dt>Categories</dt><dd>{db.categories.length}</dd><dt>Subcategories</dt><dd>{db.subcategories.length}</dd><dt>IT blocks</dt><dd>{db.itBlocks.length}</dd><dt>Reminder presets</dt><dd>{db.reminderPresets.length}</dd><dt>Modules pre-ticked</dt><dd>{(INDUSTRY_TEMPLATES[db.settings.company.industry] ?? INDUSTRY_TEMPLATES.Default).length}</dd></dl>
        <div className={cx('alert small', missingCats.length + missingSubs.length ? 'alert-info' : 'alert-success')}>
          {missingCats.length + missingSubs.length ? `${missingCats.length} categories and ${missingSubs.length} subcategories from the latest package are not in your workspace.` : 'Your workspace has everything from the latest package version.'}
        </div>
        <button className="btn" disabled={!missingCats.length && !missingSubs.length} onClick={() => setConfirm(true)}><Upload size={15} /> Add missing items from package</button>
        <p className="xs muted">Package updates only add new items; anything you customised is never overwritten.</p>
      </div>
      <ConfirmDialog open={confirm} danger={false} confirmLabel="Add" title="Add missing package items?" message={`${missingCats.length} categories and ${missingSubs.length} subcategories will be added.`}
        onConfirm={() => { setDb((d) => withLog({ ...d, categories: [...d.categories, ...missingCats], subcategories: [...d.subcategories, ...missingSubs] }, 'applied', 'Category package', `${missingCats.length + missingSubs.length} items`)); toast({ type: 'success', title: 'Package items added' }); }} onClose={() => setConfirm(false)} />
    </div>
  );
}

function Modules() {
  const db = useDb();
  const toast = useToast();
  return (
    <div className="card" style={{ maxWidth: 820 }}>
      <div className="card-body stack-sm">
        {MODULES.map((m) => (
          <div key={m.id} className="row between list-row">
            <div><b className="small">{m.label}</b>{!m.toggle && <span className="xs muted"> · always on</span>}</div>
            <Switch label={m.label} disabled={!m.toggle} checked={!m.toggle || db.settings.modules[m.id] !== false} onChange={(v) => { setDb((d) => withLog({ ...d, settings: { ...d.settings, modules: { ...d.settings.modules, [m.id]: v } } }, v ? 'enabled' : 'disabled', 'Module', m.label)); toast({ type: 'success', title: `${m.label} ${v ? 'turned on' : 'turned off'}`, message: v ? undefined : 'Its menu is hidden; data is kept' }); }} />
          </div>
        ))}
      </div>
    </div>
  );
}

function NotifPrefs() {
  const db = useDb();
  const toast = useToast();
  const p = db.settings.notificationPrefs;
  const set = (k: string, ch: 'inApp' | 'email', v: boolean) => { setDb((d) => ({ ...d, settings: { ...d.settings, notificationPrefs: { ...d.settings.notificationPrefs, [k]: { ...d.settings.notificationPrefs[k], [ch]: v } } } })); toast({ type: 'success', title: 'Preference saved' }); };
  return (
    <div className="card" style={{ maxWidth: 720 }}>
      <table className="table">
        <thead><tr><th>Notification</th><th>In-app</th><th>Email</th></tr></thead>
        <tbody>
          {Object.entries(p).map(([k, v]) => (
            <tr key={k}><td><b className="small"><Bell size={13} style={{ display: 'inline', verticalAlign: -2 }} /> {label(k)}s</b></td><td><Switch label={`${k} in-app`} checked={v.inApp} onChange={(x) => set(k, 'inApp', x)} /></td><td><Switch label={`${k} email`} checked={v.email} onChange={(x) => set(k, 'email', x)} /></td></tr>
          ))}
        </tbody>
      </table>
      <div className="card-foot xs muted">WhatsApp and daily digest — planned (P1). Quiet hours are respected for email.</div>
    </div>
  );
}

function FinancialYear() {
  const db = useDb();
  const toast = useToast();
  return (
    <div className="card card-pad stack" style={{ maxWidth: 720 }}>
      <dl className="kv"><dt>Financial year</dt><dd>April – March</dd><dt>Current FY</dt><dd>{db.periods[0]?.fy}</dd><dt>Locked periods</dt><dd>{db.periods.filter((p) => p.status === 'locked').length} of 12</dd></dl>
      <Field label="Backdated entry threshold (days)" hint="Ledger entries dated earlier than this are flagged in the Backdated report">
        <Input value={db.settings.backdateThresholdDays} inputMode="numeric" onChange={(e) => { const n = Number(e.target.value.replace(/\D/g, '')) || 0; setDb((d) => ({ ...d, settings: { ...d.settings, backdateThresholdDays: n } })); }} onBlur={() => toast({ type: 'success', title: 'Threshold saved' })} style={{ width: 120 }} />
      </Field>
      <Field label="Books depreciation convention" hint="Changing it recalculates every book value. Already-posted depreciation runs are not changed — differences show in the Mismatch report.">
        <Select value={db.settings.depConvention ?? 'monthly'} onChange={(e) => { const v = e.target.value as 'monthly' | 'daily'; setDb((d) => ({ ...d, settings: { ...d.settings, depConvention: v } })); toast({ type: 'success', title: 'Depreciation convention saved', message: v === 'daily' ? 'Pro-rata by days in use (Schedule II)' : 'A started month counts in full' }); }} style={{ maxWidth: 420 }}>
          <option value="monthly">Monthly — a started month counts in full</option>
          <option value="daily">Daily pro-rata — by days in use (Companies Act Schedule II)</option>
        </Select>
      </Field>
      <Field label="Asset ID format" hint="Applies to new assets. Existing IDs and printed labels never change.">
        <div className="row-wrap" style={{ gap: 8 }}>
          <Select value={db.settings.assetCode?.pattern ?? 'category'} onChange={(e) => { const pattern = e.target.value as 'category' | 'org_branch_category'; setDb((d) => ({ ...d, settings: { ...d.settings, assetCode: { ...d.settings.assetCode, pattern } } })); toast({ type: 'success', title: 'Asset ID format saved' }); }} style={{ maxWidth: 420 }}>
            <option value="category">Category + number — e.g. {db.categories[0]?.codePrefix ?? 'IT'}-0001</option>
            <option value="org_branch_category">Organisation + branch + category + number — e.g. {db.settings.assetCode?.orgCode ?? 'XX'}{db.branches[0]?.code ?? 'BR'}{db.categories[0]?.codePrefix ?? 'CT'}0001</option>
          </Select>
          {db.settings.assetCode?.pattern === 'org_branch_category' && <Input aria-label="Organisation code" value={db.settings.assetCode.orgCode ?? ''} maxLength={4} placeholder="Org code" style={{ width: 110 }} onChange={(e) => { const orgCode = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''); setDb((d) => ({ ...d, settings: { ...d.settings, assetCode: { pattern: 'org_branch_category', orgCode } } })); }} />}
        </div>
      </Field>
      <Link className="btn" to="/finance/periods" style={{ justifySelf: 'start' }}><CalendarDays size={15} /> Manage periods & lock</Link>
    </div>
  );
}


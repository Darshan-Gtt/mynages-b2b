import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, ArrowRight, Check, Rocket } from 'lucide-react';
import { Field, FileDrop, Input, Select, SubmitButton, type PickedFile } from '../components/ui/Form';
import { useToast } from '../components/ui/Toast';
import { TenantLogo, MynagesMark } from '../components/layout/TenantLogo';
import { setDb, useDb } from '../lib/store';
import { useCurrentUser } from '../lib/session';
import { withLog } from '../lib/actions';
import { APPROVED_FONTS, THEME_PRESETS, checkBrand, previewStyle, isHex } from '../lib/branding';
import { MODULES, INDUSTRY_TEMPLATES } from '../data/masters';
import { cx, readFileAsDataUrl, sleep, uid } from '../lib/utils';
import type { BrandTokens, Branch } from '../lib/types';
import { checkValue } from '../lib/rules';

const MODULE_DESC: Record<string, string> = {
  documents: 'Invoices, policies, certificates per asset', renewals: 'Renewals, taxes, subscriptions with reminders', tasks: 'Assign and track work',
  contacts: 'Vendors and service contacts mapped to assets', custody: 'Assign to employees, check-out, transfers', requests: 'Multi-level approval workflows',
  maintenance: 'Schedules, service log, calibration', warranties: 'Warranties and AMC contracts', insurance: 'Policies linked to assets', labels: 'QR labels, scanning, physical audits',
  compliance: 'Licences and inspections', finance: 'Books & Income-Tax depreciation, ledger', vendors: 'Vendors and purchase records', reports: '22 audit-ready reports and exports',
};

/** First-run onboarding for the Owner (PRD §17.2): modules → first branch → branding. */
export function OnboardingPage() {
  const db = useDb();
  const user = useCurrentUser()!;
  const toast = useToast();
  const [step, setStep] = useState(0);
  const preset = INDUSTRY_TEMPLATES[db.settings.company.industry] ?? INDUSTRY_TEMPLATES.Default;
  const [mods, setMods] = useState<string[]>(preset);
  const [branch, setBranch] = useState({ name: 'Head Office', code: 'HO', type: 'head_office' as Branch['type'], city: db.settings.company.city, address: '', state: 'Maharashtra', pin: '' });
  const [bErr, setBErr] = useState<Record<string, string | undefined>>({});
  const industryPreset = THEME_PRESETS.find((p) => p.industry === db.settings.company.industry) ?? THEME_PRESETS[0];
  const [brand, setBrand] = useState<BrandTokens>({ ...db.settings.brandingDraft, primary: industryPreset.primary, secondary: industryPreset.secondary, accent: industryPreset.accent });
  const [logo, setLogo] = useState<PickedFile>();
  const [loading, setLoading] = useState(false);
  const report = useMemo(() => checkBrand(brand), [brand]);

  const next = () => {
    if (step === 1) {
      const chk = (key: string, label: string, val: string, req: boolean) => (!val.trim() ? (req ? `${label} is required` : undefined) : checkValue(key, label, 'text', val.trim()));
      const e = { name: chk('name', 'Branch name', branch.name, true), code: chk('code', 'Code', branch.code, true), city: chk('city', 'City', branch.city, true), pin: chk('pin', 'PIN', branch.pin, false), address: chk('address', 'Address', branch.address, false), state: chk('state', 'State', branch.state, false) };
      setBErr(e);
      if (Object.values(e).some(Boolean)) return;
    }
    setStep(step + 1);
  };

  const finish = async () => {
    if (!isHex(brand.primary) || !isHex(brand.secondary)) { toast({ type: 'error', title: 'Enter valid hex colours' }); return; }
    if (brand.displayName.trim().length < 2) { toast({ type: 'error', title: 'Enter a display name (at least 2 characters)' }); return; }
    setLoading(true);
    let logoUrl = brand.logo;
    if (logo?.file) logoUrl = await readFileAsDataUrl(logo.file);
    await sleep(900);
    const bId = uid('b');
    const tokens = { ...brand, logo: logoUrl };
    setDb((d) => withLog({
      ...d,
      branches: [{ id: bId, code: branch.code.trim().toUpperCase(), name: branch.name.trim(), type: branch.type, address: branch.address, city: branch.city, state: branch.state, pin: branch.pin, managerId: user.id, isActive: true }],
      locations: [{ id: uid('l'), branchId: bId, name: 'Main building', kind: 'building', isActive: true }, { id: uid('l'), branchId: bId, name: 'Store room', kind: 'store', isActive: true }],
      users: d.users.map((u) => (u.id === user.id ? { ...u, branchId: bId } : u)),
      settings: {
        ...d.settings, onboardingCompleted: true,
        modules: Object.fromEntries(MODULES.filter((m) => m.toggle).map((m) => [m.id, mods.includes(m.id)])),
        brandingDraft: tokens, brandingPublished: { version: 2, tokens, publishedAt: new Date().toISOString(), publishedBy: user.id }, brandingHistory: [d.settings.brandingPublished],
      },
    }, 'completed onboarding', 'Workspace', `${mods.length} modules, branch ${branch.name}`), );
    setLoading(false);
    toast({ type: 'success', title: 'Your workspace is ready', message: 'Start by adding your first asset' });
  };

  const steps = ['Modules', 'First branch', 'Branding'];
  return (
    <div className="onb">
      <div className="onb-inner">
        <div className="row between">
          <div className="row"><MynagesMark size={30} /><div><b>Set up {db.settings.company.name}</b><p className="xs muted">{db.settings.company.slug}.mynages.com · {db.settings.company.industry}</p></div></div>
          <span className="badge tone-brand">Owner setup</span>
        </div>
        <div className="steps">
          {steps.map((s, i) => (
            <span key={s} style={{ display: 'contents' }}>
              <span className={cx('s', i === step && 'on', i < step && 'done')}><i>{i < step ? <Check size={13} /> : i + 1}</i>{s}</span>
              {i < steps.length - 1 && <span className="ln" />}
            </span>
          ))}
        </div>

        <div className="card card-pad stack">
          {step === 0 && (
            <>
              <div><h2>Which modules do you need?</h2><p className="muted small">Pre-ticked for <b>{db.settings.company.industry}</b>. You can switch modules on or off later in Settings.</p></div>
              <div className="module-grid">
                {MODULES.filter((m) => m.toggle).map((m) => (
                  <button key={m.id} type="button" className="module-card" aria-pressed={mods.includes(m.id)} onClick={() => setMods(mods.includes(m.id) ? mods.filter((x) => x !== m.id) : [...mods, m.id])}>
                    <span className="tick"><Check size={13} /></span>
                    <span><b className="small">{m.label}</b><span className="xs muted" style={{ display: 'block' }}>{MODULE_DESC[m.id]}</span></span>
                  </button>
                ))}
              </div>
              <p className="xs muted">Always on: Dashboard, Assets, Organisation & Users, Settings.</p>
            </>
          )}
          {step === 1 && (
            <>
              <div><h2>Your first branch</h2><p className="muted small">Head office, plant, warehouse or store. Add more branches, locations and departments later.</p></div>
              <div className="form-grid">
                <Field label="Branch name" required error={bErr.name}><Input value={branch.name} maxLength={80} invalid={!!bErr.name} onChange={(e) => setBranch({ ...branch, name: e.target.value })} /></Field>
                <Field label="Code" required error={bErr.code} hint="Used in reports, e.g. PUN-HQ"><Input value={branch.code} maxLength={24} invalid={!!bErr.code} onChange={(e) => setBranch({ ...branch, code: e.target.value.replace(/[^A-Za-z0-9/_-]/g, '').toUpperCase() })} /></Field>
                <Field label="Type"><Select value={branch.type} onChange={(e) => setBranch({ ...branch, type: e.target.value as Branch['type'] })}>{['head_office', 'hospital', 'office', 'plant', 'warehouse', 'store', 'lab'].map((t) => <option key={t} value={t}>{t.replace('_', ' ')}</option>)}</Select></Field>
                <Field label="City" required error={bErr.city}><Input value={branch.city} maxLength={50} invalid={!!bErr.city} onChange={(e) => setBranch({ ...branch, city: e.target.value })} /></Field>
                <Field label="Address" className="full" error={bErr.address}><Input value={branch.address} maxLength={200} invalid={!!bErr.address} onChange={(e) => setBranch({ ...branch, address: e.target.value })} /></Field>
                <Field label="State" error={bErr.state}><Input value={branch.state} maxLength={50} invalid={!!bErr.state} onChange={(e) => setBranch({ ...branch, state: e.target.value })} /></Field>
                <Field label="PIN code" error={bErr.pin}><Input value={branch.pin} inputMode="numeric" maxLength={6} invalid={!!bErr.pin} onChange={(e) => setBranch({ ...branch, pin: e.target.value.replace(/\D/g, '') })} /></Field>
              </div>
              <div className="alert alert-info small">Currency INR · Time zone Asia/Kolkata · Financial year April–March. Change these in Settings → Workspace.</div>
            </>
          )}
          {step === 2 && (
            <>
              <div><h2>Make it yours</h2><p className="muted small">Your logo and colour appear on the login page, every screen, PDFs and QR labels.</p></div>
              <div className="grid-2" style={{ alignItems: 'start' }}>
                <div className="stack">
                  <Field label="Logo" hint="PNG, JPG or SVG up to 1 MB"><FileDrop value={logo} onChange={setLogo} accept=".png,.jpg,.jpeg,.svg" maxMb={1} hint="PNG, JPG or SVG · up to 1 MB" /></Field>
                  <Field label="Theme preset">
                    <div className="row-wrap">
                      {THEME_PRESETS.map((p) => (
                        <button key={p.code} type="button" className="swatch" title={p.name} aria-pressed={brand.primary === p.primary} style={{ background: `linear-gradient(135deg, ${p.primary} 50%, ${p.secondary} 50%)` }}
                          onClick={() => setBrand({ ...brand, primary: p.primary, secondary: p.secondary, accent: p.accent })} />
                      ))}
                    </div>
                  </Field>
                  <div className="form-grid">
                    <Field label="Primary colour"><div className="row"><input type="color" value={brand.primary} onChange={(e) => setBrand({ ...brand, primary: e.target.value.toUpperCase() })} aria-label="Primary colour" style={{ width: 40, height: 36, border: 0, padding: 0, background: 'none' }} /><Input value={brand.primary} onChange={(e) => setBrand({ ...brand, primary: e.target.value })} invalid={!isHex(brand.primary)} /></div></Field>
                    <Field label="Sidebar colour"><div className="row"><input type="color" value={brand.secondary} onChange={(e) => setBrand({ ...brand, secondary: e.target.value.toUpperCase() })} aria-label="Sidebar colour" style={{ width: 40, height: 36, border: 0, padding: 0, background: 'none' }} /><Input value={brand.secondary} onChange={(e) => setBrand({ ...brand, secondary: e.target.value })} invalid={!isHex(brand.secondary)} /></div></Field>
                    <Field label="Font"><Select value={brand.font} onChange={(e) => setBrand({ ...brand, font: e.target.value })}>{APPROVED_FONTS.map((f) => <option key={f}>{f}</option>)}</Select></Field>
                    <Field label="Display name" required><Input value={brand.displayName} maxLength={40} onChange={(e) => setBrand({ ...brand, displayName: e.target.value })} /></Field>
                  </div>
                  {report.messages.map((m) => <div key={m} className="alert alert-warning xs">{m}</div>)}
                </div>
                <BrandPreviewMini tokens={brand} logo={logo} />
              </div>
            </>
          )}
          <div className="row between" style={{ borderTop: '1px solid var(--line-2)', paddingTop: 14 }}>
            <button className="btn" disabled={step === 0} onClick={() => setStep(step - 1)}><ArrowLeft size={15} /> Back</button>
            {step < 2 ? <button className="btn btn-primary" onClick={next} disabled={step === 0 && !mods.length}>Continue <ArrowRight size={15} /></button>
              : <SubmitButton type="button" loading={loading} onClick={finish} disabled={!report.ok}><Rocket size={15} /> Finish setup</SubmitButton>}
          </div>
        </div>
      </div>
    </div>
  );
}

export function BrandPreviewMini({ tokens, logo }: { tokens: BrandTokens; logo?: PickedFile }) {
  const [url, setUrl] = useState<string>();
  useEffect(() => { if (logo?.file) readFileAsDataUrl(logo.file).then(setUrl); else setUrl(undefined); }, [logo]);
  const t = { ...tokens, logo: url ?? tokens.logo };
  return (
    <div className="stack-sm">
      <span className="xs muted">Live preview</span>
      <div className="brand-preview" style={previewStyle(t)}>
        <div className="bp-side">
          <div className="row" style={{ gap: 6, marginBottom: 8 }}><TenantLogo tokens={t} size={22} onDark /><b className="ellipsis" style={{ fontSize: '0.72rem' }}>{t.displayName}</b></div>
          {['Dashboard', 'Assets', 'Renewals', 'Maintenance', 'Reports'].map((l, i) => <span key={l} className={cx('bp-link', i === 0 && 'on')}>{l}</span>)}
        </div>
        <div className="bp-main">
          <b style={{ fontSize: '0.85rem' }}>Company overview</b>
          <div className="grid-2" style={{ gap: 8 }}>
            <div className="bp-card"><span className="muted">Total assets</span><div style={{ fontWeight: 700, fontSize: '1rem' }}>2,450</div></div>
            <div className="bp-card"><span className="muted">Renewals due</span><div style={{ fontWeight: 700, fontSize: '1rem', color: 'var(--brand-700)' }}>18</div></div>
          </div>
          <div className="bp-card row between"><span>Car insurance renewal</span><span className="badge" style={{ background: 'var(--accent)', color: 'var(--accent-ink)' }}>Due soon</span></div>
          <div className="row"><span className="btn btn-primary btn-sm">Add asset</span><span className="btn btn-sm">Export</span></div>
        </div>
      </div>
    </div>
  );
}

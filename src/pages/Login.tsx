import { useEffect, useState } from 'react';
import { ArrowLeft, ArrowRight, KeyRound, Mail, ShieldCheck, Smartphone } from 'lucide-react';
import { Field, Input, OtpInput, SubmitButton } from '../components/ui/Form';
import { Modal } from '../components/ui/Modal';
import { Avatar } from '../components/ui/Misc';
import { useToast } from '../components/ui/Toast';
import { MynagesMark, TenantLogo } from '../components/layout/TenantLogo';
import { TENANTS, currentTenant, getDb, setDb, switchTenant, useDb } from '../lib/store';
import { signIn } from '../lib/session';
import { applyBrand } from '../lib/branding';
import { DEMO_OTP, sleep } from '../lib/utils';
import { withLog } from '../lib/actions';
import { syncReminders } from '../lib/actions';
import { RX } from '../lib/rules';

function findUser(id: string) {
  const t = id.trim().toLowerCase().replace(/\s/g, '');
  return getDb().users.find((u) => u.email.toLowerCase() === t || u.mobile === t.replace(/^\+?91/, ''));
}

function complete(userId: string) {
  setDb((d) => withLog({ ...d, users: d.users.map((u) => (u.id === userId ? { ...u, status: u.status === 'invited' ? 'active' : u.status, lastActiveAt: new Date().toISOString() } : u)) }, 'signed in', 'Session', d.users.find((u) => u.id === userId)?.email ?? ''));
  signIn(userId);
  syncReminders();
}

/** Company login page — loads the tenant's published branding before sign-in (PRD §11.4 runtime flow). */
export function LoginPage() {
  const db = useDb();
  const toast = useToast();
  const brand = db.settings.brandingPublished.tokens;
  useEffect(() => applyBrand(brand), [brand]);
  const [step, setStep] = useState<'id' | 'otp'>('id');
  const [ident, setIdent] = useState('');
  const [otp, setOtp] = useState('');
  const [err, setErr] = useState<string>();
  const [loading, setLoading] = useState(false);
  const [sso, setSso] = useState<null | 'Google' | 'Apple'>(null);
  const [recovery, setRecovery] = useState(false);

  const sendOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    const v = ident.trim();
    if (!v) { setErr('Enter your work email or mobile number'); return; }
    if (v.includes('@') ? !RX.email.test(v) : !/^(\+?91)?[6-9]\d{9}$/.test(v.replace(/[\s-]/g, ''))) { setErr(v.includes('@') ? 'Enter a valid work email, e.g. name@company.com' : 'Enter a valid work email or 10-digit mobile number'); return; }
    setLoading(true); await sleep(700); setLoading(false);
    setErr(undefined); setStep('otp');
    toast({ type: 'info', title: 'If this account exists, we have sent an OTP', message: `Demo OTP: ${DEMO_OTP}` });
  };

  const verify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (otp.length < 6) { setErr('Enter the 6-digit code'); return; }
    setLoading(true); await sleep(700); setLoading(false);
    const u = findUser(ident);
    // Same message for wrong OTP and unknown account — no account enumeration (SRS FR-002).
    if (otp !== DEMO_OTP || !u || u.status === 'inactive') { setErr('That code didn’t work for this email / mobile. Check both and try again.'); return; }
    complete(u.id);
    toast({ type: 'success', title: `Welcome, ${u.name.split(' ')[0]}` });
  };

  return (
    <div className="auth">
      <div className="auth-side">
        <div className="row" style={{ gap: 12 }}>
          <TenantLogo tokens={brand} size={44} onDark />
          <div>
            <b style={{ fontSize: '1.1rem' }}>{brand.displayName}</b>
            <div className="xs" style={{ opacity: 0.75 }}>{db.settings.company.slug}.mynages.com</div>
          </div>
        </div>
        <div className="stack">
          <h1>Every company asset — tagged, tracked and audit-ready.</h1>
          <p>{brand.loginWelcome}</p>
        </div>
        <div className="row xs" style={{ opacity: 0.8 }}><MynagesMark size={18} light /> Powered by Mynages · One platform. Everything managed.</div>
      </div>
      <div className="auth-main">
        <div className="auth-card">
          {step === 'id' ? (
            <form className="stack" onSubmit={sendOtp} noValidate>
              <div><h2 style={{ fontSize: '1.4rem' }}>Sign in</h2><p className="muted small">Use your work email or mobile. We’ll send a one-time password — there is no password to remember.</p></div>
              <Field label="Work email or mobile" htmlFor="li-id" error={err}>
                <Input id="li-id" autoFocus autoComplete="username" placeholder="you@company.com or 98XXXXXXXX" maxLength={80} value={ident} invalid={!!err} onChange={(e) => { setIdent(e.target.value); setErr(undefined); }} />
              </Field>
              <SubmitButton loading={loading} className="btn-block">Send OTP <ArrowRight size={16} /></SubmitButton>
              <div className="row" style={{ gap: 8 }}>
                <span style={{ flex: 1, height: 1, background: 'var(--line)' }} /><span className="xs muted">or</span><span style={{ flex: 1, height: 1, background: 'var(--line)' }} />
              </div>
              <div className="grid-2">
                <button type="button" className="btn" onClick={() => setSso('Google')}><span style={{ fontWeight: 700, color: '#4285F4' }}>G</span> Google</button>
                <button type="button" className="btn" onClick={() => setSso('Apple')}><span style={{ fontWeight: 700 }}></span> Apple</button>
              </div>
              <button type="button" className="link-btn small" onClick={() => setRecovery(true)}><KeyRound size={14} /> Can’t access your email or mobile?</button>
            </form>
          ) : (
            <form className="stack" onSubmit={verify} noValidate>
              <button type="button" className="link-btn small" onClick={() => { setStep('id'); setOtp(''); setErr(undefined); }}><ArrowLeft size={14} /> Change email / mobile</button>
              <div><h2 style={{ fontSize: '1.4rem' }}>Enter OTP</h2><p className="muted small">Sent to {ident}. <span className="badge tone-warning">Demo OTP: {DEMO_OTP}</span></p></div>
              <Field error={err}><OtpInput value={otp} onChange={(v) => { setOtp(v); setErr(undefined); }} error={!!err} autoFocus /></Field>
              <SubmitButton loading={loading} className="btn-block">Verify and sign in</SubmitButton>
              <button type="button" className="link-btn small" onClick={() => toast({ type: 'info', title: 'OTP re-sent', message: `Demo OTP: ${DEMO_OTP}` })}>Resend OTP</button>
            </form>
          )}

          <div className="card card-pad stack-sm">
            <div className="row between"><b className="small">Demo company</b><span className="xs muted">each is a separate tenant</span></div>
            <div className="segmented" role="group" aria-label="Demo company" style={{ flexWrap: 'wrap' }}>
              {TENANTS.map((t) => (
                <button key={t.id} type="button" className={currentTenant() === t.id ? 'on' : ''} aria-pressed={currentTenant() === t.id}
                  onClick={() => { if (currentTenant() !== t.id) { switchTenant(t.id); setIdent(''); setStep('id'); setErr(undefined); } }}>{t.name}</button>
              ))}
            </div>
          </div>

          <div className="card card-pad stack-sm">
            <div className="row between"><b className="small">Demo accounts</b><span className="xs muted">click to fill</span></div>
            <div className="demo-accounts">
              {db.users.filter((u) => u.status !== 'inactive').map((u) => (
                <button key={u.id} type="button" className="demo-user" onClick={() => { setIdent(u.email); setStep('id'); setErr(undefined); }}>
                  <Avatar name={u.name} size="sm" />
                  <span className="grow" style={{ textAlign: 'left' }}><b className="small">{u.name}</b><em className="xs muted">{db.roles.find((r) => r.id === u.role)?.name}{u.status === 'invited' ? ' · invited (first sign-in accepts the invite)' : ''}</em></span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      <Modal open={!!sso} onClose={() => setSso(null)} title={`Continue with ${sso}`} subtitle="Choose an account linked to this company (simulated)." size="sm">
        <div className="demo-accounts">
          {db.users.filter((u) => u.status === 'active').slice(0, 8).map((u) => (
            <button key={u.id} className="demo-user" onClick={() => { complete(u.id); setSso(null); toast({ type: 'success', title: `Signed in with ${sso}`, message: u.email }); }}>
              <Avatar name={u.name} size="sm" /><span className="grow" style={{ textAlign: 'left' }}><b className="small">{u.name}</b><em className="xs muted">{u.email}</em></span>
            </button>
          ))}
        </div>
      </Modal>
      <RecoveryModal open={recovery} onClose={() => setRecovery(false)} />
    </div>
  );
}

function RecoveryModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const toast = useToast();
  const [step, setStep] = useState(0);
  const [email, setEmail] = useState('');
  const [mobile, setMobile] = useState('');
  const [otp, setOtp] = useState('');
  const [err, setErr] = useState<string>();
  const reset = () => { setStep(0); setEmail(''); setMobile(''); setOtp(''); setErr(undefined); onClose(); };
  return (
    <Modal open={open} onClose={reset} title="Account recovery" subtitle="Changed your mobile number? Verify your work email, then your new mobile." size="sm">
      {step === 0 && (
        <form className="stack" onSubmit={(e) => { e.preventDefault(); if (!RX.email.test(email.trim())) { setErr(email.trim() ? 'Enter a valid work email, e.g. name@company.com' : 'Enter your work email'); return; } setErr(undefined); setStep(1); toast({ type: 'info', title: 'OTP sent to your email', message: `Demo OTP: ${DEMO_OTP}` }); }}>
          <Field label={<><Mail size={14} /> Work email</>} error={err}><Input value={email} inputMode="email" maxLength={80} autoCapitalize="off" onChange={(e) => { setEmail(e.target.value.replace(/\s/g, '')); setErr(undefined); }} /></Field>
          <SubmitButton>Send email OTP</SubmitButton>
        </form>
      )}
      {step === 1 && (
        <form className="stack" onSubmit={(e) => { e.preventDefault(); if (otp.length < 6) { setErr('Enter the 6-digit code'); return; } if (otp !== DEMO_OTP) { setErr('That code is incorrect'); return; } setErr(undefined); setOtp(''); setStep(2); }}>
          <Field label="Email OTP" error={err}><OtpInput value={otp} onChange={setOtp} autoFocus /></Field>
          <SubmitButton>Verify email</SubmitButton>
        </form>
      )}
      {step === 2 && (
        <form className="stack" onSubmit={(e) => {
          e.preventDefault();
          if (!/^[6-9]\d{9}$/.test(mobile)) { setErr('Enter a valid 10-digit mobile starting with 6–9'); return; }
          const u = findUser(email);
          if (u) setDb((d) => withLog({ ...d, users: d.users.map((x) => (x.id === u.id ? { ...x, mobile } : x)) }, 'recovered account', 'User', `${u.email}: mobile updated`, u.id));
          toast({ type: 'success', title: 'Recovery complete', message: 'If the email matches an account, its mobile was updated and the change was logged. Sign in again.' });
          reset();
        }}>
          <Field label={<><Smartphone size={14} /> New mobile number</>} error={err}><Input value={mobile} inputMode="numeric" maxLength={10} onChange={(e) => setMobile(e.target.value.replace(/\D/g, ''))} /></Field>
          <p className="xs muted"><ShieldCheck size={12} style={{ display: 'inline', verticalAlign: -2 }} /> In the product, the new mobile is also verified by OTP and the old number is notified.</p>
          <SubmitButton>Update mobile</SubmitButton>
        </form>
      )}
    </Modal>
  );
}

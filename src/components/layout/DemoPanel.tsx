import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { BellRing, Building2, FlaskConical, RotateCcw, UserCheck } from 'lucide-react';
import { ConfirmDialog, Drawer } from '../ui/Modal';
import { useToast } from '../ui/Toast';
import { Avatar } from '../ui/Misc';
import { TENANTS, currentTenant, resetToEmpty, resetToSample, switchTenant, tenantOf, useDb } from '../../lib/store';
import { scopeLabel, signIn, useCurrentUser } from '../../lib/session';
import { syncReminders } from '../../lib/actions';
import { cx } from '../../lib/utils';

/** Prototype-only controls: switch the signed-in user (to show roles & scopes) and reset data. */
export function DemoPanel({ open, onClose }: { open: boolean; onClose: () => void }) {
  const db = useDb();
  const user = useCurrentUser();
  const toast = useToast();
  const navigate = useNavigate();
  const [confirm, setConfirm] = useState<null | 'sample' | 'empty'>(null);

  return (
    <>
      <Drawer open={open} onClose={onClose} title="Demo controls" icon={<span className="icon-tile sm" style={{ background: 'var(--accent)', color: 'var(--accent-ink)' }}><FlaskConical size={17} /></span>}>
        <div className="stack-lg">
          <div className="alert alert-demo small">
            <FlaskConical size={16} />
            <span><b>OTP for every sign-in: 123456.</b> Data lives in this browser; nothing is sent anywhere.</span>
          </div>

          <section className="stack-sm">
            <h3><Building2 size={16} style={{ display: 'inline', verticalAlign: -3 }} /> Company workspace</h3>
            <p className="xs muted">Each company is a separate tenant with its own data, branding and users. Changes in one never affect the other.</p>
            <div className="demo-users">
              {TENANTS.map((t) => (
                <button key={t.id} className={cx('demo-user', currentTenant() === t.id && 'on')} onClick={() => {
                  if (currentTenant() === t.id) return;
                  const uid = switchTenant(t.id);
                  signIn(uid);
                  toast({ type: 'success', title: `Switched to ${t.name}`, message: t.sub });
                  navigate('/');
                  onClose();
                }}>
                  <span className="icon-tile sm"><Building2 size={15} /></span>
                  <span className="grow" style={{ textAlign: 'left' }}><b className="small">{t.name}</b><em className="xs muted">{t.industry} · {t.sub}</em></span>
                </button>
              ))}
            </div>
          </section>

          <section className="stack-sm">
            <h3><UserCheck size={16} style={{ display: 'inline', verticalAlign: -3 }} /> Sign in as</h3>
            <p className="xs muted">Each role sees different menus, buttons and data scope (PRD §4.6).</p>
            <div className="demo-users">
              {db.users.filter((u) => u.status === 'active').map((u) => (
                <button key={u.id} className={cx('demo-user', u.id === user?.id && 'on')} onClick={() => {
                  signIn(u.id);
                  toast({ type: 'success', title: `Signed in as ${u.name}`, message: `${db.roles.find((r) => r.id === u.role)?.name} · ${scopeLabel(db, u)}` });
                  navigate('/');
                  onClose();
                }}>
                  <Avatar name={u.name} size="sm" />
                  <span className="grow" style={{ textAlign: 'left' }}><b className="small">{u.name}</b><em className="xs muted">{db.roles.find((r) => r.id === u.role)?.name} · {scopeLabel(db, u)}</em></span>
                </button>
              ))}
            </div>
          </section>

          <section className="stack-sm">
            <h3>Scenarios worth showing</h3>
            {currentTenant() === 'secure' ? (
              <ol className="guide">
                <li><b>Client data:</b> Assets → filter Department “MICU” or Asset class “Life support”. IDs (SHMYSME…), names, serials, floors and doctor custody come from MYS_ALL_DATA.xlsx; cost and dates are estimates.</li>
                <li><b>Add a device:</b> Add asset → Medical Equipment → Patient monitor. The next ID is <code>SHMYSME0566</code> (continues the client’s numbering). Fill Asset class, Criticality, GRN.</li>
                <li><b>CMC:</b> open a ventilator → Coverage: CMC with visits; Warranties, AMC &amp; CMC lists them; renewal reminders are set.</li>
                <li><b>Calibration:</b> Reports → RPT-35 Calibration due / overdue; Maintenance → Calibration register.</li>
                <li><b>Inter-hospital transfer:</b> sign in as Suma Nagaraj (Mysuru) → Requests → approve REQ-0002 → Kavitha (Admin) approves level 2. RPT-34 lists inter-unit moves.</li>
                <li><b>FAR:</b> Reports → FAR by department / by location → View: Summary. Finance uses daily pro-rata depreciation (Settings → Financial year).</li>
                <li><b>Labels:</b> QR / Barcode → print SHMYSME0021 — the barcode is real Code 128 and scans on a USB handheld reader.</li>
              </ol>
            ) : (
              <ol className="guide">
                <li><b>Add asset → 360°:</b> Add → Asset → pick a category tile → save. You land on its 360° page.</li>
                <li><b>From 360°:</b> add insurance, a renewal, a task, log a service, upload a document, transfer — then check Dashboard.</li>
                <li><b>Approvals:</b> sign in as Amit Sharma (Plant Head) → Requests → Approval inbox → approve REQ-0002 → then Meera (Admin) approves level 2 → the caliper moves to Bengaluru.</li>
                <li><b>Employee view:</b> sign in as Sneha Patil → acknowledge custody of her laptop, raise a request.</li>
                <li><b>Branding:</b> Settings → Branding & Appearance → upload a logo, pick a colour → Publish. The whole app re-skins.</li>
                <li><b>Depreciation:</b> Finance → Run depreciation → post this month → see the ledger and reports.</li>
                <li><b>Audit:</b> QR / Barcode & Audit → start “Annual verification — Pune HQ” and scan codes like <code>IT-0001</code>.</li>
              </ol>
            )}
          </section>

          <section className="stack-sm">
            <h3>Data</h3>
            <button className="btn" onClick={() => { syncReminders(); toast({ type: 'success', title: 'Reminder engine ran', message: 'Due reminders were added to notifications' }); }}>
              <BellRing size={15} /> Run reminder engine now
            </button>
            <button className="btn" onClick={() => setConfirm('empty')}><Building2 size={15} /> Start as a brand-new company (onboarding)</button>
            <button className="btn btn-danger-outline" onClick={() => setConfirm('sample')}><RotateCcw size={15} /> Reset {tenantOf(currentTenant()).name} to its sample data</button>
          </section>
        </div>
      </Drawer>
      <ConfirmDialog
        open={confirm !== null}
        title={confirm === 'sample' ? 'Reset to the sample company?' : 'Start as a new company?'}
        message={confirm === 'sample' ? `All changes made in this browser to ${tenantOf(currentTenant()).name} will be replaced with its original sample data. The other workspace is not touched.` : 'The workspace becomes an empty company (Sahyog Engineering) and the Owner goes through first-run onboarding. You can reset to the sample company any time.'}
        confirmLabel={confirm === 'sample' ? 'Reset' : 'Start fresh'}
        onConfirm={() => {
          if (confirm === 'sample') { resetToSample(); signIn(tenantOf(currentTenant()).defaultUser); toast({ type: 'success', title: 'Sample data restored' }); }
          else { resetToEmpty(); signIn('u_owner'); toast({ type: 'success', title: 'New company created', message: 'Complete onboarding as the Owner' }); }
          navigate('/');
          onClose();
        }}
        onClose={() => setConfirm(null)}
      />
    </>
  );
}

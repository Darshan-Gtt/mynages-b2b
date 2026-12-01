import { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { CalendarClock, Check, ImagePlus, Loader2, Phone, Plus, Search, X } from 'lucide-react';
import { Modal } from './Modal';
import { Field, Input, Select } from './Form';
import { getDb, useDb } from '../../lib/store';
import { upsert } from '../../lib/actions';
import { RX } from '../../lib/rules';
import { cx, label, uid } from '../../lib/utils';
import type { Contact } from '../../lib/types';

// ---------------------------------------------------------------- custom repeat dates
const fmtSlot = (s: string) => { const [d, t] = s.split('T'); return `${new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })} · ${t}`; };

/** Custom repeat: after the first due date & time, the user adds each next date + time by hand. */
export function CustomDates({ value, onChange, after }: { value: string[]; onChange: (v: string[]) => void; after: string }) {
  const [d, setD] = useState('');
  const [t, setT] = useState('');
  const [err, setErr] = useState<string>();
  const add = () => {
    if (!d || !t) { setErr('Pick both a date and a time'); return; }
    const slot = `${d}T${t}`;
    if (slot <= after) { setErr('Must be after the first date & time'); return; }
    if (value.includes(slot)) { setErr('Already added'); return; }
    if (value.length >= 24) { setErr('Up to 24 dates'); return; }
    onChange([...value, slot].sort()); setD(''); setT(''); setErr(undefined);
  };
  return (
    <div className="stack-sm">
      <span className="xs muted">After the first one, repeat on:</span>
      {value.map((s) => (
        <div key={s} className="slot-row"><CalendarClock size={15} /><span className="grow small">{fmtSlot(s)}</span><button type="button" className="btn btn-ghost btn-sm btn-icon" aria-label="Remove date" onClick={() => onChange(value.filter((x) => x !== s))}><X size={14} /></button></div>
      ))}
      <div className="row" style={{ gap: 6 }}>
        <Input type="date" aria-label="Repeat date" value={d} min={after.slice(0, 10)} max="2100-12-31" onChange={(e) => setD(e.target.value)} style={{ maxWidth: 170 }} />
        <Input type="time" aria-label="Repeat time" value={t} onChange={(e) => setT(e.target.value)} style={{ maxWidth: 130 }} />
        <button type="button" className="btn btn-sm" onClick={add}><Plus size={14} /> Add</button>
      </div>
      {err && <span className="field-error" role="alert">{err}</span>}
    </div>
  );
}

// ---------------------------------------------------------------- contact chooser
const CONTACT_TYPES: Contact['type'][] = ['service_engineer', 'technician', 'insurance_agent', 'account_manager', 'sales', 'other'];

/** Choose a saved contact, or add a new one without leaving the form. Value is a contact id. */
export function ContactSelect({ value, onChange, type = 'service_engineer', vendorId, title = 'Contact' }: {
  value?: string; onChange: (id: string | undefined) => void; type?: Contact['type']; vendorId?: string; title?: string;
}) {
  const db = useDb();
  const [open, setOpen] = useState(false);
  const [adding, setAdding] = useState(false);
  const [q, setQ] = useState('');
  const [nn, setNn] = useState({ name: '', phone: '', email: '', type, vendorId: vendorId ?? '' });
  const [err, setErr] = useState<string>();
  const cur = db.contacts.find((c) => c.id === value);
  const vendorName = (id?: string) => db.vendors.find((v) => v.id === id)?.name;
  const rank = (c: Contact) => (vendorId && c.vendorId === vendorId ? 0 : c.type === type ? 1 : 2);
  const list = db.contacts.filter((c) => !q || `${c.name} ${c.phone} ${vendorName(c.vendorId) ?? ''}`.toLowerCase().includes(q.toLowerCase())).sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));
  const done = (id?: string) => { onChange(id); setOpen(false); setAdding(false); setQ(''); };
  const saveNew = () => {
    const name = nn.name.trim(); const phone = nn.phone.trim(); const email = nn.email.trim();
    if (name.length < 2 || !RX.personName.test(name)) { setErr('Enter a name (letters only)'); return; }
    const digits = phone.replace(/\D/g, '');
    if (digits.length < 8 || digits.length > 13) { setErr('Enter a valid phone number (8–13 digits)'); return; }
    if (email && !RX.email.test(email)) { setErr('Enter a valid email or leave it empty'); return; }
    const ex = getDb().contacts.find((c) => c.phone.replace(/\D/g, '') === digits);
    if (ex) { done(ex.id); return; }
    const id = uid('ct');
    upsert('contacts', { id, name, phone, email: email || undefined, type: nn.type, vendorId: nn.vendorId || undefined }, 'Contact', name);
    setNn({ name: '', phone: '', email: '', type, vendorId: vendorId ?? '' }); setErr(undefined);
    done(id);
  };
  return (
    <>
      <div className="row" style={{ gap: 6 }}>
        <button type="button" className={cx('select', !cur && 'placeholder')} style={{ textAlign: 'left', flex: 1 }} aria-label={title} onClick={() => setOpen(true)}>
          {cur ? `${cur.name} · ${cur.phone}${cur.vendorId ? ` (${vendorName(cur.vendorId)})` : ''}` : 'Choose a contact'}
        </button>
        {cur && <a className="btn btn-sm btn-icon" href={`tel:${cur.phone.replace(/\s/g, '')}`} aria-label={`Call ${cur.name}`}><Phone size={14} /></a>}
        {cur && <button type="button" className="btn btn-ghost btn-sm btn-icon" aria-label={`Clear ${title}`} onClick={() => onChange(undefined)}><X size={14} /></button>}
      </div>
      <Modal open={open} onClose={() => setOpen(false)} title={title} subtitle="Pick a saved contact or add a new one" footer={<button type="button" className="btn" onClick={() => setOpen(false)}>Close</button>}>
        <div className="stack">
          <div className="row" style={{ gap: 8 }}>
            <div className="dt-search" style={{ maxWidth: 'none' }}><Search size={14} /><input className="input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, phone or vendor" aria-label="Search contacts" style={{ paddingLeft: 30 }} /></div>
            <button type="button" className="btn btn-sm" aria-pressed={adding} onClick={() => setAdding(!adding)}><Plus size={14} /> New contact</button>
          </div>
          {adding && (
            <div className="card card-pad stack-sm">
              <div className="grid-2">
                <Field label="Name" required><Input aria-label="New contact name" maxLength={60} value={nn.name} onChange={(e) => { setNn({ ...nn, name: e.target.value }); setErr(undefined); }} placeholder="e.g. Ravi Shetty" /></Field>
                <Field label="Phone" required><Input aria-label="New contact phone" inputMode="tel" value={nn.phone} onChange={(e) => { setNn({ ...nn, phone: e.target.value.replace(/[^\d+ -]/g, '').slice(0, 16) }); setErr(undefined); }} placeholder="98765 43210" /></Field>
                <Field label="Email" optional><Input aria-label="New contact email" inputMode="email" maxLength={80} value={nn.email} onChange={(e) => { setNn({ ...nn, email: e.target.value.replace(/\s/g, '') }); setErr(undefined); }} /></Field>
                <Field label="Role"><Select value={nn.type} onChange={(e) => setNn({ ...nn, type: e.target.value as Contact['type'] })}>{CONTACT_TYPES.map((t) => <option key={t} value={t}>{label(t)}</option>)}</Select></Field>
                <Field label="Vendor (optional)" className="full"><Select value={nn.vendorId} onChange={(e) => setNn({ ...nn, vendorId: e.target.value })}><option value="">Not linked to a vendor</option>{db.vendors.filter((v) => v.isActive).map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}</Select></Field>
              </div>
              {err && <span className="field-error" role="alert">{err}</span>}
              <button type="button" className="btn btn-primary btn-sm" style={{ justifySelf: 'start' }} onClick={saveNew}>Save & choose</button>
            </div>
          )}
          <div className="pick-list">
            {list.map((c) => (
              <button key={c.id} type="button" className={cx('pick-item', c.id === value && 'on')} onClick={() => done(c.id)}>
                <span className="grow"><b className="small">{c.name}</b><em className="xs muted" style={{ display: 'block' }}>{label(c.type)} · {c.phone}{c.vendorId ? ` · ${vendorName(c.vendorId)}` : ''}</em></span>
                {c.id === value && <Check size={15} />}
              </button>
            ))}
            {!list.length && <p className="xs muted">{q ? 'No match.' : 'No contacts yet — add one above.'}</p>}
          </div>
        </div>
      </Modal>
    </>
  );
}

// ---------------------------------------------------------------- asset photos
const MAX_FILES = 5;
const MAX_BYTES = 1024 * 1024;
function shrink(f: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(f);
    const img = new Image();
    img.onload = () => {
      const k = Math.min(1, 1280 / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      resolve(c.toDataURL('image/jpeg', 0.8));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('bad image')); };
    img.src = url;
  });
}
function Viewer({ src, onClose }: { src: string; onClose: () => void }) {
  return createPortal(<div className="photo-view" onClick={onClose} role="dialog" aria-label="Photo"><img src={src} alt="" /><button type="button" className="photo-x lg" aria-label="Close photo"><X size={18} /></button></div>, document.body);
}

/** Up to 5 optional photos, each under 1 MB. The first one is the cover. */
export function ImagePicker({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [errs, setErrs] = useState<string[]>([]);
  const [view, setView] = useState<string | null>(null);
  const take = async (files: FileList | null) => {
    if (!files?.length) return;
    const e: string[] = [];
    const out = [...value];
    setBusy(true);
    for (const f of Array.from(files)) {
      if (out.length >= MAX_FILES) { e.push(`Only ${MAX_FILES} photos allowed — “${f.name}” and later ones were skipped`); break; }
      if (!f.type.startsWith('image/')) { e.push(`“${f.name}” is not a photo`); continue; }
      if (f.size > MAX_BYTES) { e.push(`“${f.name}” is ${(f.size / MAX_BYTES).toFixed(1)} MB — each photo must be under 1 MB`); continue; }
      try { out.push(await shrink(f)); } catch { e.push(`“${f.name}” could not be read`); }
    }
    setBusy(false); setErrs(e); onChange(out);
  };
  return (
    <div className="stack-sm">
      <div className="photo-grid">
        {value.map((src, i) => (
          <div key={i} className="photo-th">
            <button type="button" className="photo-img" aria-label={`View photo ${i + 1}`} onClick={() => setView(src)}><img src={src} alt={`Photo ${i + 1}`} /></button>
            {i === 0 && <span className="photo-cover">Cover</span>}
            <button type="button" className="photo-x" aria-label={`Remove photo ${i + 1}`} onClick={() => onChange(value.filter((_, j) => j !== i))}><X size={13} /></button>
          </div>
        ))}
        {value.length < MAX_FILES && (
          <button type="button" className="photo-add" onClick={() => input.current?.click()} disabled={busy}>
            {busy ? <Loader2 size={20} className="spinner" /> : <ImagePlus size={20} />}<span className="xs">{busy ? 'Adding…' : 'Add photo'}</span>
          </button>
        )}
      </div>
      <span className="xs muted">{value.length} of {MAX_FILES} · each under 1 MB · first photo is the cover</span>
      {errs.map((x) => <span key={x} className="field-error" role="alert">{x}</span>)}
      <input ref={input} type="file" accept="image/*" multiple hidden aria-label="Choose photos" onChange={(e) => { take(e.target.files); e.target.value = ''; }} />
      {view && <Viewer src={view} onClose={() => setView(null)} />}
    </div>
  );
}

/** Read-only strip of an asset's photos (click to enlarge). */
export function PhotoStrip({ photos }: { photos: string[] }) {
  const [view, setView] = useState<string | null>(null);
  return (
    <>
      <div className="photo-strip">{photos.map((src, i) => <button key={i} type="button" className="photo-img" aria-label={`Open photo ${i + 1}`} onClick={() => setView(src)}><img src={src} alt={`Photo ${i + 1}`} /></button>)}</div>
      {view && <Viewer src={view} onClose={() => setView(null)} />}
    </>
  );
}

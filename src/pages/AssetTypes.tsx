import { useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  AlignLeft, ArrowDown, ArrowUp, CalendarDays, Check, CheckSquare, ChevronRight, CircleDot, Edit3, Eye, Hash, IndianRupee, Info, Layers, Lightbulb, ListChecks,
  Plus, Search, Settings2, Sparkles, ToggleLeft, Trash2, Type as TypeIcon, X,
} from 'lucide-react';
import { setDb, useDb } from '../lib/store';
import { upsert, withLog } from '../lib/actions';
import { cx, uid } from '../lib/utils';
import { Drawer, ConfirmDialog } from '../components/ui/Modal';
import { Checkbox, Field, Input, Select, Textarea } from '../components/ui/Form';
import { Badge, Empty } from '../components/ui/Misc';
import { useToast } from '../components/ui/Toast';
import { CatIcon } from '../components/Icons';
import { ICONS } from '../data/masters';
import type { Category, FieldDef, FieldType, Subcategory } from '../lib/types';

/**
 * Categories & subcategories designer — plain-language editor for Categories → Subcategories → Details (the Add-asset form).
 * Built for non-technical admins: no keys or jargon up front, a live preview of the form, suggested details,
 * friendly answer types, and clear impact before anything is removed.
 */

// ---------------------------------------------------------------- answer kinds (field types) in plain words
const KINDS: { type: FieldType; name: string; example: string; icon: ReactNode; placeholder: string }[] = [
  { type: 'text', name: 'Short text', example: 'Brand, model, colour', icon: <TypeIcon size={18} />, placeholder: 'e.g. Brand' },
  { type: 'number', name: 'Number', example: 'Capacity, quantity, ports', icon: <Hash size={18} />, placeholder: 'e.g. Capacity' },
  { type: 'currency', name: 'Amount (₹)', example: 'Resale value, deposit', icon: <IndianRupee size={18} />, placeholder: 'e.g. Deposit paid' },
  { type: 'date', name: 'Date', example: 'Installed on, last inspected', icon: <CalendarDays size={18} />, placeholder: 'e.g. Installed on' },
  { type: 'select', name: 'Choose one', example: 'Fuel: Petrol / Diesel / EV', icon: <CircleDot size={18} />, placeholder: 'e.g. Fuel type' },
  { type: 'multiselect', name: 'Choose many', example: 'Accessories included', icon: <CheckSquare size={18} />, placeholder: 'e.g. Accessories' },
  { type: 'boolean', name: 'Yes / No', example: 'Under AMC? Has UPS?', icon: <ToggleLeft size={18} />, placeholder: 'e.g. Has UPS backup' },
  { type: 'textarea', name: 'Long text', example: 'Installation notes', icon: <AlignLeft size={18} />, placeholder: 'e.g. Installation notes' },
];
const kindOf = (t: FieldType) => KINDS.find((k) => k.type === t) ?? KINDS[0];
const keyOf = (label: string) => label.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
const RESERVED = ['name', 'code', 'serial_no', 'serial_number', 'purchase_date', 'purchase_cost', 'notes', 'tags', 'location', 'department', 'custodian', 'status', 'branch'];
/** Example asset ID for a prefix, following the company's ID format (IT-0001 or SHMYSME0001). */
function sampleId(db: ReturnType<typeof useDb>, prefix: string, n = 1): string {
  const f = db.settings.assetCode;
  const num = String(n).padStart(4, '0');
  if (f?.pattern === 'org_branch_category') return `${f.orgCode ?? ''}${db.branches.find((b) => b.type !== 'head_office')?.code ?? db.branches[0]?.code ?? ''}${prefix}${num}`;
  return `${prefix}-${num}`;
}
const BASE_FIELDS = ['Asset name', 'Serial number', 'Status', 'Branch & location', 'Department', 'Custodian', 'Purchase date & cost', 'Vendor, invoice, PO', 'Tags & notes'];

/** Common details people add, offered one-click when missing (matched loosely on the type name). */
function suggestionsFor(sub: Subcategory): { label: string; type: FieldType; options?: string[]; unit?: string }[] {
  const n = sub.name.toLowerCase();
  const all: { label: string; type: FieldType; options?: string[]; unit?: string; when?: RegExp }[] = [
    { label: 'Brand', type: 'text' }, { label: 'Model', type: 'text' }, { label: 'Colour', type: 'text' },
    { label: 'Warranty card no.', type: 'text' }, { label: 'Year of manufacture', type: 'number' },
    { label: 'Capacity', type: 'text' }, { label: 'Power rating', type: 'number', unit: 'kW', when: /machine|press|cnc|dg|compressor|ups|transformer|ac|motor/ },
    { label: 'Condition', type: 'select', options: ['New', 'Good', 'Fair', 'Needs repair'] },
    { label: 'Material', type: 'select', options: ['Steel', 'Wood', 'Plastic', 'Glass'], when: /chair|table|desk|furniture|workstation|bed|cabinet|rack/ },
    { label: 'Registration number', type: 'text', when: /car|vehicle|truck|bike|van|carrier|forklift/ },
    { label: 'Fuel', type: 'select', options: ['Petrol', 'Diesel', 'CNG', 'Electric'], when: /car|vehicle|truck|bike|van|carrier|dg|forklift/ },
    { label: 'IP address', type: 'text', when: /server|printer|switch|router|camera|network|computer|laptop|desktop/ },
    { label: 'Accessories included', type: 'multiselect', options: ['Charger', 'Bag', 'Mouse', 'Cables', 'Manual'], when: /laptop|camera|projector|phone|tablet/ },
    { label: 'Installed on', type: 'date' }, { label: 'Has AMC', type: 'boolean' },
  ];
  const have = new Set(sub.fields.map((f) => f.key));
  return all.filter((s) => (!s.when || s.when.test(n)) && !have.has(keyOf(s.label))).slice(0, 7);
}

// ---------------------------------------------------------------- the designer
export function AssetTypesDesigner() {
  const db = useDb();
  const toast = useToast();
  const cats = useMemo(() => [...db.categories].sort((a, b) => a.sortOrder - b.sortOrder), [db.categories]);
  const [catId, setCatId] = useState<string | undefined>(cats[0]?.id);
  const [subId, setSubId] = useState<string | undefined>();
  const [q, setQ] = useState('');
  const [catEdit, setCatEdit] = useState<Category | 'new' | null>(null);
  const [subEdit, setSubEdit] = useState<Subcategory | 'new' | null>(null);
  const [fieldEdit, setFieldEdit] = useState<FieldDef | 'new' | null>(null);
  const [del, setDel] = useState<null | { title: string; message: string; run: () => void }>(null);
  const [intro, setIntro] = useState(() => { try { return localStorage.getItem('mynages.b2b.typesIntro') !== 'hidden'; } catch { return true; } });

  const cat = db.categories.find((c) => c.id === catId);
  const subs = db.subcategories.filter((s) => s.categoryId === catId);
  const sub = db.subcategories.find((s) => s.id === subId && s.categoryId === catId);
  const assetsIn = (pred: (a: (typeof db.assets)[number]) => boolean) => db.assets.filter((a) => !a.archived && pred(a)).length;
  useEffect(() => { if (!catId && cats[0]) setCatId(cats[0].id); }, [cats, catId]);

  const saveSub = (s: Subcategory, what: string) => setDb((d) => withLog({ ...d, subcategories: d.subcategories.map((x) => (x.id === s.id ? s : x)) }, 'updated', 'Subcategory', `${s.name}: ${what}`));
  const move = (i: number, dir: -1 | 1) => {
    if (!sub) return;
    const f = [...sub.fields]; const j = i + dir;
    if (j < 0 || j >= f.length) return;
    [f[i], f[j]] = [f[j], f[i]];
    saveSub({ ...sub, fields: f }, 'reordered details');
  };
  const quickAdd = (s: ReturnType<typeof suggestionsFor>[number]) => {
    if (!sub) return;
    const f: FieldDef = { id: uid('fd'), key: keyOf(s.label), label: s.label, type: s.type, required: false, section: 'Specifications', options: s.options, unit: s.unit };
    saveSub({ ...sub, fields: [...sub.fields, f] }, `added detail ${s.label}`);
    toast({ type: 'success', title: `“${s.label}” added`, message: `The ${sub.name} form now asks for it` });
  };
  const filled = (key: string) => db.assets.filter((a) => a.subcategoryId === sub?.id && a.fields[key] !== undefined && a.fields[key] !== '').length;
  const shownCats = cats.filter((c) => !q || c.name.toLowerCase().includes(q.toLowerCase()) || db.subcategories.some((s) => s.categoryId === c.id && s.name.toLowerCase().includes(q.toLowerCase())));

  return (
    <div className="at">
      {intro && (
        <div className="at-intro card">
          <div className="at-steps">
            <div><span className="at-step-n">1</span><b>Category</b><span className="xs muted">A group of assets — e.g. <i>IT Equipment</i>, <i>Vehicles</i></span></div>
            <ChevronRight size={16} className="muted hide-sm" />
            <div><span className="at-step-n">2</span><b>Subcategory</b><span className="xs muted">A kind of item in it — e.g. <i>Laptop</i>, <i>Car</i></span></div>
            <ChevronRight size={16} className="muted hide-sm" />
            <div><span className="at-step-n">3</span><b>Details</b><span className="xs muted">What the Add-asset form asks for that subcategory — e.g. <i>RAM</i>, <i>Registration no.</i></span></div>
          </div>
          <button className="btn btn-ghost btn-sm btn-icon" aria-label="Hide this guide" onClick={() => { setIntro(false); try { localStorage.setItem('mynages.b2b.typesIntro', 'hidden'); } catch { /* ignore */ } }}><X size={15} /></button>
        </div>
      )}

      <div className="at-grid">
        {/* ---------------- categories rail */}
        <aside className="card at-rail">
          <div className="at-rail-head">
            <b className="small">Categories</b>
            {!intro && <button className="btn btn-ghost btn-xs btn-icon" aria-label="Show the guide" title="How this works" onClick={() => setIntro(true)}><Info size={14} /></button>}
          </div>
          <div className="dt-search at-search"><Search size={14} /><input className="input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a category or subcategory" aria-label="Find a category or subcategory" /></div>
          <div className="at-rail-list">
            {shownCats.map((c) => {
              const n = db.subcategories.filter((s) => s.categoryId === c.id).length;
              return (
                <button key={c.id} className={cx('at-cat', c.id === catId && 'on')} onClick={() => { setCatId(c.id); setSubId(undefined); }}>
                  <span className="icon-tile sm"><CatIcon name={c.icon} size={15} /></span>
                  <span className="grow"><b className="small">{c.name}</b><span className="xs muted" style={{ display: 'block' }}>{n} subcategor{n === 1 ? 'y' : 'ies'} · {assetsIn((a) => a.categoryId === c.id)} assets</span></span>
                  <ChevronRight size={14} className="muted" />
                </button>
              );
            })}
            {!shownCats.length && <p className="xs muted" style={{ padding: 8 }}>Nothing matches “{q}”.</p>}
          </div>
          <button className="btn btn-sm at-rail-add" onClick={() => setCatEdit('new')}><Plus size={14} /> New category</button>
        </aside>

        {/* ---------------- category + types */}
        <section className="stack">
          {!cat ? <div className="card"><Empty icon={<Layers size={20} />} title="Create your first category"><button className="btn btn-primary btn-sm" onClick={() => setCatEdit('new')}><Plus size={14} /> New category</button></Empty></div> : (
            <>
              <div className="card at-cathead">
                <span className="icon-tile lg"><CatIcon name={cat.icon} size={26} /></span>
                <div className="grow" style={{ minWidth: 0 }}>
                  <h3 style={{ margin: 0 }}>{cat.name}</h3>
                  <span className="small muted">Asset IDs look like <b className="mono">{sampleId(db, cat.codePrefix)}</b> · {subs.length} subcategor{subs.length === 1 ? 'y' : 'ies'} · {assetsIn((a) => a.categoryId === cat.id)} assets</span>
                </div>
                <button className="btn btn-sm" onClick={() => setCatEdit(cat)}><Edit3 size={14} /> Edit category</button>
                <button className="btn btn-ghost btn-sm btn-icon" aria-label={`Delete ${cat.name}`} title={assetsIn((a) => a.categoryId === cat.id) ? 'Has assets — move or delete them first' : 'Delete category'}
                  onClick={() => { const n = db.assets.filter((a) => a.categoryId === cat.id).length; if (n) { toast({ type: 'error', title: `${cat.name} has ${n} assets`, message: 'Move them to another category or delete them first' }); return; } setDel({ title: `Delete “${cat.name}”?`, message: `Its ${subs.length} subcategor${subs.length === 1 ? 'y' : 'ies'} and their forms are deleted. No assets use it.`, run: () => { setDb((d) => withLog({ ...d, categories: d.categories.filter((c) => c.id !== cat.id), subcategories: d.subcategories.filter((s) => s.categoryId !== cat.id) }, 'deleted', 'Category', cat.name)); setCatId(undefined); } }); }}><Trash2 size={14} /></button>
              </div>

              <div className="at-types">
                {subs.map((s) => (
                  <button key={s.id} className={cx('card at-type', s.id === subId && 'on')} onClick={() => { const next = s.id; setSubId(next); if (next) setTimeout(() => document.getElementById('at-editor')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50); }}>
                    <b>{s.name}</b>
                    <span className="xs muted">{s.fields.length} detail{s.fields.length === 1 ? '' : 's'} · {assetsIn((a) => a.subcategoryId === s.id)} assets</span>
                    <span className="row-wrap" style={{ gap: 4, marginTop: 6 }}>
                      {s.requiresCalibration && <Badge tone="info">Calibration every {s.calibrationMonths} mo</Badge>}
                      {s.fields.filter((f) => f.required).length > 0 && <Badge>{s.fields.filter((f) => f.required).length} required</Badge>}
                    </span>
                    <span className="at-type-cta xs">{s.id === subId ? 'Editing below ↓' : 'Edit form'} <ChevronRight size={12} /></span>
                  </button>
                ))}
                <button className="card at-type at-type-add" onClick={() => setSubEdit('new')}><Plus size={18} /><b className="small">New subcategory</b><span className="xs muted">e.g. {cat.name.match(/vehicle/i) ? 'Electric scooter' : cat.name.match(/it/i) ? 'Tablet' : 'a new kind of item'}</span></button>
              </div>
              {!sub && subs.length > 0 && <p className="xs muted"><Lightbulb size={12} style={{ display: 'inline', verticalAlign: -2 }} /> Pick a subcategory to see and change the questions its Add-asset form asks.</p>}

              {/* ---------------- type editor */}
              {sub && (
                <div className="at-editor" id="at-editor">
                  <div className="card">
                    <div className="card-head">
                      <h3>Details asked for a {sub.name}</h3>
                      <button className="btn btn-sm" onClick={() => setSubEdit(sub)}><Settings2 size={14} /> Subcategory settings</button>
                      <button className="btn btn-primary btn-sm" onClick={() => setFieldEdit('new')}><Plus size={14} /> Add a detail</button>
                    </div>
                    <div className="card-body stack-sm">
                      <details className="at-base">
                        <summary className="xs">Always asked for every asset ({BASE_FIELDS.length}) — you don’t need to add these</summary>
                        <div className="row-wrap" style={{ gap: 4, marginTop: 6 }}>{BASE_FIELDS.map((b) => <span key={b} className="chip-static xs">{b}</span>)}</div>
                      </details>
                      {sub.fields.length === 0 && <Empty small icon={<ListChecks size={18} />} title={`No extra details for ${sub.name} yet`}><p className="xs muted">Add what your team needs to record — or pick a suggestion below.</p></Empty>}
                      {sub.fields.map((f, i) => {
                        const k = kindOf(f.type);
                        const n = filled(f.key);
                        return (
                          <div key={f.id} className="at-field">
                            <span className="at-field-kind" title={k.name}>{k.icon}</span>
                            <span className="grow" style={{ minWidth: 0 }}>
                              <b className="small">{f.label}{f.unit ? ` (${f.unit})` : ''}</b>
                              <span className="xs muted" style={{ display: 'block' }}>{k.name}{f.options?.length ? ` · ${f.options.slice(0, 3).join(', ')}${f.options.length > 3 ? '…' : ''}` : ''}{n ? ` · filled on ${n} asset${n > 1 ? 's' : ''}` : ''}</span>
                            </span>
                            {f.required ? <Badge tone="warning">Required</Badge> : <span className="xs muted hide-sm">Optional</span>}
                            {f.showInList && <span className="muted hide-sm" title="Shown as a column in the asset list"><Eye size={14} /></span>}
                            <span className="row" style={{ gap: 0 }}>
                              <button className="btn btn-ghost btn-xs btn-icon" aria-label={`Move ${f.label} up`} disabled={i === 0} onClick={() => move(i, -1)}><ArrowUp size={13} /></button>
                              <button className="btn btn-ghost btn-xs btn-icon" aria-label={`Move ${f.label} down`} disabled={i === sub.fields.length - 1} onClick={() => move(i, 1)}><ArrowDown size={13} /></button>
                              <button className="btn btn-ghost btn-xs btn-icon" aria-label={`Edit ${f.label}`} onClick={() => setFieldEdit(f)}><Edit3 size={13} /></button>
                              <button className="btn btn-ghost btn-xs btn-icon" aria-label={`Remove ${f.label}`} onClick={() => setDel({ title: `Remove “${f.label}”?`, message: n ? `The ${sub.name} form stops asking for it. ${n} asset${n > 1 ? 's already have' : ' already has'} a value — it is kept in exports and history, just no longer shown on the form.` : `The ${sub.name} form stops asking for it. No asset has a value yet.`, run: () => saveSub({ ...sub, fields: sub.fields.filter((x) => x.id !== f.id) }, `removed detail ${f.label}`) })}><Trash2 size={13} /></button>
                            </span>
                          </div>
                        );
                      })}
                      {suggestionsFor(sub).length > 0 && (
                        <div className="at-suggest">
                          <span className="xs muted"><Sparkles size={12} style={{ display: 'inline', verticalAlign: -2 }} /> Suggested — click to add:</span>
                          <div className="row-wrap" style={{ gap: 6 }}>{suggestionsFor(sub).map((s) => <button key={s.label} className="chip-toggle" onClick={() => quickAdd(s)}><Plus size={12} /> {s.label}</button>)}</div>
                        </div>
                      )}
                    </div>
                  </div>
                  <FormPreview sub={sub} />
                </div>
              )}
            </>
          )}
        </section>
      </div>

      {catEdit && <CategoryDrawer cat={catEdit === 'new' ? undefined : catEdit} onClose={() => setCatEdit(null)} onSaved={(id) => { setCatId(id); setSubId(undefined); }} />}
      {subEdit && cat && <TypeDrawer sub={subEdit === 'new' ? undefined : subEdit} cat={cat} onClose={() => setSubEdit(null)} onSaved={(id) => setSubId(id)} />}
      {fieldEdit && sub && <DetailDrawer sub={sub} field={fieldEdit === 'new' ? undefined : fieldEdit} onClose={() => setFieldEdit(null)} onSave={(f, isNew) => { saveSub({ ...sub, fields: isNew ? [...sub.fields, f] : sub.fields.map((x) => (x.id === f.id ? f : x)) }, `${isNew ? 'added' : 'edited'} detail ${f.label}`); toast({ type: 'success', title: isNew ? `“${f.label}” added` : 'Detail updated', message: `The ${sub.name} form updates straight away` }); }} />}
      <ConfirmDialog open={!!del} title={del?.title ?? ''} message={del?.message ?? ''} confirmLabel="Remove" onConfirm={() => { del?.run(); toast({ type: 'success', title: 'Removed' }); }} onClose={() => setDel(null)} />
    </div>
  );
}

// ---------------------------------------------------------------- live preview of the Add-asset form
function PreviewInput({ f }: { f: FieldDef }) {
  if (f.type === 'boolean') return <label className="check"><input type="checkbox" disabled /> <span>{f.label}</span></label>;
  if (f.type === 'select') return <select className="select" disabled><option>{f.options?.[0] ? `Choose — ${f.options.slice(0, 3).join(' / ')}` : 'Choose…'}</option></select>;
  if (f.type === 'multiselect') return <div className="row-wrap" style={{ gap: 4 }}>{(f.options ?? ['Option']).slice(0, 4).map((o) => <span key={o} className="chip-static xs">{o}</span>)}</div>;
  if (f.type === 'textarea') return <textarea className="textarea" disabled rows={2} />;
  if (f.type === 'currency') return <div className="input-group"><span className="addon">₹</span><input className="input" disabled placeholder="0" /></div>;
  return <input className="input" disabled type={f.type === 'date' ? 'date' : 'text'} placeholder={f.unit ? f.unit : ''} />;
}
function FormPreview({ sub }: { sub: Subcategory }) {
  const sections = useMemo(() => {
    const m = new Map<string, FieldDef[]>();
    sub.fields.forEach((f) => m.set(f.section || 'Specifications', [...(m.get(f.section || 'Specifications') ?? []), f]));
    return [...m.entries()];
  }, [sub.fields]);
  return (
    <div className="card at-preview">
      <div className="card-head"><Eye size={15} /><h3>Preview</h3><span className="xs muted">What people see when adding a {sub.name}</span></div>
      <div className="card-body stack-sm">
        <div className="at-preview-base xs muted">Asset name · Serial number · Branch & location · Custodian · Purchase…</div>
        {sections.length === 0 && <p className="xs muted">No extra details — the form asks only the standard questions.</p>}
        {sections.map(([sec, fs]) => (
          <div key={sec} className="stack-sm">
            <span className="form-section" style={{ margin: 0 }}>{sec} — {sub.name}</span>
            {fs.map((f) => (
              <div key={f.id} className="field" style={{ marginBottom: 2 }}>
                {f.type !== 'boolean' && <span className="field-label">{f.label}{f.unit ? ` (${f.unit})` : ''}{f.required && <span className="req">*</span>}</span>}
                <PreviewInput f={f} />
                {f.helpText && <span className="field-hint">{f.helpText}</span>}
              </div>
            ))}
          </div>
        ))}
        {sub.requiresCalibration && <p className="xs muted"><Info size={11} style={{ display: 'inline', verticalAlign: -1 }} /> Calibration is tracked every {sub.calibrationMonths} months for this subcategory.</p>}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- add / edit a detail
function DetailDrawer({ sub, field, onClose, onSave }: { sub: Subcategory; field?: FieldDef; onClose: () => void; onSave: (f: FieldDef, isNew: boolean) => void }) {
  const [type, setType] = useState<FieldType>(field?.type ?? 'text');
  const [lab, setLab] = useState(field?.label ?? '');
  const [help, setHelp] = useState(field?.helpText ?? '');
  const [unit, setUnit] = useState(field?.unit ?? '');
  const [opts, setOpts] = useState<string[]>(field?.options ?? []);
  const [optIn, setOptIn] = useState('');
  const [required, setRequired] = useState(field?.required ?? false);
  const [showInList, setShowInList] = useState(field?.showInList ?? false);
  const [searchable, setSearchable] = useState(field?.searchable ?? false);
  const [section, setSection] = useState(field?.section ?? 'Specifications');
  const [err, setErr] = useState<Record<string, string | undefined>>({});
  const sections = [...new Set(['Specifications', ...sub.fields.map((f) => f.section).filter(Boolean)])];
  const needsOpts = type === 'select' || type === 'multiselect';
  const key = field?.key ?? keyOf(lab);
  const addOpt = () => {
    const o = optIn.trim();
    if (!o) return;
    if (opts.some((x) => x.toLowerCase() === o.toLowerCase())) { setErr({ ...err, opts: `“${o}” is already in the list` }); return; }
    if (o.length > 40) { setErr({ ...err, opts: 'Keep each choice under 40 characters' }); return; }
    setOpts([...opts, o]); setOptIn(''); setErr({ ...err, opts: undefined });
  };
  const save = () => {
    const e: Record<string, string | undefined> = {};
    const l = lab.trim();
    if (l.length < 2) e.lab = 'Give the detail a name (at least 2 characters)';
    else if (!/\p{L}/u.test(l)) e.lab = 'Use letters in the name';
    else if (!field && RESERVED.includes(keyOf(l))) e.lab = 'Every asset already asks for this — no need to add it';
    else if (sub.fields.some((f) => f.id !== field?.id && (f.key === keyOf(l) || f.label.toLowerCase() === l.toLowerCase()))) e.lab = `${sub.name} already has a detail with this name`;
    if (needsOpts && opts.length < 2) e.opts = 'Add at least 2 choices';
    if (unit.length > 12) e.unit = 'Keep the unit short, e.g. kg, kVA, hrs';
    setErr(e);
    if (Object.values(e).some(Boolean)) return;
    onSave({ id: field?.id ?? uid('fd'), key, label: l, type, required, section: section.trim() || 'Specifications', unit: type === 'number' && unit.trim() ? unit.trim() : undefined, helpText: help.trim() || undefined, showInList, searchable, options: needsOpts ? opts : undefined }, !field);
    onClose();
  };
  const preview: FieldDef = { id: 'p', key, label: lab || kindOf(type).placeholder.replace('e.g. ', ''), type, required, section, unit: unit || undefined, helpText: help || undefined, options: opts.length ? opts : undefined };
  return (
    <Drawer open onClose={onClose} title={field ? `Edit “${field.label}”` : `Add a detail to ${sub.name}`} icon={<span className="icon-tile sm"><ListChecks size={17} /></span>}>
      <div className="stack">
        <div className="stack-sm">
          <b className="small">1. What kind of answer?</b>
          <div className="at-kinds" role="radiogroup" aria-label="Kind of answer">
            {KINDS.map((k) => (
              <button key={k.type} type="button" role="radio" aria-checked={type === k.type} className={cx('at-kind', type === k.type && 'on')} onClick={() => setType(k.type)}>
                <span className="at-kind-icon">{k.icon}</span><b className="small">{k.name}</b><span className="xs muted">{k.example}</span>
                {type === k.type && <Check size={14} className="at-kind-check" />}
              </button>
            ))}
          </div>
        </div>
        <div className="stack-sm">
          <b className="small">2. What should the form ask?</b>
          <Field label="Question / detail name" required error={err.lab}><Input autoFocus value={lab} maxLength={50} invalid={!!err.lab} placeholder={kindOf(type).placeholder} onChange={(e) => { setLab(e.target.value); setErr({ ...err, lab: undefined }); }} /></Field>
          {needsOpts && (
            <Field label="Choices people can pick" required error={err.opts} hint="Type a choice and press Enter">
              <div className="stack-sm">
                <div className="row-wrap" style={{ gap: 6 }}>
                  {opts.map((o, i) => <span key={o} className="chip-static xs at-opt">{o}<button type="button" aria-label={`Remove ${o}`} onClick={() => setOpts(opts.filter((_, j) => j !== i))}><X size={11} /></button></span>)}
                  {!opts.length && <span className="xs muted">No choices yet</span>}
                </div>
                <div className="row" style={{ gap: 6 }}>
                  <Input value={optIn} maxLength={40} placeholder="e.g. Diesel" aria-label="New choice" onChange={(e) => setOptIn(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addOpt(); } }} />
                  <button type="button" className="btn btn-sm" onClick={addOpt}><Plus size={14} /> Add</button>
                </div>
              </div>
            </Field>
          )}
          {type === 'number' && <Field label="Unit (optional)" error={err.unit} hint="Shown next to the number, e.g. kg, kVA, hrs, km"><Input value={unit} maxLength={12} onChange={(e) => setUnit(e.target.value)} placeholder="e.g. kVA" /></Field>}
          <Field label="Tip under the field (optional)" hint="Helps people fill it correctly"><Textarea value={help} maxLength={140} rows={2} onChange={(e) => setHelp(e.target.value)} placeholder="e.g. Printed on the sticker behind the machine" /></Field>
        </div>
        <div className="stack-sm">
          <b className="small">3. Rules</b>
          <Checkbox checked={required} onChange={setRequired}><b>Required</b> — people must fill this before saving</Checkbox>
          <Checkbox checked={showInList} onChange={setShowInList}><b>Show in the asset list</b> — as a column people can sort and filter</Checkbox>
          <Checkbox checked={searchable} onChange={setSearchable}><b>Find assets by it</b> — included in the search box</Checkbox>
        </div>
        <details className="at-adv">
          <summary className="small">Advanced</summary>
          <div className="stack-sm" style={{ marginTop: 8 }}>
            <Field label="Group heading on the form" hint="Details with the same heading appear together">
              <Input list="at-sections" value={section} maxLength={30} onChange={(e) => setSection(e.target.value)} />
              <datalist id="at-sections">{sections.map((s) => <option key={s} value={s} />)}</datalist>
            </Field>
            <p className="xs muted">Column name in Excel exports & imports: <code>{key || '—'}</code>{field ? ' (fixed, so old exports still match)' : ''}</p>
          </div>
        </details>
        <div className="card card-pad at-mini">
          <span className="xs muted" style={{ display: 'block', marginBottom: 6 }}><Eye size={12} style={{ display: 'inline', verticalAlign: -2 }} /> How it will look</span>
          <div className="field">
            {type !== 'boolean' && <span className="field-label">{preview.label}{preview.unit ? ` (${preview.unit})` : ''}{required && <span className="req">*</span>}</span>}
            <PreviewInput f={preview} />
            {help && <span className="field-hint">{help}</span>}
          </div>
        </div>
        <div className="row" style={{ justifyContent: 'flex-end', gap: 8 }}>
          <button className="btn" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" onClick={save}>{field ? 'Save changes' : 'Add detail'}</button>
        </div>
      </div>
    </Drawer>
  );
}

// ---------------------------------------------------------------- category
function CategoryDrawer({ cat, onClose, onSaved }: { cat?: Category; onClose: () => void; onSaved: (id: string) => void }) {
  const db = useDb();
  const toast = useToast();
  const [name, setName] = useState(cat?.name ?? '');
  const [icon, setIcon] = useState(cat?.icon ?? 'package');
  const [prefix, setPrefix] = useState(cat?.codePrefix ?? '');
  const [touched, setTouched] = useState(!!cat);
  const [err, setErr] = useState<Record<string, string | undefined>>({});
  const shared = db.categories.find((c) => c.id !== cat?.id && c.codePrefix === prefix && prefix.length >= 2);
  const auto = (n: string) => n.split(/[\s&]+/).filter(Boolean).map((w) => w[0]).join('').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 3) || 'AST';
  const save = () => {
    const e: Record<string, string | undefined> = {};
    const n = name.trim();
    if (n.length < 2 || !/\p{L}/u.test(n)) e.name = 'Enter a category name (at least 2 letters)';
    else if (db.categories.some((c) => c.id !== cat?.id && c.name.toLowerCase() === n.toLowerCase())) e.name = 'A category with this name already exists';
    if (!/^[A-Z]{2,5}$/.test(prefix)) e.prefix = '2–5 capital letters, e.g. IT';
    setErr(e);
    if (Object.values(e).some(Boolean)) return;
    const row: Category = { ...(cat ?? { sortOrder: Math.max(0, ...db.categories.map((c) => c.sortOrder)) + 1 } as Category), id: cat?.id ?? uid('cat'), name: n, icon, codePrefix: prefix };
    upsert('categories', row, 'Category', row.name);
    toast({ type: 'success', title: cat ? 'Category updated' : 'Category created', message: cat ? undefined : 'Now add its subcategories (kinds of items it holds)' });
    onSaved(row.id); onClose();
  };
  return (
    <Drawer open onClose={onClose} title={cat ? `Edit ${cat.name}` : 'New category'} icon={<span className="icon-tile sm"><Layers size={17} /></span>}>
      <div className="stack">
        <Field label="Category name" required error={err.name} hint="A group of similar assets, e.g. Medical Equipment, Vehicles"><Input autoFocus value={name} maxLength={40} invalid={!!err.name} onChange={(e) => { setName(e.target.value); setErr({ ...err, name: undefined }); if (!touched) setPrefix(auto(e.target.value)); }} placeholder="e.g. Kitchen equipment" /></Field>
        <div className="field">
          <span className="field-label">Icon</span>
          <div className="at-icons" role="radiogroup" aria-label="Icon">
            {ICONS.map((i) => <button key={i} type="button" role="radio" aria-checked={icon === i} aria-label={i} title={i} className={cx('at-icon', icon === i && 'on')} onClick={() => setIcon(i)}><CatIcon name={i} size={18} /></button>)}
          </div>
        </div>
        <Field label="Asset ID starts with" required error={err.prefix} hint={shared ? `Also used by ${shared.name} — both share one running number` : cat ? 'Changing it affects new assets only — existing IDs and labels stay the same' : 'Suggested from the name — you can change it'}>
          <div className="row" style={{ gap: 10 }}>
            <Input value={prefix} maxLength={5} invalid={!!err.prefix} style={{ width: 110 }} onChange={(e) => { setPrefix(e.target.value.toUpperCase().replace(/[^A-Z]/g, '')); setTouched(true); setErr({ ...err, prefix: undefined }); }} />
            <span className="small muted">New assets get IDs like <b className="mono">{prefix ? sampleId(db, prefix) : '—'}</b>, <b className="mono">{prefix ? sampleId(db, prefix, 2) : '—'}</b>…</span>
          </div>
        </Field>
        <div className="card card-pad row" style={{ gap: 12 }}><span className="icon-tile lg"><CatIcon name={icon} size={24} /></span><span><b>{name || 'Category name'}</b><span className="xs muted" style={{ display: 'block' }}>This is how it appears when adding an asset</span></span></div>
        <div className="row" style={{ justifyContent: 'flex-end', gap: 8 }}><button className="btn" onClick={onClose}>Cancel</button><button className="btn btn-primary" onClick={save}>{cat ? 'Save changes' : 'Create category'}</button></div>
      </div>
    </Drawer>
  );
}

// ---------------------------------------------------------------- type (subcategory)
function TypeDrawer({ sub, cat, onClose, onSaved }: { sub?: Subcategory; cat: Category; onClose: () => void; onSaved: (id: string) => void }) {
  const db = useDb();
  const toast = useToast();
  const sibling = db.subcategories.find((s) => s.categoryId === cat.id);
  const base = sub ?? sibling;
  const [name, setName] = useState(sub?.name ?? '');
  const [cal, setCal] = useState(sub?.requiresCalibration ?? false);
  const [calM, setCalM] = useState(String(sub?.calibrationMonths ?? 12));
  const [life, setLife] = useState(String(base?.usefulLifeYears ?? 5));
  const [method, setMethod] = useState<'slm' | 'wdv'>(base?.booksMethod ?? 'slm');
  const [rate, setRate] = useState(String(base?.booksRate ?? 0));
  const [block, setBlock] = useState(base?.itBlockId ?? db.itBlocks[0]?.id ?? '');
  const [err, setErr] = useState<Record<string, string | undefined>>({});
  const save = () => {
    const e: Record<string, string | undefined> = {};
    const n = name.trim();
    if (n.length < 2 || !/\p{L}/u.test(n)) e.name = 'Enter a subcategory name (at least 2 letters)';
    else if (db.subcategories.some((s) => s.id !== sub?.id && s.categoryId === cat.id && s.name.toLowerCase() === n.toLowerCase())) e.name = `${cat.name} already has this subcategory`;
    if (cal && !(Number(calM) >= 1 && Number(calM) <= 120)) e.calM = 'Between 1 and 120 months';
    if (!(Number(life) >= 1 && Number(life) <= 100)) e.life = 'Between 1 and 100 years';
    if (method === 'wdv' && !(Number(rate) > 0 && Number(rate) <= 100)) e.rate = 'Between 1 and 100%';
    setErr(e);
    if (Object.values(e).some(Boolean)) return;
    const row: Subcategory = { ...(sub ?? { fields: [] } as unknown as Subcategory), id: sub?.id ?? uid('sub'), categoryId: cat.id, name: n, requiresCalibration: cal, calibrationMonths: cal ? Number(calM) : undefined, usefulLifeYears: Number(life), booksMethod: method, booksRate: method === 'wdv' ? Number(rate) : Math.round((95 / Number(life)) * 100) / 100, itBlockId: block };
    upsert('subcategories', row, 'Subcategory', row.name);
    toast({ type: 'success', title: sub ? 'Subcategory updated' : `“${n}” added to ${cat.name}`, message: sub ? undefined : 'Next: add the details its form should ask' });
    onSaved(row.id); onClose();
  };
  return (
    <Drawer open onClose={onClose} title={sub ? `${sub.name} — settings` : `New subcategory in ${cat.name}`} icon={<span className="icon-tile sm"><Settings2 size={17} /></span>}>
      <div className="stack">
        <Field label="Subcategory name" required error={err.name} hint={`A kind of item in ${cat.name}`}><Input autoFocus value={name} maxLength={40} invalid={!!err.name} onChange={(e) => { setName(e.target.value); setErr({ ...err, name: undefined }); }} placeholder="e.g. Tablet, Ventilator, Forklift" /></Field>
        <div className="card card-pad stack-sm">
          <Checkbox checked={cal} onChange={setCal}><b>Needs regular calibration</b> — e.g. measuring instruments, medical devices</Checkbox>
          {cal && <Field label="Calibrate every (months)" error={err.calM}><Input value={calM} inputMode="numeric" maxLength={3} style={{ width: 110 }} onChange={(e) => setCalM(e.target.value.replace(/\D/g, ''))} /></Field>}
        </div>
        <details className="at-adv" open={!sub && !sibling}>
          <summary className="small">Depreciation — for your finance team {sibling && !sub ? <span className="xs muted">(copied from {sibling.name}; change if needed)</span> : null}</summary>
          <div className="stack-sm" style={{ marginTop: 8 }}>
            <Field label="How many years is it used?" error={err.life} hint="Its useful life — value goes down over this period"><Input value={life} inputMode="numeric" maxLength={3} style={{ width: 110 }} onChange={(e) => setLife(e.target.value.replace(/\D/g, ''))} /></Field>
            <Field label="How value goes down (company books)">
              <Select value={method} onChange={(e) => setMethod(e.target.value as 'slm' | 'wdv')}>
                <option value="slm">Same amount every year (straight line)</option>
                <option value="wdv">A fixed % of the remaining value each year (WDV)</option>
              </Select>
            </Field>
            {method === 'wdv' && <Field label="% per year" error={err.rate}><Input value={rate} inputMode="decimal" maxLength={6} style={{ width: 110 }} onChange={(e) => setRate(e.target.value.replace(/[^\d.]/g, ''))} /></Field>}
            <Field label="Income-Tax group" hint="Sets the tax depreciation rate — ask your accountant if unsure">
              <Select value={block} onChange={(e) => setBlock(e.target.value)}>{db.itBlocks.map((b) => <option key={b.id} value={b.id}>{b.description} — {b.rate}%</option>)}</Select>
            </Field>
          </div>
        </details>
        <div className="row" style={{ justifyContent: 'flex-end', gap: 8 }}><button className="btn" onClick={onClose}>Cancel</button><button className="btn btn-primary" onClick={save}>{sub ? 'Save changes' : 'Add subcategory'}</button></div>
      </div>
    </Drawer>
  );
}


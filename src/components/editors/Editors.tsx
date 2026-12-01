import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import {
  ArrowLeftRight, BellRing, CalendarCheck, ClipboardList, FileText, Gauge, IndianRupee, LogIn, LogOut, Phone, RefreshCw, Send, ShieldCheck, ToggleRight, UserCheck, Wrench, PlusSquare,
} from 'lucide-react';
import { FormDrawer, type FieldSpec } from '../ui/EntityForm';
import { FileDrop, type PickedFile } from '../ui/Form';
import { ContactSelect, CustomDates } from '../ui/Pickers';
import { useToast } from '../ui/Toast';
import { AssetEditor } from './AssetEditor';
import { opt, RECURRENCE } from './options';
import { getDb, setDb, useDb } from '../../lib/store';
import { currentUserId, useCurrentUser } from '../../lib/session';
import {
  ActionError, assignCustodian, changeStatus, checkinAsset, checkoutAsset, completeObligation, createRequest, mapContact, renewCoverage, saveAddition,
  saveCalibration, saveCoverage, saveDoc, addDocVersion, saveExpense, saveObligation, saveService, saveTask, transferAssets, upsert,
} from '../../lib/actions';
import { addDays, addMonths, today, uid } from '../../lib/utils';
import { DOC_CATEGORIES, OBLIGATION_TYPES } from '../../data/masters';
import type {
  Asset, Checkout, Coverage, CoverageType, DocOwnerType, Doc, Expense, MaintenanceSchedule, Obligation, RequestType, ServiceLog, Task, CalibrationRecord, Addition,
} from '../../lib/types';

export type EditorState =
  | { kind: 'asset'; asset?: Asset; preset?: Partial<Asset> }
  | { kind: 'coverage'; assetId?: string; coverage?: Coverage; type?: CoverageType }
  | { kind: 'renewCoverage'; coverage: Coverage }
  | { kind: 'obligation'; assetId?: string; obligation?: Obligation; preset?: Partial<Obligation> }
  | { kind: 'completeObligation'; obligation: Obligation }
  | { kind: 'task'; assetId?: string; task?: Task }
  | { kind: 'document'; ownerType?: DocOwnerType; ownerId?: string; doc?: Doc; category?: string }
  | { kind: 'docVersion'; doc: Doc }
  | { kind: 'service'; assetId?: string; log?: ServiceLog; scheduleId?: string }
  | { kind: 'schedule'; assetId?: string; schedule?: MaintenanceSchedule }
  | { kind: 'calibration'; assetId?: string; record?: CalibrationRecord }
  | { kind: 'expense'; assetId?: string; expense?: Expense }
  | { kind: 'mapContact'; assetId: string }
  | { kind: 'status'; assetId: string }
  | { kind: 'transfer'; assetIds?: string[] }
  | { kind: 'assign'; assetId: string }
  | { kind: 'checkout'; assetId?: string }
  | { kind: 'checkin'; checkout: Checkout }
  | { kind: 'request'; type?: RequestType; assetId?: string }
  | { kind: 'addition'; assetId?: string; addition?: Addition };

const Ctx = createContext<{ open: (s: EditorState) => void }>({ open: () => {} });
export const useEditors = () => useContext(Ctx);

type V = Record<string, unknown>;
const POLICY_TYPES = ['Fire & allied perils', 'Machinery breakdown', 'Electronic equipment', 'Motor — private car', 'Motor — goods carrying', 'Burglary', 'Marine transit', 'Other'];
/** Reminder types that involve paying money — only these ask for an amount. */
const MONEY_TYPES = ['insurance_premium', 'amc_renewal', 'subscription_renewal', 'tax', 'puc', 'registration', 'licence', 'bill', 'custom'];
const OTHER = '__other';
const fmt12 = (t?: string) => { if (!t) return ''; const [h, m] = t.split(':').map(Number); return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`; };
const customDatesField = (): FieldSpec<V> => ({
  key: 'customDates', label: 'Repeat on', type: 'custom', showIf: (v) => v.recurrence === 'custom',
  render: (val, set, v) => <CustomDates value={(val as string[] | undefined) ?? []} onChange={set} after={`${v.dueDate ?? ''}T${v.dueTime || '00:00'}`} />,
  validate: (val, v) => { const xs = (val as string[] | undefined) ?? []; if (!xs.length) return 'Add at least one date & time'; if (xs.some((x) => x <= `${v.dueDate}T${v.dueTime || '00:00'}`)) return 'Every date must be after the first one'; return undefined; },
});
const contactField = (key: string, label: string, type: 'service_engineer' | 'insurance_agent' | 'technician' | 'account_manager' = 'service_engineer', extra: Partial<FieldSpec<V>> = {}): FieldSpec<V> => ({
  key, label, type: 'custom', render: (val, set, v) => <ContactSelect value={val as string | undefined} onChange={set} type={type} vendorId={v.vendorId as string | undefined} title={label} />, ...extra,
});
const CONTACT_PURPOSES = ['Service & repair', 'Breakdown service', 'AMC service', 'Insurance renewal & claims', 'Calibration', 'Warranty & replacements', 'Electrical maintenance', 'Supplier'];

export function EditorProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<EditorState | null>(null);
  const open = useCallback((s: EditorState) => setState(s), []);
  const value = useMemo(() => ({ open }), [open]);
  return (
    <Ctx.Provider value={value}>
      {children}
      {state && <ActiveEditor state={state} onClose={() => setState(null)} />}
    </Ctx.Provider>
  );
}

function ActiveEditor({ state, onClose }: { state: EditorState; onClose: () => void }) {
  const db = useDb();
  const user = useCurrentUser();
  const toast = useToast();
  const [file, setFile] = useState<PickedFile>();
  const [fileErr, setFileErr] = useState<string>();
  const ok = (title: string, message?: string) => { toast({ type: 'success', title, message }); onClose(); };
  const assetOpts = opt.assets(db, user);
  const assetName = (id?: string) => { const a = db.assets.find((x) => x.id === id); return a ? `${a.code} · ${a.name}` : ''; };
  const assetField = (preset?: string, filter?: (a: Asset) => boolean): FieldSpec<V> => ({
    key: 'assetId', label: 'Asset', type: 'select', required: true, full: true, disabled: !!preset,
    options: filter ? db.assets.filter((a) => !a.archived && filter(a)).map((a) => ({ value: a.id, label: `${a.code} · ${a.name}` })) : assetOpts,
  });

  switch (state.kind) {
    case 'asset':
      return <AssetEditor asset={state.asset} preset={state.preset} onClose={onClose} />;

    case 'coverage': {
      const c = state.coverage;
      const isNew = !c;
      const fields: FieldSpec<V>[] = [
        assetField(state.assetId ?? c?.assetId),
        { key: 'type', label: 'Type', type: 'select', required: true, options: [{ value: 'warranty', label: 'Warranty' }, { value: 'extended_warranty', label: 'Extended warranty' }, { value: 'amc', label: 'AMC — service visits' }, { value: 'cmc', label: 'CMC — comprehensive (parts + labour)' }, { value: 'insurance', label: 'Insurance policy' }] },
        { key: 'policyType', label: 'Policy type', type: 'select', required: true, options: POLICY_TYPES.map((p) => ({ value: p, label: p })), showIf: (v) => v.type === 'insurance' },
        { key: 'vendorId', label: 'Provider / insurer', type: 'select', required: true, options: (v) => opt.vendors(db, v.type === 'insurance' ? ['insurer'] : v.type === 'cmc' ? ['cmc_provider', 'amc_provider', 'supplier'] : undefined) },
        { key: 'number', label: 'Policy / contract no.', type: 'text', required: true },
        { key: 'startDate', label: 'Start date', type: 'date', required: true },
        { key: 'endDate', label: 'End date', type: 'date', required: true, validate: (val, v) => (val && v.startDate && String(val) <= String(v.startDate) ? 'Must be after the start date' : undefined) },
        { key: 'cost', label: 'Premium / contract value', type: 'currency', min: 0, showIf: (v) => v.type !== 'warranty' },
        { key: 'sumInsured', label: 'Sum insured', type: 'currency', min: 0, showIf: (v) => v.type === 'insurance' },
        { key: 'visitsPerYear', label: 'Service visits per year', type: 'number', min: 0, showIf: (v) => v.type === 'amc' || v.type === 'cmc' },
        contactField('contactId', 'Agent / service contact (optional)', 'service_engineer', { hint: 'The person you call for claims or service visits — pick or add one' }),
        { key: 'notes', label: 'Notes', type: 'textarea' },
        ...(isNew ? [
          { key: 'createRenewal', label: 'Renewal reminder', type: 'checkbox', hint: 'Remind the team before it expires' } as FieldSpec<V>,
          { key: 'remindDays', label: 'How many days before expiry', type: 'number', min: 1, required: (v: V) => !!v.createRenewal, showIf: (v: V) => !!v.createRenewal, validate: (x: unknown) => (Number(x) > 365 ? 'At most 365 days' : undefined) } as FieldSpec<V>,
          { key: 'remindTime', label: 'At what time', type: 'time', required: (v: V) => !!v.createRenewal, showIf: (v: V) => !!v.createRenewal } as FieldSpec<V>,
        ] : []),
      ];
      const init: V = c ? { ...c } : { assetId: state.assetId, type: state.type ?? 'warranty', startDate: today(), endDate: addMonths(today(), 12), createRenewal: true, remindDays: state.type === 'insurance' ? 30 : 15, remindTime: '09:00', number: '' };
      return (
        <FormDrawer<V> open onClose={onClose} title={isNew ? 'Add coverage' : 'Edit coverage'} icon={<span className="icon-tile sm"><ShieldCheck size={17} /></span>}
          fields={fields} initial={init} submitLabel={isNew ? 'Add coverage' : 'Save'}
          after={(v) => (isNew && v.createRenewal && v.endDate && v.remindDays ? <p className="xs muted" style={{ marginTop: 12 }}>🔔 Reminder on {new Date(addDays(String(v.endDate), -Number(v.remindDays))).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}{v.remindTime ? ` at ${fmt12(String(v.remindTime))}` : ''} — added to Renewals & Reminders.</p> : null)}
          onSubmit={(v) => {
            const row: Coverage = {
              id: c?.id ?? uid('cov'), assetId: String(v.assetId), type: v.type as CoverageType, policyType: v.type === 'insurance' ? (v.policyType as string) : undefined,
              vendorId: v.vendorId as string, number: String(v.number).trim(), startDate: String(v.startDate), endDate: String(v.endDate),
              cost: v.cost === '' || v.cost === undefined ? undefined : Number(v.cost), sumInsured: v.sumInsured ? Number(v.sumInsured) : undefined,
              visitsPerYear: v.visitsPerYear ? Number(v.visitsPerYear) : undefined, notes: (v.notes as string) || undefined, contactId: (v.contactId as string) || undefined,
              supersededById: c?.supersededById, createdAt: c?.createdAt ?? new Date().toISOString(), createdBy: c?.createdBy ?? currentUserId(),
            };
            const rem = isNew && v.createRenewal ? { days: Number(v.remindDays), time: String(v.remindTime) } : false;
            saveCoverage(row, rem);
            ok(isNew ? 'Coverage added' : 'Coverage updated', rem ? `Reminder ${rem.days} days before expiry at ${fmt12(rem.time)} — see Renewals & Reminders` : undefined);
          }} />
      );
    }

    case 'renewCoverage': {
      const c = state.coverage;
      const len = Math.max(30, Math.round((new Date(c.endDate).getTime() - new Date(c.startDate).getTime()) / 86_400_000));
      return (
        <FormDrawer<V> open onClose={onClose} title={`Renew ${c.number}`} icon={<span className="icon-tile sm"><RefreshCw size={17} /></span>}
          fields={[
            { key: 'number', label: 'New policy / contract no.', type: 'text', required: true, full: true },
            { key: 'startDate', label: 'Start date', type: 'date', required: true },
            { key: 'endDate', label: 'End date', type: 'date', required: true },
            { key: 'cost', label: 'Premium / contract value', type: 'currency', min: 0, showIf: () => c.type !== 'warranty' },
            { key: 'sumInsured', label: 'Sum insured', type: 'currency', showIf: () => c.type === 'insurance' },
          ]}
          initial={{ number: '', startDate: addDays(c.endDate, 1), endDate: addDays(c.endDate, len + 1), cost: c.cost, sumInsured: c.sumInsured }}
          before={() => <p className="small muted" style={{ marginBottom: 14 }}>The current record moves to history, its renewal reminder closes and a new one is created for the new end date.</p>}
          submitLabel="Renew"
          onSubmit={(v) => {
            renewCoverage(c.id, { number: String(v.number), startDate: String(v.startDate), endDate: String(v.endDate), cost: v.cost ? Number(v.cost) : undefined, sumInsured: v.sumInsured ? Number(v.sumInsured) : undefined });
            ok('Coverage renewed', `Valid till ${new Date(String(v.endDate)).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}`);
          }} />
      );
    }

    case 'obligation': {
      const o = state.obligation;
      const isNew = !o;
      const saved = db.settings.reminderTypes ?? [];
      const typeOpts = [...OBLIGATION_TYPES.filter((t) => t.id !== 'custom').map((t) => ({ value: t.id, label: t.label })), ...saved.map((n) => ({ value: `c:${n}`, label: n })), { value: 'custom', label: '+ Custom — name your own' }];
      const typeId = (val: unknown) => (String(val ?? '').startsWith('c:') ? 'custom' : String(val ?? ''));
      const initType = o ? (o.type === 'custom' && o.customType && saved.includes(o.customType) ? `c:${o.customType}` : o.type) : state.preset?.type ?? 'custom';
      const init: V = o ? { ...o, type: initType, dueTime: o.dueTime ?? '09:00', customDates: o.customDates ?? [] } : {
        title: '', type: initType, assetId: state.assetId, dueDate: addDays(today(), 30), dueTime: '', recurrence: 'none', customDates: [], autoRenew: false, reminders: ['rp_7d', 'rp_1d'],
        notifyIds: [currentUserId()], ...state.preset,
      };
      return (
        <FormDrawer<V> open onClose={onClose} title={isNew ? 'Add renewal / reminder' : 'Edit renewal'} icon={<span className="icon-tile sm"><BellRing size={17} /></span>}
          fields={[
            { key: 'title', label: 'What’s it for', type: 'text', required: true, full: true, placeholder: 'e.g. PUC certificate — Innova, Fire NOC — Chakan' },
            { key: 'type', label: 'Type', type: 'select', required: true, options: typeOpts, hint: 'Sets sensible reminder times. Choose Custom to create your own type.', effect: (val) => ({ reminders: OBLIGATION_TYPES.find((t) => t.id === typeId(val))?.presets ?? ['rp_1d'] }) },
            { key: 'customType', label: 'Name this type', type: 'text', required: (v) => v.type === 'custom', showIf: (v) => v.type === 'custom', placeholder: 'e.g. Pest control, Lift AMC visit', hint: 'Saved — it shows in the Type list next time', validate: (x) => (OBLIGATION_TYPES.some((t) => t.label.toLowerCase() === String(x).trim().toLowerCase()) ? 'This type already exists in the list' : undefined) },
            { key: 'assetId', label: 'Linked asset', type: 'select', options: assetOpts, disabled: !!state.assetId, emptyLabel: 'None (company-level)' },
            { key: 'branchId', label: 'Branch', type: 'select', options: opt.branches(db), showIf: (v) => !v.assetId, emptyLabel: 'All / company' },
            { key: 'dueDate', label: 'Reminder date', type: 'date', required: true },
            { key: 'dueTime', label: 'Time', type: 'time', required: true },
            { key: 'amount', label: 'Amount to pay', type: 'currency', min: 0, showIf: (v) => MONEY_TYPES.includes(typeId(v.type)), hint: 'Optional — shown on the reminder and added to expenses when marked paid' },
            { key: 'recurrence', label: 'Repeats', type: 'select', required: true, options: RECURRENCE },
            customDatesField(),
            { key: 'autoRenew', label: 'Auto-renew', type: 'checkbox', hint: 'Auto-renews (remind to cancel if not needed)', showIf: (v) => ['subscription_renewal', 'amc_renewal', 'insurance_premium'].includes(typeId(v.type)) },
            { key: 'reminders', label: 'Remind', type: 'multiselect', options: opt.presets(db), hint: 'Defaults come from the type', validate: (val) => ((val as string[] | undefined)?.length ? undefined : 'Choose at least one reminder') },
            { key: 'notifyIds', label: 'Who gets reminded', type: 'multiselect', options: db.users.filter((u) => u.status === 'active' && u.role !== 'employee').map((u) => ({ value: u.id, label: u.name })), validate: (val) => ((val as string[] | undefined)?.length ? undefined : 'Choose at least one person') },
            contactField('contactId', 'Who to call (optional)', 'service_engineer', { hint: 'e.g. the insurance agent or AMC engineer — the renewal gets a Call button' }),
          ]}
          initial={init}
          onSubmit={(v) => {
            const tid = typeId(v.type);
            const customType = String(v.type).startsWith('c:') ? String(v.type).slice(2) : tid === 'custom' ? String(v.customType ?? '').trim() : undefined;
            const row: Obligation = {
              ...(o ?? { status: 'open', createdAt: new Date().toISOString(), createdBy: currentUserId() } as Obligation),
              id: o?.id ?? uid('obl'), title: String(v.title).trim(), type: tid as Obligation['type'], customType, assetId: (v.assetId as string) || undefined,
              branchId: v.assetId ? db.assets.find((a) => a.id === v.assetId)?.branchId : (v.branchId as string) || undefined, dueDate: String(v.dueDate), dueTime: String(v.dueTime),
              amount: MONEY_TYPES.includes(tid) && v.amount ? Number(v.amount) : undefined, recurrence: v.recurrence as Obligation['recurrence'],
              customDates: v.recurrence === 'custom' ? (v.customDates as string[]) : undefined, autoRenew: !!v.autoRenew,
              reminders: v.reminders as string[], notifyIds: v.notifyIds as string[], contactId: (v.contactId as string) || undefined,
            };
            saveObligation(row);
            const isNewType = !!customType && !saved.some((x) => x.toLowerCase() === customType.toLowerCase());
            if (isNewType) setDb((d) => ({ ...d, settings: { ...d.settings, reminderTypes: [...(d.settings.reminderTypes ?? []), customType!] } }));
            ok(isNew ? 'Renewal added' : 'Renewal updated', isNewType ? `“${customType}” saved as a reminder type` : row.title);
          }} />
      );
    }

    case 'completeObligation': {
      const o = state.obligation;
      return (
        <FormDrawer<V> open onClose={onClose} title="Mark renewed / paid" icon={<span className="icon-tile sm"><CalendarCheck size={17} /></span>}
          fields={[
            { key: 'paidOn', label: 'Renewed / paid on', type: 'date', required: true, validate: (val) => (String(val) > today() ? 'Cannot be in the future' : undefined) },
            { key: 'amount', label: 'Amount paid', type: 'currency', min: 0, hint: o.assetId ? 'Added to the asset’s expenses' : undefined },
            { key: 'note', label: 'Note / receipt no.', type: 'text', full: true },
          ]}
          initial={{ paidOn: today(), amount: o.amount ?? '', note: '' }}
          before={() => <p className="small" style={{ marginBottom: 14 }}><b>{o.title}</b><br /><span className="muted">{o.recurrence !== 'none' ? 'The next occurrence will be created automatically.' : 'This is a one-off item.'} Pending reminders are cancelled.</span></p>}
          after={() => o.assetId ? <div className="field" style={{ marginTop: 14 }}><span className="field-label">Proof document <span className="opt">(optional)</span></span><FileDrop value={file} onChange={setFile} /></div> : null}
          submitLabel="Mark renewed"
          onSubmit={(v) => {
            const next = completeObligation(o.id, { paidOn: String(v.paidOn), amount: v.amount ? Number(v.amount) : undefined, note: (v.note as string) || undefined });
            if (file && o.assetId) saveDoc({ id: uid('doc'), title: `Receipt — ${o.title}`, category: 'Other', ownerType: 'asset', ownerId: o.assetId, tags: [], versions: [], createdAt: new Date().toISOString(), createdBy: currentUserId(), issueDate: String(v.paidOn), number: (v.note as string) || undefined }, file);
            ok('Marked renewed', next ? `Next due ${new Date(next.dueDate).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}` : undefined);
          }} />
      );
    }

    case 'task': {
      const t = state.task;
      const isNew = !t;
      const assignees = db.users.filter((u) => u.status === 'active').map((u) => ({ value: u.id, label: `${u.name} — ${db.roles.find((r) => r.id === u.role)?.name}` }));
      return (
        <FormDrawer<V> open onClose={onClose} title={isNew ? 'Add task' : 'Edit task'} icon={<span className="icon-tile sm"><ClipboardList size={17} /></span>}
          fields={[
            { key: 'title', label: 'Title', type: 'text', required: true, full: true },
            { key: 'description', label: 'Description', type: 'textarea' },
            { key: 'assetId', label: 'Linked asset', type: 'select', options: assetOpts, disabled: !!state.assetId, emptyLabel: 'None' },
            { key: 'assigneeId', label: 'Assign to', type: 'select', required: true, options: assignees },
            { key: 'dueDate', label: 'Due date', type: 'date', required: true },
            { key: 'dueTime', label: 'Time', type: 'time', required: true },
            { key: 'priority', label: 'Priority', type: 'select', required: true, options: [{ value: 'low', label: 'Low' }, { value: 'medium', label: 'Medium' }, { value: 'high', label: 'High' }] },
            ...(!isNew ? [{ key: 'status', label: 'Status', type: 'select', required: true, options: [{ value: 'pending', label: 'Pending' }, { value: 'in_progress', label: 'In progress' }, { value: 'done', label: 'Done' }, { value: 'cancelled', label: 'Cancelled' }] } as FieldSpec<V>] : []),
            { key: 'recurrence', label: 'Repeats', type: 'select', required: true, options: RECURRENCE, hint: 'Next task is created when this one is done' },
            customDatesField(),
            { key: 'reminders', label: 'Remind', type: 'multiselect', options: opt.presets(db) },
          ]}
          initial={t ? { ...t, dueTime: t.dueTime ?? '09:00', customDates: t.customDates ?? [] } : { title: '', assetId: state.assetId, assigneeId: currentUserId(), dueDate: addDays(today(), 3), dueTime: '', priority: 'medium', recurrence: 'none', customDates: [], reminders: ['rp_1d'] }}
          onSubmit={(v) => {
            const row: Task = {
              ...(t ?? { status: 'pending', createdAt: new Date().toISOString(), createdBy: currentUserId() } as Task),
              id: t?.id ?? uid('tsk'), title: String(v.title).trim(), description: (v.description as string) || undefined, assetId: (v.assetId as string) || undefined,
              assigneeId: v.assigneeId as string, dueDate: String(v.dueDate), dueTime: (v.dueTime as string) || undefined, priority: v.priority as Task['priority'],
              status: (v.status as Task['status']) ?? t?.status ?? 'pending', recurrence: v.recurrence as Task['recurrence'], customDates: v.recurrence === 'custom' ? (v.customDates as string[]) : undefined, reminders: (v.reminders as string[]) ?? [],
              completedAt: v.status === 'done' ? t?.completedAt ?? new Date().toISOString() : undefined,
            };
            saveTask(row);
            ok(isNew ? 'Task created' : 'Task updated', db.users.find((u) => u.id === row.assigneeId)?.name ? `Assigned to ${db.users.find((u) => u.id === row.assigneeId)?.name}` : undefined);
          }} />
      );
    }

    case 'document': {
      const d0 = state.doc;
      const isNew = !d0;
      const docCats = [...DOC_CATEGORIES.filter((c) => c !== 'Other'), ...(db.settings.docCategories ?? []), 'Other'];
      const ownerOpts = (type: string) => {
        switch (type) {
          case 'asset': return assetOpts;
          case 'vendor': return opt.vendors(db);
          case 'branch': return opt.branches(db);
          case 'compliance': return db.compliance.map((c) => ({ value: c.id, label: `${c.licenceType} — ${db.branches.find((b) => b.id === c.branchId)?.name}` }));
          default: return opt.users(db);
        }
      };
      return (
        <FormDrawer<V> open onClose={onClose} title={isNew ? 'Add document' : 'Edit document'} icon={<span className="icon-tile sm"><FileText size={17} /></span>}
          fields={[
            { key: 'ownerType', label: 'Belongs to', type: 'select', required: true, disabled: !!state.ownerId || !isNew, options: [{ value: 'asset', label: 'Asset' }, { value: 'vendor', label: 'Vendor' }, { value: 'branch', label: 'Branch' }, { value: 'compliance', label: 'Compliance item' }, { value: 'user', label: 'Employee' }], effect: () => ({ ownerId: undefined }) },
            { key: 'ownerId', label: 'Owner', type: 'select', required: true, disabled: !!state.ownerId || !isNew, options: (v) => ownerOpts(String(v.ownerType)) },
            { key: 'title', label: 'Title', type: 'text', required: true, full: true },
            { key: 'category', label: 'Category', type: 'select', required: true, options: [...docCats.map((c) => ({ value: c, label: c })), { value: OTHER, label: '+ New category' }] },
            { key: 'newCategory', label: 'New category name', type: 'text', required: (v) => v.category === OTHER, showIf: (v) => v.category === OTHER, placeholder: 'e.g. Lease agreement', hint: 'Saved for this company — it shows in the list next time', validate: (x) => (docCats.some((c) => c.toLowerCase() === String(x).trim().toLowerCase()) ? 'This category already exists' : undefined) },
            { key: 'number', label: 'Document number (as printed on it)', type: 'text' },
            { key: 'issuer', label: 'Issued by (office or company)', type: 'text', placeholder: 'e.g. RTO Pune, Dell, ICICI Lombard' },
            { key: 'issueDate', label: 'Issue date', type: 'date' },
            { key: 'expiryDate', label: 'Expiry date (if it has one)', type: 'date', hint: isNew ? 'A renewal reminder is created automatically' : undefined, validate: (val, v) => (val && v.issueDate && String(val) < String(v.issueDate) ? 'Expiry is before the issue date' : undefined) },
            { key: 'tags', label: 'Tags (words to find it later)', type: 'text', placeholder: 'e.g. original, audit-2026', hint: 'Optional · comma separated · used by search' },
            { key: 'notes', label: 'Notes', type: 'textarea' },
          ]}
          initial={d0 ? { ...d0, tags: d0.tags.join(', ') } : { ownerType: state.ownerType ?? 'asset', ownerId: state.ownerId, category: state.category ?? 'Purchase invoice', title: '' }}
          after={() => isNew ? <div className="field" style={{ marginTop: 14 }}><span className="field-label">File <span className="req">*</span></span><FileDrop value={file} onChange={(f) => { setFile(f); setFileErr(undefined); }} error={fileErr} /></div> : null}
          submitLabel={isNew ? 'Upload' : 'Save'}
          onSubmit={(v) => {
            if (isNew && !file) { setFileErr('Attach a file'); throw new ActionError('Attach the document file'); }
            let category = String(v.category);
            if (category === OTHER) {
              category = String(v.newCategory).trim();
              setDb((d) => ({ ...d, settings: { ...d.settings, docCategories: [...(d.settings.docCategories ?? []), category] } }));
            }
            const row: Doc = {
              ...(d0 ?? { versions: [], createdAt: new Date().toISOString(), createdBy: currentUserId() } as unknown as Doc),
              id: d0?.id ?? uid('doc'), title: String(v.title).trim(), category, ownerType: v.ownerType as DocOwnerType, ownerId: String(v.ownerId),
              number: (v.number as string) || undefined, issuer: (v.issuer as string) || undefined, issueDate: (v.issueDate as string) || undefined, expiryDate: (v.expiryDate as string) || undefined,
              tags: String(v.tags ?? '').split(',').map((s) => s.trim()).filter(Boolean), notes: (v.notes as string) || undefined,
            };
            saveDoc(row, file);
            ok(isNew ? 'Document uploaded' : 'Document updated', row.title);
          }} />
      );
    }

    case 'docVersion':
      return (
        <FormDrawer<V> open onClose={onClose} title={`New version — ${state.doc.title}`} icon={<span className="icon-tile sm"><FileText size={17} /></span>}
          fields={[]} initial={{}}
          before={() => <div className="stack"><p className="small muted">Current version v{Math.max(...state.doc.versions.map((x) => x.version))}. Older versions stay in the version history.</p><FileDrop value={file} onChange={(f) => { setFile(f); setFileErr(undefined); }} error={fileErr} /></div>}
          submitLabel="Upload version"
          onSubmit={() => {
            if (!file) { setFileErr('Attach a file'); throw new ActionError('Attach the new version'); }
            addDocVersion(state.doc.id, file);
            ok('New version uploaded');
          }} />
      );

    case 'service': {
      const s = state.log;
      const isNew = !s;
      // Odometer / hour-meter readings only make sense for vehicles and machines, or assets with a meter-based schedule
      const hasMeter = (assetId?: string) => {
        const a = db.assets.find((x) => x.id === assetId);
        if (!a) return false;
        const sub = db.subcategories.find((x) => x.id === a.subcategoryId);
        return !!sub?.fields.some((f) => /odometer|running hours|hour meter|lamp hours/i.test(f.label)) || db.schedules.some((x) => x.assetId === a.id && x.basis === 'meter');
      };
      return (
        <FormDrawer<V> open onClose={onClose} title={isNew ? 'Log service' : 'Edit service entry'} icon={<span className="icon-tile sm"><Wrench size={17} /></span>}
          fields={[
            assetField(state.assetId ?? s?.assetId),
            { key: 'date', label: 'Date', type: 'date', required: true, validate: (val) => (String(val) > today() ? 'Cannot be in the future' : undefined) },
            { key: 'type', label: 'Type', type: 'select', required: true, options: [{ value: 'preventive', label: 'Preventive' }, { value: 'breakdown', label: 'Breakdown / repair' }, { value: 'inspection', label: 'Inspection' }, { value: 'installation', label: 'Installation' }] },
            { key: 'scheduleId', label: 'Part of a maintenance schedule?', type: 'select', showIf: (v) => db.schedules.some((x) => x.assetId === v.assetId && x.isActive), options: (v) => db.schedules.filter((x) => x.assetId === v.assetId && x.isActive).map((x) => ({ value: x.id, label: `${x.title}${x.intervalDays ? ` (every ${x.intervalDays} days)` : ''}` })), emptyLabel: 'No — one-off service', hint: 'Pick the schedule this service completes; its next due date moves ahead' },
            { key: 'vendorId', label: 'Service provider', type: 'select', options: opt.vendors(db), emptyLabel: 'In-house' },
            contactField('contactId', 'Engineer contact (optional)', 'service_engineer', { hint: 'Pick or add the engineer — fills “Engineer / technician”', effect: (x, v) => (x && !String(v.performedBy ?? '').trim() ? { performedBy: getDb().contacts.find((c) => c.id === x)?.name } : {}) }),
            { key: 'performedBy', label: 'Engineer / technician', type: 'text' },
            { key: 'workDone', label: 'Work done', type: 'textarea', required: true },
            { key: 'cost', label: 'Cost', type: 'currency', min: 0, hint: 'Added to lifecycle expenses' },
            { key: 'downtimeHours', label: 'Downtime (hours)', type: 'number', min: 0 },
            { key: 'reading', label: 'Meter reading (km or running hours)', type: 'text', placeholder: 'e.g. 48,210 km / 9,420 hrs', showIf: (v) => hasMeter(v.assetId as string | undefined) },
          ]}
          initial={s ? { ...s } : { assetId: state.assetId, date: today(), type: 'preventive', scheduleId: state.scheduleId, cost: 0, workDone: '' }}
          onSubmit={(v) => {
            const row: ServiceLog = {
              id: s?.id ?? uid('srv'), assetId: String(v.assetId), date: String(v.date), type: v.type as ServiceLog['type'], vendorId: (v.vendorId as string) || undefined,
              performedBy: (v.performedBy as string) || undefined, workDone: String(v.workDone).trim(), cost: Number(v.cost) || 0, downtimeHours: v.downtimeHours ? Number(v.downtimeHours) : undefined,
              reading: (v.reading as string) || undefined, scheduleId: (v.scheduleId as string) || undefined, createdBy: s?.createdBy ?? currentUserId(),
            };
            saveService(row);
            ok(isNew ? 'Service logged' : 'Service updated', assetName(row.assetId));
          }} />
      );
    }

    case 'schedule': {
      const s = state.schedule;
      return (
        <FormDrawer<V> open onClose={onClose} title={s ? 'Edit maintenance schedule' : 'Add maintenance schedule'} icon={<span className="icon-tile sm"><CalendarCheck size={17} /></span>}
          fields={[
            assetField(state.assetId ?? s?.assetId),
            { key: 'title', label: 'Title', type: 'text', required: true, full: true },
            { key: 'kind', label: 'Kind', type: 'select', required: true, options: ['preventive', 'inspection', 'lubrication', 'cleaning'].map((k) => ({ value: k, label: k[0].toUpperCase() + k.slice(1) })) },
            { key: 'basis', label: 'Based on', type: 'select', required: true, options: [{ value: 'date', label: 'Date interval' }, { value: 'meter', label: 'Meter reading' }] },
            { key: 'intervalDays', label: 'Every (days)', type: 'number', min: 1, required: (v) => v.basis === 'date', showIf: (v) => v.basis === 'date' },
            { key: 'meterInterval', label: 'Every (reading)', type: 'number', min: 1, required: (v) => v.basis === 'meter', showIf: (v) => v.basis === 'meter' },
            { key: 'meterUnit', label: 'Unit', type: 'text', showIf: (v) => v.basis === 'meter', placeholder: 'km / hrs' },
            { key: 'nextDue', label: 'Next due', type: 'date', required: true },
            { key: 'vendorId', label: 'Service provider', type: 'select', options: opt.vendors(db), emptyLabel: 'In-house' },
            { key: 'assigneeId', label: 'Responsible', type: 'select', options: opt.users(db) },
            { key: 'isActive', label: 'Active', type: 'checkbox', hint: 'Schedule is active' },
          ]}
          initial={s ? { ...s } : { assetId: state.assetId, kind: 'preventive', basis: 'date', intervalDays: 90, nextDue: addDays(today(), 30), isActive: true, title: '' }}
          onSubmit={(v) => {
            const row: MaintenanceSchedule = {
              id: s?.id ?? uid('ms'), assetId: String(v.assetId), title: String(v.title).trim(), kind: v.kind as MaintenanceSchedule['kind'], basis: v.basis as 'date' | 'meter',
              intervalDays: v.basis === 'date' ? Number(v.intervalDays) : undefined, meterInterval: v.basis === 'meter' ? Number(v.meterInterval) : undefined,
              meterUnit: (v.meterUnit as string) || undefined, nextDue: String(v.nextDue), vendorId: (v.vendorId as string) || undefined, assigneeId: (v.assigneeId as string) || undefined, isActive: !!v.isActive,
            };
            upsert('schedules', row, 'Maintenance schedule', row.title);
            ok(s ? 'Schedule updated' : 'Schedule added', row.title);
          }} />
      );
    }

    case 'calibration': {
      const r = state.record;
      const calAssets = (a: Asset) => !!db.subcategories.find((s) => s.id === a.subcategoryId)?.requiresCalibration;
      const months = (assetId?: unknown) => db.subcategories.find((s) => s.id === db.assets.find((a) => a.id === assetId)?.subcategoryId)?.calibrationMonths ?? 12;
      return (
        <FormDrawer<V> open onClose={onClose} title={r ? 'Edit calibration' : 'Record calibration'} icon={<span className="icon-tile sm"><Gauge size={17} /></span>}
          fields={[
            { ...assetField(state.assetId ?? r?.assetId, calAssets), effect: (val, v) => ({ nextDue: addMonths(String(v.calibratedOn ?? today()), months(val)) }) },
            { key: 'calibratedOn', label: 'Calibrated on', type: 'date', required: true, effect: (val, v) => ({ nextDue: addMonths(String(val), months(v.assetId)) }), validate: (val) => (String(val) > today() ? 'Cannot be in the future' : undefined) },
            { key: 'nextDue', label: 'Next due', type: 'date', required: true, hint: 'From the calibration frequency; editable' },
            { key: 'performedBy', label: 'Performed', type: 'select', required: true, options: [{ value: 'external', label: 'External agency' }, { value: 'internal', label: 'Internal' }] },
            { key: 'agencyId', label: 'Agency', type: 'select', options: opt.vendors(db, ['calibration_agency', 'supplier']), showIf: (v) => v.performedBy === 'external', required: (v) => v.performedBy === 'external' },
            { key: 'certificateNo', label: 'Certificate no.', type: 'text', required: true },
            { key: 'standardRef', label: 'Traceability / standard', type: 'text' },
            { key: 'result', label: 'Result', type: 'select', required: true, options: [{ value: 'pass', label: 'Pass' }, { value: 'adjusted', label: 'Adjusted' }, { value: 'fail', label: 'Fail' }], hint: 'Fail creates a high-priority task' },
            { key: 'remarks', label: 'Remarks', type: 'textarea' },
          ]}
          initial={r ? { ...r } : { assetId: state.assetId, calibratedOn: today(), nextDue: addMonths(today(), months(state.assetId)), performedBy: 'external', result: 'pass', certificateNo: '' }}
          after={() => !r ? <div className="field" style={{ marginTop: 14 }}><span className="field-label">Certificate file <span className="opt">(optional)</span></span><FileDrop value={file} onChange={setFile} /></div> : null}
          onSubmit={(v) => {
            const row: CalibrationRecord = {
              id: r?.id ?? uid('cal'), assetId: String(v.assetId), calibratedOn: String(v.calibratedOn), nextDue: String(v.nextDue), performedBy: v.performedBy as 'internal' | 'external',
              agencyId: v.performedBy === 'external' ? (v.agencyId as string) : undefined, certificateNo: String(v.certificateNo).trim(), standardRef: (v.standardRef as string) || undefined,
              result: v.result as CalibrationRecord['result'], remarks: (v.remarks as string) || undefined, createdBy: r?.createdBy ?? currentUserId(),
            };
            saveCalibration(row);
            if (file) saveDoc({ id: uid('doc'), title: `Calibration certificate ${row.certificateNo}`, category: 'Calibration certificate', ownerType: 'asset', ownerId: row.assetId, number: row.certificateNo, issueDate: row.calibratedOn, tags: [], versions: [], createdAt: new Date().toISOString(), createdBy: currentUserId() }, file);
            ok('Calibration recorded', row.result === 'fail' ? 'Result: fail — task created' : `Next due ${new Date(row.nextDue).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}`);
          }} />
      );
    }

    case 'expense': {
      const e = state.expense;
      return (
        <FormDrawer<V> open onClose={onClose} title={e ? 'Edit expense' : 'Add expense'} icon={<span className="icon-tile sm"><IndianRupee size={17} /></span>}
          fields={[
            assetField(state.assetId ?? e?.assetId),
            { key: 'date', label: 'Date', type: 'date', required: true },
            { key: 'type', label: 'Type', type: 'select', required: true, options: ['repair', 'service', 'spares', 'fuel', 'insurance', 'amc', 'calibration', 'registration', 'other'].map((t) => ({ value: t, label: t === 'amc' ? 'AMC' : t[0].toUpperCase() + t.slice(1) })) },
            { key: 'typeOther', label: 'What was it for?', type: 'text', required: (v) => v.type === 'other', showIf: (v) => v.type === 'other', placeholder: 'e.g. Parking fine, Freight' },
            { key: 'amount', label: 'Amount', type: 'currency', required: true, min: 1 },
            { key: 'vendorId', label: 'Paid to', type: 'select', options: opt.vendors(db) },
            { key: 'reference', label: 'Bill / voucher no.', type: 'text' },
            { key: 'notes', label: 'Notes', type: 'textarea' },
          ]}
          initial={e ? { ...e } : { assetId: state.assetId, date: today(), type: 'spares', amount: '' }}
          onSubmit={(v) => {
            const row: Expense = { id: e?.id ?? uid('exp'), assetId: String(v.assetId), date: String(v.date), type: v.type as Expense['type'], amount: Number(v.amount), vendorId: (v.vendorId as string) || undefined, reference: (v.reference as string) || undefined, notes: v.type === 'other' && v.typeOther ? `${String(v.typeOther).trim()}${v.notes ? ` — ${String(v.notes)}` : ''}` : (v.notes as string) || undefined, createdBy: e?.createdBy ?? currentUserId() };
            saveExpense(row);
            ok(e ? 'Expense updated' : 'Expense added', `₹${row.amount.toLocaleString('en-IN')}`);
          }} />
      );
    }

    case 'mapContact':
      return (
        <FormDrawer<V> open onClose={onClose} title="Map a contact" icon={<span className="icon-tile sm"><Phone size={17} /></span>}
          fields={[
            contactField('contactId', 'Contact', 'service_engineer', { required: true, hint: 'From saved contacts, or add a new one here' }),
            { key: 'purposePick', label: 'Purpose', type: 'select', required: true, options: [...CONTACT_PURPOSES.map((p) => ({ value: p, label: p })), { value: '__other', label: 'Other…' }] },
            { key: 'purposeText', label: 'Describe purpose', type: 'text', required: (v) => v.purposePick === '__other', showIf: (v) => v.purposePick === '__other' },
          ]}
          initial={{ purposePick: 'Service & repair' }}
          onSubmit={(v) => {
            mapContact(state.assetId, String(v.contactId), v.purposePick === '__other' ? String(v.purposeText) : String(v.purposePick));
            ok('Contact mapped');
          }} />
      );

    case 'status': {
      const a = db.assets.find((x) => x.id === state.assetId)!;
      return (
        <FormDrawer<V> open onClose={onClose} title={`Change status — ${a.code}`} icon={<span className="icon-tile sm"><ToggleRight size={17} /></span>}
          fields={[
            { key: 'statusId', label: 'New status', type: 'select', required: true, full: true, options: db.statuses.filter((s) => s.id !== a.statusId).map((s) => ({ value: s.id, label: `${s.name}${s.needsApproval && db.settings.statusChangeApproval ? ' (needs approval)' : ''}` })), effect: () => ({ reason: undefined }) },
            { key: 'reason', label: 'Reason', type: 'select', required: true, options: (v) => [...(db.statuses.find((s) => s.id === v.statusId)?.reasons ?? []).filter((r) => r !== 'Other').map((r) => ({ value: r, label: r })), ...(v.statusId ? [{ value: OTHER, label: 'Other' }] : [])] },
            { key: 'reasonOther', label: 'What is the reason?', type: 'text', required: (v) => v.reason === OTHER, showIf: (v) => v.reason === OTHER, placeholder: 'Describe in a few words' },
            { key: 'lostDate', label: 'Date lost / stolen', type: 'date', required: (v) => v.statusId === 'st_lost', showIf: (v) => v.statusId === 'st_lost', hint: 'Insurers ask for the exact date', validate: (x) => (String(x) > today() ? 'Can’t be in the future' : undefined) },
            { key: 'place', label: 'From where', type: 'text', showIf: (v) => v.statusId === 'st_lost', placeholder: 'e.g. Client site, Thane' },
            { key: 'fir', label: 'Police FIR / complaint no. (if filed)', type: 'text', showIf: (v) => v.statusId === 'st_lost', hint: 'Needed for a theft claim' },
            { key: 'notes', label: 'Notes', type: 'textarea', placeholder: 'e.g. buyer, damage description' },
          ]}
          initial={{}}
          before={() => <p className="small muted" style={{ marginBottom: 14 }}>Current status: <b>{db.statuses.find((s) => s.id === a.statusId)?.name}</b>. Every change is recorded in the status history.</p>}
          submitLabel="Change status"
          onSubmit={(v) => {
            const extra = v.statusId === 'st_lost' ? ` · lost ${v.lostDate}${v.place ? ` from ${v.place}` : ''}${v.fir ? ` · FIR ${v.fir}` : ''}` : '';
            const r = changeStatus(a.id, String(v.statusId), v.reason === OTHER ? String(v.reasonOther).trim() : String(v.reason), `${(v.notes as string) ?? ''}${extra}`.trim() || undefined);
            if (r === 'requested') { toast({ type: 'info', title: 'Sent for approval', message: 'The status changes once the request is approved.' }); onClose(); }
            else ok('Status changed', db.statuses.find((s) => s.id === v.statusId)?.name);
          }} />
      );
    }

    case 'transfer': {
      const preset = state.assetIds;
      return (
        <FormDrawer<V> open onClose={onClose} title={preset?.length === 1 ? `Transfer ${db.assets.find((a) => a.id === preset[0])?.code}` : 'Transfer assets'} icon={<span className="icon-tile sm"><ArrowLeftRight size={17} /></span>}
          fields={[
            { key: 'assetIds', label: 'Assets', type: 'multiselect', required: true, options: preset ? preset.map((id) => ({ value: id, label: assetName(id) })) : assetOpts.slice(0, 60), disabled: !!preset },
            { key: 'toBranchId', label: 'To branch', type: 'select', required: true, options: opt.branches(db), effect: () => ({ toLocationId: undefined, toDepartmentId: undefined }) },
            { key: 'toLocationId', label: 'To location', type: 'select', options: (v) => opt.locations(db, v.toBranchId as string) },
            { key: 'toDepartmentId', label: 'To department', type: 'select', options: (v) => opt.departments(db, v.toBranchId as string), emptyLabel: 'Keep / none' },
            { key: 'toCustodianId', label: 'New custodian', type: 'select', options: opt.users(db), emptyLabel: 'Keep / none' },
            { key: 'date', label: 'Transfer date', type: 'date', required: true },
            { key: 'reason', label: 'Reason', type: 'textarea', required: true },
          ]}
          initial={{ assetIds: preset ?? [], toBranchId: preset ? db.assets.find((a) => a.id === preset[0])?.branchId : undefined, date: today(), reason: '' }}
          before={(v) => {
            const inter = (v.assetIds as string[]).some((id) => db.assets.find((a) => a.id === id)?.branchId !== v.toBranchId) && !!v.toBranchId;
            return <div className={`alert ${inter ? 'alert-warning' : 'alert-info'}`} style={{ marginBottom: 14 }}>{inter ? 'Inter-unit transfer — goes for approval (branch manager → Admin) before the asset moves.' : 'Intra-unit move — applied immediately and recorded in custody history.'}</div>;
          }}
          submitLabel="Transfer"
          onSubmit={(v) => {
            const r = transferAssets({ assetIds: v.assetIds as string[], toBranchId: String(v.toBranchId), toLocationId: (v.toLocationId as string) || undefined, toDepartmentId: (v.toDepartmentId as string) || undefined, toCustodianId: (v.toCustodianId as string) || undefined, date: String(v.date), reason: String(v.reason) });
            if (r.pending) { toast({ type: 'info', title: `Sent for approval — ${r.requestNo}`, message: `${r.pending} asset(s) will move after approval` }); onClose(); }
            else ok(`${r.completed} asset(s) transferred`);
          }} />
      );
    }

    case 'assign': {
      const a = db.assets.find((x) => x.id === state.assetId)!;
      return (
        <FormDrawer<V> open onClose={onClose} title={`Assign ${a.code}`} icon={<span className="icon-tile sm"><UserCheck size={17} /></span>}
          fields={[
            { key: 'custodianId', label: 'Custodian', type: 'select', options: opt.users(db), emptyLabel: 'Return to store (no custodian)', full: true },
            { key: 'note', label: 'Note', type: 'textarea', placeholder: 'e.g. Issued with charger and bag' },
          ]}
          initial={{ custodianId: a.custodianId }}
          before={() => <p className="small muted" style={{ marginBottom: 14 }}>The new custodian gets a notification and must acknowledge custody.</p>}
          submitLabel="Assign"
          onSubmit={(v) => {
            if ((v.custodianId ?? undefined) === a.custodianId) throw new ActionError('Choose a different custodian');
            assignCustodian(a.id, (v.custodianId as string) || undefined, String(v.note ?? ''));
            ok(v.custodianId ? 'Custodian assigned' : 'Returned to store', v.custodianId ? 'Acknowledgement requested' : undefined);
          }} />
      );
    }

    case 'checkout':
      return (
        <FormDrawer<V> open onClose={onClose} title="Check out asset" icon={<span className="icon-tile sm"><LogOut size={17} /></span>}
          fields={[
            assetField(state.assetId, (a) => !db.checkouts.some((c) => c.assetId === a.id && c.status === 'out')),
            { key: 'userId', label: 'Borrower', type: 'select', required: true, options: opt.users(db) },
            { key: 'expectedReturn', label: 'Expected return', type: 'date', required: true, validate: (val) => (String(val) < today() ? 'Must be today or later' : undefined) },
            { key: 'notes', label: 'Purpose / notes', type: 'textarea' },
          ]}
          initial={{ assetId: state.assetId, expectedReturn: addDays(today(), 3) }}
          submitLabel="Check out"
          onSubmit={(v) => {
            checkoutAsset(String(v.assetId), String(v.userId), String(v.expectedReturn), String(v.notes ?? ''));
            ok('Checked out', `Due back ${new Date(String(v.expectedReturn)).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })}`);
          }} />
      );

    case 'checkin':
      return (
        <FormDrawer<V> open onClose={onClose} title={`Check in ${assetName(state.checkout.assetId)}`} icon={<span className="icon-tile sm"><LogIn size={17} /></span>}
          fields={[
            { key: 'condition', label: 'Condition', type: 'select', required: true, options: [{ value: 'good', label: 'Good' }, { value: 'damaged', label: 'Damaged' }, { value: 'missing_parts', label: 'Missing parts' }], hint: 'Damaged or missing parts creates an inspection task' },
            { key: 'notes', label: 'Notes', type: 'textarea' },
          ]}
          initial={{ condition: 'good' }}
          submitLabel="Check in"
          onSubmit={(v) => { checkinAsset(state.checkout.id, v.condition as 'good', String(v.notes ?? '')); ok('Checked in'); }} />
      );

    case 'request': {
      const types: { value: RequestType; label: string }[] = [
        { value: 'asset_request', label: 'New asset' }, { value: 'repair', label: 'Repair' }, { value: 'transfer', label: 'Transfer' }, { value: 'disposal', label: 'Disposal / write-off' },
        { value: 'status_change', label: 'Status change' }, { value: 'addition', label: 'Capital addition' }, { value: 'return', label: 'Return to store' },
      ];
      const needsAsset = (t: unknown) => t !== 'asset_request';
      return (
        <FormDrawer<V> open onClose={onClose} title="New request" icon={<span className="icon-tile sm"><Send size={17} /></span>}
          fields={[
            { key: 'type', label: 'Request type', type: 'select', required: true, options: types, full: true, effect: () => ({}) },
            { key: 'title', label: 'Title', type: 'text', required: true, full: true },
            { key: 'assetId', label: 'Asset', type: 'select', required: (v) => needsAsset(v.type), showIf: (v) => needsAsset(v.type), options: user?.role === 'employee' ? db.assets.filter((a) => a.custodianId === user.id).map((a) => ({ value: a.id, label: `${a.code} · ${a.name}` })) : assetOpts, full: true, disabled: !!state.assetId },
            { key: 'categoryId', label: 'Category', type: 'select', required: (v) => v.type === 'asset_request', showIf: (v) => v.type === 'asset_request', options: opt.categories(db) },
            { key: 'quantity', label: 'Quantity', type: 'number', min: 1, showIf: (v) => v.type === 'asset_request' },
            { key: 'toBranchId', label: 'To branch', type: 'select', required: (v) => v.type === 'transfer', showIf: (v) => v.type === 'transfer', options: opt.branches(db) },
            { key: 'statusId', label: 'New status', type: 'select', required: (v) => v.type === 'status_change', showIf: (v) => v.type === 'status_change', options: opt.statuses(db) },
            { key: 'estimatedValue', label: 'Estimated value', type: 'currency', min: 0, required: (v) => v.type === 'asset_request' || v.type === 'addition', hint: 'Decides which approval workflow applies' },
            { key: 'putToUseDate', label: 'Put-to-use date', type: 'date', showIf: (v) => v.type === 'addition' },
            { key: 'neededBy', label: 'Needed by', type: 'date' },
            { key: 'justification', label: 'Justification', type: 'textarea', required: true },
          ]}
          initial={{ type: state.type ?? 'asset_request', assetId: state.assetId, quantity: 1, title: '' }}
          submitLabel="Submit request"
          onSubmit={(v) => {
            const t = v.type as RequestType;
            if (t === 'transfer') {
              const r = transferAssets({ assetIds: [String(v.assetId)], toBranchId: String(v.toBranchId), date: (v.neededBy as string) || today(), reason: String(v.justification) });
              if (!r.pending) { ok('Transferred', 'Intra-unit moves do not need approval'); return; }
              ok(`Request ${r.requestNo} submitted`);
              return;
            }
            const st = db.statuses.find((s) => s.id === v.statusId);
            const r = createRequest({
              type: t, title: String(v.title), assetId: needsAsset(t) ? (v.assetId as string) : undefined, categoryId: (v.categoryId as string) || undefined,
              quantity: v.quantity ? Number(v.quantity) : undefined, estimatedValue: v.estimatedValue ? Number(v.estimatedValue) : (db.assets.find((a) => a.id === v.assetId)?.purchaseCost ?? 0),
              justification: String(v.justification), neededBy: (v.neededBy as string) || undefined,
              payload: t === 'status_change' ? { statusId: String(v.statusId), reason: st?.reasons[0] ?? 'Requested' } : t === 'disposal' ? { reason: 'End of life' } : t === 'addition' ? { putToUseDate: (v.putToUseDate as string) || today() } : undefined,
            });
            const wf = getDb().workflows.find((w) => w.id === r.workflowId);
            ok(`Request ${r.no} submitted`, wf ? `Workflow: ${wf.name} (${wf.levels.length} level${wf.levels.length > 1 ? 's' : ''})` : 'Sent to Admin for approval');
          }} />
      );
    }

    case 'addition': {
      const a0 = state.addition;
      return (
        <FormDrawer<V> open onClose={onClose} title={a0 ? `Edit ${a0.no}` : 'Capital addition'} icon={<span className="icon-tile sm"><PlusSquare size={17} /></span>}
          fields={[
            assetField(state.assetId ?? a0?.assetId),
            { key: 'description', label: 'Description', type: 'text', required: true, full: true },
            { key: 'date', label: 'Addition date', type: 'date', required: true },
            { key: 'putToUseDate', label: 'Put-to-use date', type: 'date', required: true, hint: 'Income-Tax 180-day rule uses this date' },
            { key: 'amount', label: 'Capitalised cost', type: 'currency', required: true, min: 1 },
            { key: 'vendorId', label: 'Vendor', type: 'select', options: opt.vendors(db) },
            { key: 'invoiceNo', label: 'Invoice no.', type: 'text' },
            { key: 'capitalise', label: 'Capitalise', type: 'checkbox', hint: 'Capitalise now (posts to the fixed assets ledger)' },
          ]}
          initial={a0 ? { ...a0, capitalise: false } : { assetId: state.assetId, date: today(), putToUseDate: today(), capitalise: true, description: '' }}
          onSubmit={(v) => {
            const row: Addition = { id: a0?.id ?? uid('add'), no: a0?.no ?? '', assetId: String(v.assetId), date: String(v.date), putToUseDate: String(v.putToUseDate), description: String(v.description), vendorId: (v.vendorId as string) || undefined, invoiceNo: (v.invoiceNo as string) || undefined, amount: Number(v.amount), status: a0?.status ?? 'draft', createdBy: a0?.createdBy ?? currentUserId() };
            saveAddition(row, !!v.capitalise);
            ok(v.capitalise ? 'Addition capitalised' : 'Addition saved as draft');
          }} />
      );
    }
  }
}

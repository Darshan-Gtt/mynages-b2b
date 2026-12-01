import type { Asset, AssetClass, Coverage, Criticality, Db, Obligation, ReminderPreset, Task } from './types';
import { daysUntil, isoDate, today } from './utils';
import { booksNbv, grossCost } from './depreciation';

// ---------- lookups ----------
export const nameOf = {
  branch: (db: Db, id?: string) => db.branches.find((x) => x.id === id)?.name ?? '—',
  location: (db: Db, id?: string) => db.locations.find((x) => x.id === id)?.name ?? '—',
  department: (db: Db, id?: string) => db.departments.find((x) => x.id === id)?.name ?? '—',
  costCentre: (db: Db, id?: string) => {
    const c = db.costCentres.find((x) => x.id === id);
    return c ? `${c.code} · ${c.name}` : '—';
  },
  user: (db: Db, id?: string) => db.users.find((x) => x.id === id)?.name ?? '—',
  vendor: (db: Db, id?: string) => db.vendors.find((x) => x.id === id)?.name ?? '—',
  category: (db: Db, id?: string) => db.categories.find((x) => x.id === id)?.name ?? '—',
  subcategory: (db: Db, id?: string) => db.subcategories.find((x) => x.id === id)?.name ?? '—',
  asset: (db: Db, id?: string) => {
    const a = db.assets.find((x) => x.id === id);
    return a ? `${a.name} (${a.code})` : '—';
  },
  status: (db: Db, id?: string) => db.statuses.find((x) => x.id === id)?.name ?? '—',
};

export function userWithRole(db: Db, id?: string): string {
  const u = db.users.find((x) => x.id === id);
  if (!u) return '—';
  const r = db.roles.find((x) => x.id === u.role);
  return `${u.name} (${u.designation || r?.name})`;
}

// ---------- coverage ----------
export type CoverageState = 'active' | 'expiring' | 'lapsed' | 'upcoming';

export function coverageState(c: Coverage): CoverageState {
  if (c.startDate > today()) return 'upcoming';
  const d = daysUntil(c.endDate);
  if (d < 0) return 'lapsed';
  if (d <= 30) return 'expiring';
  return 'active';
}

/** Current (not superseded) coverages for an asset; lapsed ones stay current until renewed. */
export function currentCoverages(db: Db, assetId: string): Coverage[] {
  return db.coverages.filter((c) => c.assetId === assetId && !c.supersededById).sort((a, b) => a.endDate.localeCompare(b.endDate));
}

export const isWarrantyType = (t: Coverage['type']) => t === 'warranty' || t === 'extended_warranty' || t === 'amc' || t === 'cmc';
/** AMC and CMC both mean a paid service contract with visits and a renewal. */
export const isServiceContract = (t: Coverage['type']) => t === 'amc' || t === 'cmc';
export const COVERAGE_LABEL: Record<Coverage['type'], string> = { warranty: 'Warranty', extended_warranty: 'Extended warranty', amc: 'AMC', cmc: 'CMC', insurance: 'Insurance' };
export const coverageLabel = (c: Pick<Coverage, 'type' | 'policyType'>) => (c.type === 'insurance' ? `${c.policyType ?? 'Insurance'} policy` : COVERAGE_LABEL[c.type]);
export const ASSET_CLASS_LABEL: Record<AssetClass, string> = { life_support: 'Life support', non_life_support: 'Non life support' };
export const CRITICALITY_LABEL: Record<Criticality, string> = { mission_critical: 'Mission critical', critical: 'Critical', non_critical: 'Non critical' };
/** Who holds an asset: the person; else the department while it is in use; "In store" only when it is in storage. */
export function custodyLabel(db: Db, a: Asset): string {
  if (a.custodianId) return nameOf.user(db, a.custodianId);
  const st = db.statuses.find((s) => s.id === a.statusId)?.name ?? '';
  if (/stor/i.test(st)) return 'In store';
  if (/dispos|sold|scrap|lost/i.test(st)) return '—';
  return a.departmentId ? `${nameOf.department(db, a.departmentId)} (department)` : 'Not assigned';
}

// ---------- obligations & tasks ----------
export type ObligationState = 'upcoming' | 'due' | 'overdue' | 'completed' | 'cancelled';

export function obligationState(o: Obligation): ObligationState {
  if (o.status === 'completed') return 'completed';
  if (o.status === 'cancelled') return 'cancelled';
  const d = daysUntil(o.dueDate);
  if (d < 0) return 'overdue';
  if (d <= 7) return 'due';
  return 'upcoming';
}

export function taskOverdue(t: Task): boolean {
  if (t.status === 'done' || t.status === 'cancelled') return false;
  const d = daysUntil(t.dueDate);
  if (d < 0) return true;
  if (d === 0 && t.dueTime) {
    const [h, m] = t.dueTime.split(':').map(Number);
    const now = new Date();
    return now.getHours() * 60 + now.getMinutes() > h * 60 + m;
  }
  return false;
}

/** When a reminder preset fires for an item due on dueDate (at dueTime). Whole-day presets fire at their set time (9 AM unless chosen). */
export function reminderAt(p: ReminderPreset, dueDate: string, dueTime?: string): number {
  const days = p.minutesBefore / 1440;
  if (p.atTime || (p.minutesBefore > 0 && Number.isInteger(days))) {
    const dt = new Date(`${dueDate}T00:00:00`);
    dt.setDate(dt.getDate() - days);
    const [h, m] = (p.atTime ?? '09:00').split(':').map(Number);
    dt.setHours(h, m, 0, 0);
    return dt.getTime();
  }
  return new Date(`${dueDate}T${dueTime || '09:00'}:00`).getTime() - p.minutesBefore * 60_000;
}

export function nextReminderDate(db: Db, dueDate: string, presetIds: string[], dueTime?: string): string | undefined {
  const xs = presetIds.map((id) => db.reminderPresets.find((p) => p.id === id)).filter((p): p is ReminderPreset => !!p).map((p) => reminderAt(p, dueDate, dueTime)).filter((x) => x >= Date.now()).sort((a, b) => a - b);
  return xs[0] ? new Date(xs[0]).toISOString() : undefined;
}

// ---------- asset-level ----------
export function lifecycleCost(db: Db, a: Asset): number {
  return a.purchaseCost + db.expenses.filter((e) => e.assetId === a.id).reduce((s, e) => s + e.amount, 0);
}

export function currentValue(db: Db, a: Asset): number {
  return booksNbv(db, a, today());
}

export function isDisposed(db: Db, a: Asset): boolean {
  const s = db.statuses.find((x) => x.id === a.statusId);
  return !!s && /disposed|sold|scrapped/i.test(s.name);
}

export interface Alert {
  tone: 'warning' | 'danger' | 'info';
  text: string;
  section: string;
}

/** Alerts strip on Asset 360° (PRD §7.3.2) plus B2B additions (calibration, acknowledgement). */
export function assetAlerts(db: Db, a: Asset): Alert[] {
  const out: Alert[] = [];
  const covs = currentCoverages(db, a.id);
  for (const c of covs) {
    const st = coverageState(c);
    const label = coverageLabel(c);
    if (st === 'lapsed') out.push({ tone: 'danger', text: `${label} lapsed on ${c.endDate.split('-').reverse().join('-')}`, section: 'coverage' });
    if (st === 'expiring') out.push({ tone: 'warning', text: `${label} expires in ${daysUntil(c.endDate)} days`, section: 'coverage' });
  }
  const cat = db.categories.find((c) => c.id === a.categoryId);
  if (cat && /vehicle|plant|machinery/i.test(cat.name) && !covs.some((c) => c.type === 'insurance' && coverageState(c) !== 'lapsed')) {
    out.push({ tone: 'danger', text: 'No active insurance on this asset', section: 'coverage' });
  }
  const od = db.obligations.filter((o) => o.assetId === a.id && obligationState(o) === 'overdue');
  if (od.length) out.push({ tone: 'danger', text: `${od.length} overdue ${od.length === 1 ? 'renewal' : 'renewals'}`, section: 'due' });
  const ot = db.tasks.filter((t) => t.assetId === a.id && taskOverdue(t));
  if (ot.length) out.push({ tone: 'warning', text: `${ot.length} overdue ${ot.length === 1 ? 'task' : 'tasks'}`, section: 'tasks' });
  if (!db.docs.some((d) => d.ownerType === 'asset' && d.ownerId === a.id && /invoice|purchase/i.test(d.category))) {
    out.push({ tone: 'info', text: 'No purchase invoice uploaded', section: 'documents' });
  }
  const st = db.statuses.find((s) => s.id === a.statusId);
  if (st && /lost|stolen|repair/i.test(st.name)) out.push({ tone: st.name.match(/lost|stolen/i) ? 'danger' : 'warning', text: `Status: ${st.name}`, section: 'details' });
  const sub = db.subcategories.find((s) => s.id === a.subcategoryId);
  if (sub?.requiresCalibration) {
    const last = latestCalibration(db, a.id);
    if (!last) out.push({ tone: 'warning', text: 'Calibration never recorded', section: 'calibration' });
    else if (daysUntil(last.nextDue) < 0) out.push({ tone: 'danger', text: `Calibration overdue since ${last.nextDue.split('-').reverse().join('-')}`, section: 'calibration' });
    else if (daysUntil(last.nextDue) <= 15) out.push({ tone: 'warning', text: `Calibration due in ${daysUntil(last.nextDue)} days`, section: 'calibration' });
  }
  if (db.acks.some((k) => k.assetId === a.id && k.status === 'pending')) out.push({ tone: 'info', text: 'Custody acknowledgement pending', section: 'custody' });
  return out;
}

export function latestCalibration(db: Db, assetId: string) {
  return db.calibrations.filter((c) => c.assetId === assetId).sort((a, b) => b.calibratedOn.localeCompare(a.calibratedOn))[0];
}

export function nextDueFor(db: Db, assetId: string): { label: string; date: string; amount?: number } | undefined {
  const items: { label: string; date: string; amount?: number }[] = [];
  db.obligations.filter((o) => o.assetId === assetId && o.status === 'open').forEach((o) => items.push({ label: o.title, date: o.dueDate, amount: o.amount }));
  db.tasks.filter((t) => t.assetId === assetId && (t.status === 'pending' || t.status === 'in_progress')).forEach((t) => items.push({ label: t.title, date: t.dueDate }));
  db.schedules.filter((s) => s.assetId === assetId && s.isActive).forEach((s) => items.push({ label: s.title, date: s.nextDue }));
  return items.sort((a, b) => a.date.localeCompare(b.date))[0];
}

/** Gross block at the end of each of the last n months (for the value trend chart). */
export function grossBlockTrend(db: Db, assets: Asset[], months = 12): { label: string; date: string; gross: number; nbv: number }[] {
  const out = [];
  const now = new Date();
  for (let i = months - 1; i >= 0; i--) {
    const end = new Date(now.getFullYear(), now.getMonth() - i + 1, 0);
    const iso = isoDate(end);
    const live = assets.filter((a) => (a.purchaseDate ?? '') <= iso);
    out.push({
      label: end.toLocaleDateString('en-IN', { month: 'short' }),
      date: iso,
      gross: live.reduce((s, a) => s + grossCost(db, a, iso), 0),
      nbv: live.reduce((s, a) => s + booksNbv(db, a, iso), 0),
    });
  }
  return out;
}

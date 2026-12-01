/**
 * Domain operations. Every screen (module pages, Asset 360°, dashboard quick actions) calls these,
 * so a change made anywhere updates every list, the 360° page, the timeline, the ledger and the dashboard.
 * Each function validates, writes the record(s), the asset timeline, the audit log and notifications in one commit.
 */
import { getDb, nextNo, setDb } from './store';
import { currentUserId } from './session';
import { addDays, addMonths, fmtDate, fyOf, lowerLabel, today, uid } from './utils';
import { booksChargeBetween } from './depreciation';
import { coverageLabel, isServiceContract, reminderAt } from './compute';
import type { ReminderPreset,
  Acknowledgement, Addition, Asset, AssetEvent, AuditItem, AuditSession, BrandTokens, Coverage, Db, DepRun, Doc,
  Expense, LedgerEntry, Notification, Obligation, Recurrence, Request, RequestType, ServiceLog, Task, Transfer, User,
} from './types';

/**
 * Next asset ID. Default: category prefix + number (IT-0001). Hospitals use org + branch + category + number
 * (SH + MYS + ME + 0001 = SHMYSME0001), counted per branch and category.
 */
export function nextAssetCode(d: Db, a: Pick<Asset, 'categoryId' | 'branchId'>): { no: string; counters: Record<string, number> } {
  const cat = d.categories.find((c) => c.id === a.categoryId);
  const prefix = cat?.codePrefix ?? 'AST';
  const fmt = d.settings.assetCode;
  if (fmt?.pattern === 'org_branch_category') {
    const branch = d.branches.find((b) => b.id === a.branchId)?.code ?? 'XX';
    const series = `${fmt.orgCode ?? ''}${branch}${prefix}`;
    let n = d.counters[series] ?? 0;
    let code = '';
    do { n++; code = `${series}${String(n).padStart(4, '0')}`; } while (d.assets.some((x) => x.code === code));
    return { no: code, counters: { ...d.counters, [series]: n } };
  }
  return nextNo(prefix, d);
}

export class ActionError extends Error {}

const now = () => new Date().toISOString();
const me = () => currentUserId();

// ---------- low-level helpers (pure on a Db draft) ----------
export function withLog(d: Db, action: string, entity: string, detail: string, entityId?: string): Db {
  return { ...d, auditLogs: [{ id: uid('log'), at: now(), userId: me(), action, entity, entityId, detail }, ...d.auditLogs].slice(0, 800) };
}

function withEvent(d: Db, assetId: string, type: AssetEvent['type'], text: string, reason?: string): Db {
  return { ...d, events: [{ id: uid('ev'), assetId, at: now(), by: me(), type, text, reason }, ...d.events] };
}

function withNotif(d: Db, userId: string | 'all', text: string, link: string | undefined, kind: Notification['kind'], id?: string): Db {
  if (id && d.notifications.some((n) => n.id === id)) return d;
  return { ...d, notifications: [{ id: id ?? uid('nt'), userId, text, link, at: now(), read: false, kind }, ...d.notifications].slice(0, 300) };
}

function ledgerNo(d: Db) {
  const r = nextNo('FAL', d, 5);
  return r;
}

function withLedger(d: Db, e: Omit<LedgerEntry, 'id' | 'no' | 'createdAt' | 'isBackdated'>): Db {
  const { no, counters } = ledgerNo(d);
  const backdated = Math.round((Date.now() - new Date(e.date + 'T00:00:00').getTime()) / 86_400_000) > d.settings.backdateThresholdDays;
  return { ...d, counters, ledger: [{ ...e, id: uid('fal'), no, createdAt: now(), isBackdated: backdated }, ...d.ledger] };
}

function assetOf(d: Db, id: string): Asset {
  const a = d.assets.find((x) => x.id === id);
  if (!a) throw new ActionError('Asset not found');
  return a;
}

function patchAsset(d: Db, id: string, p: Partial<Asset>): Db {
  return { ...d, assets: d.assets.map((a) => (a.id === id ? { ...a, ...p, updatedAt: now(), updatedBy: me() } : a)) };
}

function isLocked(d: Db, date?: string) {
  if (!date) return false;
  return d.periods.some((p) => p.status === 'locked' && date >= p.start && date <= p.end);
}

/** Next occurrence of a repeating task / renewal, including user-picked custom dates. */
function nextOf(x: { dueDate: string; dueTime?: string; recurrence: Recurrence; customDates?: string[] }): { dueDate: string; dueTime?: string; customDates?: string[]; recurrence?: Recurrence } | null {
  if (x.recurrence === 'custom') {
    const cur = `${x.dueDate}T${x.dueTime ?? '00:00'}`;
    const rest = (x.customDates ?? []).filter((dd) => dd > cur).sort();
    if (!rest.length) return null;
    const [dd, tt] = rest[0].split('T');
    return { dueDate: dd, dueTime: tt, customDates: rest.slice(1), recurrence: rest.length > 1 ? 'custom' : 'none' };
  }
  const nd = nextOccurrence(x.dueDate, x.recurrence);
  return nd ? { dueDate: nd } : null;
}

/** Finds (or creates) the preset "N days before, at HH:mm". */
export function presetFor(d: Db, days: number, time: string): { db: Db; id: string } {
  const mins = days * 1440;
  const hit = d.reminderPresets.find((p) => p.minutesBefore === mins && (p.atTime ?? '09:00') === time);
  if (hit) return { db: d, id: hit.id };
  const [h, m] = time.split(':').map(Number);
  const p: ReminderPreset = { id: uid('rp'), label: `${days} day${days === 1 ? '' : 's'} before at ${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`, minutesBefore: mins, atTime: time };
  return { db: { ...d, reminderPresets: [...d.reminderPresets, p] }, id: p.id };
}

export function nextOccurrence(date: string, r: Recurrence): string | null {
  switch (r) {
    case 'monthly': return addMonths(date, 1);
    case 'quarterly': return addMonths(date, 3);
    case 'half_yearly': return addMonths(date, 6);
    case 'yearly': return addMonths(date, 12);
    default: return null;
  }
}

/** Generic master-data upsert / delete with audit log (branches, vendors, item master…). */
export function upsert<K extends keyof Db>(key: K, row: Db[K] extends Array<infer T> ? T & { id: string } : never, entityLabel: string, title: string) {
  setDb((d) => {
    const list = d[key] as unknown as { id: string }[];
    const exists = list.some((x) => x.id === row.id);
    const next = exists ? list.map((x) => (x.id === row.id ? row : x)) : [row, ...list];
    return withLog({ ...d, [key]: next } as Db, exists ? 'updated' : 'created', entityLabel, title, row.id);
  });
}

export function removeRow<K extends keyof Db>(key: K, id: string, entityLabel: string, title: string) {
  setDb((d) => {
    const list = d[key] as unknown as { id: string }[];
    return withLog({ ...d, [key]: list.filter((x) => x.id !== id) } as Db, 'deleted', entityLabel, title, id);
  });
}

// ---------- Assets ----------
export function findDuplicate(d: Db, a: Partial<Asset>): Asset | undefined {
  if (!a.serialNo?.trim()) return undefined;
  return d.assets.find((x) => x.id !== a.id && x.subcategoryId === a.subcategoryId && x.serialNo?.trim().toLowerCase() === a.serialNo!.trim().toLowerCase());
}

export function saveAsset(input: Asset, isNew: boolean): Asset {
  const d0 = getDb();
  if (!input.name.trim()) throw new ActionError('Asset name is required');
  if (isLocked(d0, input.purchaseDate) && isNew) throw new ActionError('Purchase date falls in a locked financial period. Unlock the period or use a later date.');
  let saved = input;
  setDb((d) => {
    let next = d;
    if (isNew) {
      const { no, counters } = nextAssetCode(d, input);
      saved = { ...input, id: uid('ast'), code: input.code?.trim() || no, createdAt: now(), createdBy: me(), archived: false };
      next = { ...next, counters, assets: [saved, ...next.assets] };
      next = withEvent(next, saved.id, 'created', `Asset added — ${saved.name}`);
      if (saved.purchaseCost > 0) {
        const date = saved.putToUseDate || saved.purchaseDate || today();
        next = withLedger(next, { assetId: saved.id, book: 'books', type: 'acquisition', date, gross: saved.purchaseCost, depreciation: 0, branchId: saved.branchId, costCentreId: saved.costCentreId });
        next = withLedger(next, { assetId: saved.id, book: 'income_tax', type: 'acquisition', date, gross: saved.purchaseCost, depreciation: 0, branchId: saved.branchId, costCentreId: saved.costCentreId });
      }
      if (saved.custodianId) next = withAck(next, saved.id, saved.custodianId);
      next = withLog(next, 'created', 'Asset', `${saved.code} ${saved.name}`, saved.id);
    } else {
      const old = assetOf(d, input.id);
      if (isLocked(d, old.purchaseDate) && (old.purchaseCost !== input.purchaseCost || old.purchaseDate !== input.purchaseDate)) {
        throw new ActionError('Cost and purchase date are in a locked period and cannot be changed. Use a capital addition instead.');
      }
      saved = { ...input, updatedAt: now(), updatedBy: me() };
      next = { ...next, assets: next.assets.map((a) => (a.id === saved.id ? saved : a)) };
      const moved = old.branchId !== saved.branchId || old.locationId !== saved.locationId || old.departmentId !== saved.departmentId || old.custodianId !== saved.custodianId;
      if (moved) {
        next = withTransferRow(next, old, saved, 'asset_edit', today(), 'Changed while editing the asset', 'completed');
        if (old.custodianId !== saved.custodianId && saved.custodianId) next = withAck(next, saved.id, saved.custodianId);
      }
      const changed: string[] = [];
      (['name', 'statusId', 'serialNo', 'purchaseCost', 'purchaseDate', 'vendorId', 'invoiceNo', 'poNo'] as const).forEach((k) => {
        if (old[k] !== saved[k]) changed.push(k.replace(/([A-Z])/g, ' $1').toLowerCase());
      });
      if (JSON.stringify(old.fields) !== JSON.stringify(saved.fields)) changed.push('details');
      if (old.statusId !== saved.statusId) {
        next = withEvent(next, saved.id, 'status', `Status ${nameStatus(d, old.statusId)} → ${nameStatus(d, saved.statusId)}`);
      }
      if (changed.length) next = withEvent(next, saved.id, 'updated', `Updated ${changed.filter((c) => c !== 'status id').join(', ')}`);
      next = withLog(next, 'updated', 'Asset', `${saved.code} ${saved.name}`, saved.id);
    }
    return next;
  });
  return saved;
}

const nameStatus = (d: Db, id: string) => d.statuses.find((s) => s.id === id)?.name ?? '—';

export function changeStatus(assetId: string, statusId: string, reason: string, notes?: string): 'applied' | 'requested' {
  const d = getDb();
  const a = assetOf(d, assetId);
  const st = d.statuses.find((s) => s.id === statusId);
  if (!st) throw new ActionError('Choose a status');
  const user = d.users.find((u) => u.id === me());
  const privileged = user?.role === 'owner' || user?.role === 'admin';
  if (st.needsApproval && d.settings.statusChangeApproval && !privileged) {
    createRequest({
      type: /dispos|sold|scrap/i.test(st.name) ? 'disposal' : 'status_change',
      title: `${st.name}: ${a.name}`,
      assetId,
      estimatedValue: a.purchaseCost,
      justification: `${reason}${notes ? ` — ${notes}` : ''}`,
      payload: { statusId, reason, notes: notes ?? '' },
    });
    return 'requested';
  }
  setDb((x) => applyStatus(x, assetId, statusId, reason, notes));
  return 'applied';
}

function applyStatus(d: Db, assetId: string, statusId: string, reason: string, notes?: string): Db {
  const a = assetOf(d, assetId);
  const st = d.statuses.find((s) => s.id === statusId)!;
  let next = patchAsset(d, assetId, { statusId });
  next = withEvent(next, assetId, 'status', `Status ${nameStatus(d, a.statusId)} → ${st.name}`, `${reason}${notes ? ` — ${notes}` : ''}`);
  if (/dispos|sold|scrap/i.test(st.name)) {
    next = withLedger(next, { assetId, book: 'books', type: 'disposal', date: today(), gross: -a.purchaseCost, depreciation: 0, branchId: a.branchId, costCentreId: a.costCentreId });
  }
  return withLog(next, 'status changed', 'Asset', `${a.code} → ${st.name} (${reason})`, assetId);
}

export function archiveAsset(id: string, archived: boolean) {
  setDb((d) => {
    const a = assetOf(d, id);
    let next = patchAsset(d, id, { archived });
    next = withEvent(next, id, 'archive', archived ? 'Asset archived — hidden from lists, history kept' : 'Asset restored from archive');
    return withLog(next, archived ? 'archived' : 'restored', 'Asset', `${a.code} ${a.name}`, id);
  });
}

export function linkedCounts(d: Db, assetId: string) {
  return {
    documents: d.docs.filter((x) => x.ownerType === 'asset' && x.ownerId === assetId).length,
    coverages: d.coverages.filter((x) => x.assetId === assetId).length,
    renewals: d.obligations.filter((x) => x.assetId === assetId).length,
    tasks: d.tasks.filter((x) => x.assetId === assetId).length,
    services: d.serviceLogs.filter((x) => x.assetId === assetId).length,
    expenses: d.expenses.filter((x) => x.assetId === assetId).length,
  };
}

/** Hard delete (Owner/Admin). Removes the asset and everything linked to it. */
export function deleteAsset(id: string) {
  setDb((d) => {
    const a = assetOf(d, id);
    const keep = <T extends { assetId?: string }>(xs: T[]) => xs.filter((x) => x.assetId !== id);
    const next: Db = {
      ...d,
      assets: d.assets.filter((x) => x.id !== id),
      events: keep(d.events), coverages: keep(d.coverages), obligations: keep(d.obligations), tasks: keep(d.tasks),
      docs: d.docs.filter((x) => !(x.ownerType === 'asset' && x.ownerId === id)), assetContacts: keep(d.assetContacts),
      checkouts: keep(d.checkouts), transfers: keep(d.transfers), acks: keep(d.acks), schedules: keep(d.schedules),
      serviceLogs: keep(d.serviceLogs), calibrations: keep(d.calibrations), expenses: keep(d.expenses), additions: keep(d.additions),
      scans: keep(d.scans), ledger: keep(d.ledger),
    };
    return withLog(next, 'deleted', 'Asset', `${a.code} ${a.name}`, id);
  });
}

export function bulkUpdate(ids: string[], p: Partial<Pick<Asset, 'statusId' | 'tags'>>, addTag?: string) {
  setDb((d) => {
    let next = d;
    for (const id of ids) {
      const a = assetOf(next, id);
      if (p.statusId && p.statusId !== a.statusId) next = applyStatus(next, id, p.statusId, 'Bulk update');
      if (addTag && !a.tags.includes(addTag)) next = patchAsset(next, id, { tags: [...a.tags, addTag] });
    }
    return withLog(next, 'bulk updated', 'Asset', `${ids.length} assets`);
  });
}

// ---------- Custody & transfers ----------
function withAck(d: Db, assetId: string, userId: string): Db {
  const a = assetOf(d, assetId);
  const ack: Acknowledgement = { id: uid('ack'), assetId, userId, status: 'pending', createdAt: now() };
  let next = { ...d, acks: [ack, ...d.acks.filter((k) => !(k.assetId === assetId && k.status === 'pending'))] };
  next = withNotif(next, userId, `Please acknowledge custody of ${a.name} (${a.code})`, '/custody/acknowledgements', 'acknowledgement');
  return next;
}

function withTransferRow(d: Db, from: Asset, to: Partial<Asset>, source: Transfer['source'], date: string, reason: string, status: Transfer['status'], requestId?: string): Db {
  const scope: Transfer['scope'] = to.branchId && to.branchId !== from.branchId ? 'inter_unit' : 'intra_unit';
  const { no, counters } = nextNo('TRF', d);
  const t: Transfer = {
    id: uid('trf'), no, assetId: from.id, fromBranchId: from.branchId, toBranchId: to.branchId ?? from.branchId,
    fromLocationId: from.locationId, toLocationId: to.locationId, fromDepartmentId: from.departmentId, toDepartmentId: to.departmentId,
    fromCustodianId: from.custodianId, toCustodianId: to.custodianId, scope, source, date, reason, status, requestId, createdAt: now(), createdBy: me(),
  };
  let next: Db = { ...d, counters, transfers: [t, ...d.transfers] };
  if (status === 'completed') {
    const parts: string[] = [];
    if (t.toBranchId !== t.fromBranchId) parts.push(`${nameBranch(d, t.fromBranchId)} → ${nameBranch(d, t.toBranchId)}`);
    else if (t.toLocationId !== t.fromLocationId) parts.push(`moved to ${d.locations.find((l) => l.id === t.toLocationId)?.name ?? 'no location'}`);
    if (t.toCustodianId !== t.fromCustodianId) parts.push(`custodian ${d.users.find((u) => u.id === t.toCustodianId)?.name ?? 'none'}`);
    if (t.toDepartmentId !== t.fromDepartmentId) parts.push(`department ${d.departments.find((x) => x.id === t.toDepartmentId)?.name ?? 'none'}`);
    next = withEvent(next, from.id, source === 'assignment' ? 'custody' : 'transfer', `${scope === 'inter_unit' ? 'Inter-unit' : 'Intra-unit'} ${no}: ${parts.join(', ') || 'updated'}`, reason);
    if (scope === 'inter_unit') {
      next = withLedger(next, { assetId: from.id, book: 'books', type: 'transfer_out', date, gross: -from.purchaseCost, depreciation: 0, branchId: from.branchId, costCentreId: from.costCentreId });
      next = withLedger(next, { assetId: from.id, book: 'books', type: 'transfer_in', date, gross: from.purchaseCost, depreciation: 0, branchId: to.branchId!, costCentreId: to.costCentreId ?? from.costCentreId });
    }
  }
  return next;
}

const nameBranch = (d: Db, id?: string) => d.branches.find((b) => b.id === id)?.name ?? '—';

export interface TransferInput {
  assetIds: string[];
  toBranchId: string;
  toLocationId?: string;
  toDepartmentId?: string;
  toCustodianId?: string;
  date: string;
  reason: string;
}

export function transferAssets(input: TransferInput): { completed: number; pending: number; requestNo?: string } {
  const d0 = getDb();
  if (!input.assetIds.length) throw new ActionError('Select at least one asset');
  const anyInter = input.assetIds.some((id) => assetOf(d0, id).branchId !== input.toBranchId);
  const needsApproval = anyInter && !!matchWorkflow(d0, 'transfer', 0);
  if (needsApproval) {
    const ids: string[] = [];
    setDb((d) => {
      let next = d;
      for (const id of input.assetIds) {
        const a = assetOf(next, id);
        next = withTransferRow(next, a, { branchId: input.toBranchId, locationId: input.toLocationId, departmentId: input.toDepartmentId, custodianId: input.toCustodianId }, 'manual', input.date, input.reason, 'pending');
        ids.push(next.transfers[0].id);
      }
      return next;
    });
    const req = createRequest({
      type: 'transfer',
      title: `Transfer ${input.assetIds.length} asset${input.assetIds.length > 1 ? 's' : ''} to ${nameBranch(d0, input.toBranchId)}`,
      assetId: input.assetIds[0],
      estimatedValue: input.assetIds.reduce((s, id) => s + assetOf(d0, id).purchaseCost, 0),
      justification: input.reason,
      payload: { transferIds: ids.join(',') },
    });
    setDb((d) => ({ ...d, transfers: d.transfers.map((t) => (ids.includes(t.id) ? { ...t, requestId: req.id } : t)) }));
    return { completed: 0, pending: input.assetIds.length, requestNo: req.no };
  }
  setDb((d) => {
    let next = d;
    for (const id of input.assetIds) {
      const a = assetOf(next, id);
      const to: Partial<Asset> = {
        branchId: input.toBranchId,
        locationId: input.toLocationId,
        departmentId: input.toDepartmentId ?? (input.toBranchId === a.branchId ? a.departmentId : undefined),
        custodianId: input.toCustodianId ?? (input.toBranchId === a.branchId ? a.custodianId : undefined),
      };
      next = withTransferRow(next, a, to, 'manual', input.date, input.reason, 'completed');
      next = patchAsset(next, id, to);
      if (to.custodianId && to.custodianId !== a.custodianId) next = withAck(next, id, to.custodianId);
    }
    return withLog(next, 'transferred', 'Asset', `${input.assetIds.length} asset(s) to ${nameBranch(d, input.toBranchId)}`);
  });
  return { completed: input.assetIds.length, pending: 0 };
}

function completePendingTransfers(d: Db, ids: string[]): Db {
  let next = d;
  for (const tid of ids) {
    const t = next.transfers.find((x) => x.id === tid);
    if (!t || t.status !== 'pending') continue;
    const a = assetOf(next, t.assetId);
    const to: Partial<Asset> = { branchId: t.toBranchId, locationId: t.toLocationId, departmentId: t.toDepartmentId, custodianId: t.toCustodianId };
    next = { ...next, transfers: next.transfers.filter((x) => x.id !== tid) };
    next = withTransferRow(next, a, to, 'manual', t.date, t.reason ?? '', 'completed', t.requestId);
    next = { ...next, transfers: next.transfers.map((x, i) => (i === 0 ? { ...x, no: t.no } : x)) };
    next = patchAsset(next, a.id, to);
    if (to.custodianId && to.custodianId !== a.custodianId) next = withAck(next, a.id, to.custodianId);
  }
  return next;
}

export function assignCustodian(assetId: string, userId: string | undefined, note: string) {
  setDb((d) => {
    const a = assetOf(d, assetId);
    const u = d.users.find((x) => x.id === userId);
    let next = withTransferRow(d, a, { branchId: a.branchId, locationId: a.locationId, departmentId: u?.departmentId ?? a.departmentId, custodianId: userId }, 'assignment', today(), note || (userId ? 'Assigned' : 'Returned to store'), 'completed');
    next = patchAsset(next, assetId, { custodianId: userId, departmentId: u?.departmentId ?? a.departmentId });
    if (userId) next = withAck(next, assetId, userId);
    return withLog(next, userId ? 'assigned' : 'unassigned', 'Custody', `${a.code} → ${u?.name ?? 'store'}`, assetId);
  });
}

export function respondAck(ackId: string, accept: boolean, remarks: string) {
  setDb((d) => {
    const k = d.acks.find((x) => x.id === ackId);
    if (!k) throw new ActionError('Acknowledgement not found');
    const a = assetOf(d, k.assetId);
    let next: Db = { ...d, acks: d.acks.map((x) => (x.id === ackId ? { ...x, status: accept ? 'accepted' : 'rejected', respondedAt: now(), remarks } : x)) };
    next = withEvent(next, a.id, 'custody', `Custody ${accept ? 'acknowledged' : 'rejected'} by ${d.users.find((u) => u.id === k.userId)?.name}`, remarks || undefined);
    const admins = d.users.filter((u) => u.role === 'admin' || u.role === 'owner');
    for (const ad of admins) next = withNotif(next, ad.id, `${d.users.find((u) => u.id === k.userId)?.name} ${accept ? 'accepted' : 'rejected'} custody of ${a.name}`, `/assets/${a.id}`, 'acknowledgement');
    return withLog(next, accept ? 'acknowledged' : 'rejected', 'Custody', a.code, a.id);
  });
}

export function checkoutAsset(assetId: string, userId: string, expectedReturn: string, notes: string) {
  const d = getDb();
  if (d.checkouts.some((c) => c.assetId === assetId && c.status === 'out')) throw new ActionError('This asset is already checked out');
  if (!userId) throw new ActionError('Choose who is borrowing the asset');
  if (!expectedReturn || expectedReturn < today()) throw new ActionError('Expected return must be today or later');
  setDb((x) => {
    const a = assetOf(x, assetId);
    let next: Db = { ...x, checkouts: [{ id: uid('co'), assetId, userId, outAt: now(), expectedReturn, notes, status: 'out' }, ...x.checkouts] };
    next = withEvent(next, assetId, 'checkout', `Checked out to ${x.users.find((u) => u.id === userId)?.name}, due back ${fmtDate(expectedReturn)}`, notes || undefined);
    next = withNotif(next, userId, `${a.name} is checked out to you until ${fmtDate(expectedReturn)}`, `/assets/${assetId}`, 'assignment');
    return withLog(next, 'checked out', 'Custody', a.code, assetId);
  });
}

export function checkinAsset(checkoutId: string, condition: 'good' | 'damaged' | 'missing_parts', notes: string) {
  setDb((d) => {
    const c = d.checkouts.find((x) => x.id === checkoutId);
    if (!c) throw new ActionError('Checkout not found');
    const a = assetOf(d, c.assetId);
    let next: Db = { ...d, checkouts: d.checkouts.map((x) => (x.id === checkoutId ? { ...x, status: 'returned', inAt: now(), condition, notes: notes || x.notes } : x)) };
    next = withEvent(next, a.id, 'checkout', `Checked in — condition ${condition.replace('_', ' ')}`, notes || undefined);
    if (condition !== 'good') {
      next = withTask(next, { title: `Inspect ${a.name} — returned ${condition.replace('_', ' ')}`, assetId: a.id, priority: 'high', dueDate: addDays(today(), 2) });
    }
    return withLog(next, 'checked in', 'Custody', a.code, a.id);
  });
}

// ---------- Coverage & renewals ----------
export function saveCoverage(c: Coverage, createRenewal: boolean | { days: number; time: string }) {
  if (!c.number.trim()) throw new ActionError('Policy / contract number is required');
  if (c.endDate < c.startDate) throw new ActionError('End date must be after the start date');
  setDb((d) => {
    const isNew = !d.coverages.some((x) => x.id === c.id);
    const a = assetOf(d, c.assetId);
    let next: Db = { ...d, coverages: isNew ? [c, ...d.coverages] : d.coverages.map((x) => (x.id === c.id ? c : x)) };
    const label = coverageLabel(c);
    next = withEvent(next, a.id, 'coverage', `${label} ${c.number} ${isNew ? 'added' : 'updated'} (till ${fmtDate(c.endDate)})`);
    const linked = next.obligations.find((o) => o.coverageId === c.id && o.status === 'open');
    if (linked) {
      next = { ...next, obligations: next.obligations.map((o) => (o.id === linked.id ? { ...o, dueDate: c.endDate, amount: c.cost ?? o.amount } : o)) };
    } else if (isNew && createRenewal) {
      let reminders = c.type === 'insurance' ? ['rp_30d', 'rp_15d', 'rp_7d'] : ['rp_30d', 'rp_7d'];
      let dueTime: string | undefined;
      if (typeof createRenewal === 'object') { const r = presetFor(next, createRenewal.days, createRenewal.time); next = r.db; reminders = [r.id]; dueTime = createRenewal.time; }
      next = withObligation(next, {
        title: c.type === 'warranty' ? `Warranty expiry — ${a.name}` : `Renew ${lowerLabel(label)} — ${a.name}`,
        type: c.type === 'insurance' ? 'insurance_premium' : isServiceContract(c.type) ? 'amc_renewal' : 'warranty_expiry',
        assetId: a.id, branchId: a.branchId, dueDate: c.endDate, amount: c.type === 'warranty' ? undefined : c.cost,
        recurrence: 'none', reminders, dueTime, contactId: c.contactId,
        coverageId: c.id,
      });
    }
    return withLog(next, isNew ? 'created' : 'updated', 'Coverage', `${label} ${c.number} on ${a.code}`, c.id);
  });
}

export function renewCoverage(oldId: string, renewal: { number: string; startDate: string; endDate: string; cost?: number; sumInsured?: number }) {
  const d0 = getDb();
  const old = d0.coverages.find((c) => c.id === oldId);
  if (!old) throw new ActionError('Coverage not found');
  if (renewal.endDate <= renewal.startDate) throw new ActionError('End date must be after the start date');
  const fresh: Coverage = { ...old, ...renewal, id: uid('cov'), supersededById: undefined, createdAt: now(), createdBy: me() };
  setDb((d) => {
    let next: Db = { ...d, coverages: d.coverages.map((c) => (c.id === oldId ? { ...c, supersededById: fresh.id } : c)) };
    next = { ...next, obligations: next.obligations.map((o) => (o.coverageId === oldId && o.status === 'open' ? { ...o, status: 'completed', completedAt: now(), completedBy: me() } : o)) };
    return next;
  });
  saveCoverage(fresh, true);
  setDb((d) => withEvent(d, old.assetId, 'coverage', `Renewed ${old.number} → ${renewal.number}`));
}

export function deleteCoverage(id: string) {
  setDb((d) => {
    const c = d.coverages.find((x) => x.id === id);
    if (!c) return d;
    let next: Db = {
      ...d,
      coverages: d.coverages.filter((x) => x.id !== id).map((x) => (x.supersededById === id ? { ...x, supersededById: undefined } : x)),
      obligations: d.obligations.filter((o) => !(o.coverageId === id && o.status === 'open')),
    };
    next = withEvent(next, c.assetId, 'coverage', `Coverage ${c.number} deleted`);
    return withLog(next, 'deleted', 'Coverage', c.number, id);
  });
}

function withObligation(d: Db, p: Partial<Obligation> & Pick<Obligation, 'title' | 'type' | 'dueDate'>): Db {
  const o: Obligation = {
    id: uid('obl'), recurrence: 'none', autoRenew: false, reminders: ['rp_7d', 'rp_1d'], notifyIds: [me()], status: 'open',
    createdAt: now(), createdBy: me(), ...p,
  };
  let next = { ...d, obligations: [o, ...d.obligations] };
  if (o.assetId) next = withEvent(next, o.assetId, 'obligation', `Renewal added: ${o.title} due ${fmtDate(o.dueDate)}`);
  return next;
}

export function saveObligation(o: Obligation) {
  if (!o.title.trim()) throw new ActionError('Title is required');
  if (!o.dueDate) throw new ActionError('Due date is required');
  setDb((d) => {
    const isNew = !d.obligations.some((x) => x.id === o.id);
    let next: Db = { ...d, obligations: isNew ? [o, ...d.obligations] : d.obligations.map((x) => (x.id === o.id ? o : x)) };
    if (o.assetId) next = withEvent(next, o.assetId, 'obligation', `${isNew ? 'Renewal added' : 'Renewal updated'}: ${o.title} due ${fmtDate(o.dueDate)}`);
    for (const uidN of o.notifyIds) if (uidN !== me() && isNew) next = withNotif(next, uidN, `You'll be reminded about "${o.title}" due ${fmtDate(o.dueDate)}`, '/renewals', 'reminder');
    return withLog(next, isNew ? 'created' : 'updated', 'Renewal', o.title, o.id);
  });
}

/** "Mark renewed / paid": closes this occurrence and creates the next one in the series (PRD §8.2). */
export function completeObligation(id: string, info: { paidOn: string; amount?: number; note?: string }): Obligation | null {
  let created: Obligation | null = null;
  setDb((d) => {
    const o = d.obligations.find((x) => x.id === id);
    if (!o) throw new ActionError('Renewal not found');
    let next: Db = { ...d, obligations: d.obligations.map((x) => (x.id === id ? { ...x, status: 'completed', completedAt: info.paidOn + 'T10:00:00', completedBy: me(), amount: info.amount ?? x.amount } : x)) };
    // reminders for a completed item are suppressed: drop unread reminder notifications for it
    next = { ...next, notifications: next.notifications.filter((n) => !n.id.startsWith(`rem_${id}_`)) };
    if (o.assetId) next = withEvent(next, o.assetId, 'obligation', `${o.title} marked renewed / paid on ${fmtDate(info.paidOn)}`, info.note);
    if (info.amount && o.assetId) {
      next = { ...next, expenses: [{ id: uid('exp'), assetId: o.assetId, date: info.paidOn, type: o.type === 'insurance_premium' ? 'insurance' : o.type === 'amc_renewal' ? 'amc' : o.type === 'registration' || o.type === 'puc' ? 'registration' : 'other', amount: info.amount, reference: o.title, createdBy: me() }, ...next.expenses] };
    }
    const nd = nextOf(o);
    if (nd) {
      created = { ...o, ...nd, id: uid('obl'), status: 'open', completedAt: undefined, completedBy: undefined, snoozedUntil: undefined, createdAt: now() };
      next = { ...next, obligations: [created, ...next.obligations] };
    }
    return withLog(next, 'completed', 'Renewal', o.title, id);
  });
  return created;
}

export function cancelObligation(id: string) {
  setDb((d) => {
    const o = d.obligations.find((x) => x.id === id)!;
    let next: Db = { ...d, obligations: d.obligations.map((x) => (x.id === id ? { ...x, status: 'cancelled' } : x)), notifications: d.notifications.filter((n) => !n.id.startsWith(`rem_${id}_`)) };
    if (o.assetId) next = withEvent(next, o.assetId, 'obligation', `${o.title} cancelled — reminders stopped`);
    return withLog(next, 'cancelled', 'Renewal', o.title, id);
  });
}

export function snoozeObligation(id: string, until: string) {
  setDb((d) => withLog({ ...d, obligations: d.obligations.map((x) => (x.id === id ? { ...x, snoozedUntil: until } : x)), notifications: d.notifications.map((n) => (n.id.startsWith(`rem_${id}_`) ? { ...n, read: true } : n)) }, 'snoozed', 'Renewal', `until ${fmtDate(until)}`, id));
}

// ---------- Tasks ----------
function withTask(d: Db, p: Partial<Task> & Pick<Task, 'title' | 'dueDate'>): Db {
  const t: Task = { id: uid('tsk'), priority: 'medium', status: 'pending', recurrence: 'none', reminders: ['rp_1d'], createdAt: now(), createdBy: me(), ...p };
  let next = { ...d, tasks: [t, ...d.tasks] };
  if (t.assetId) next = withEvent(next, t.assetId, 'task', `Task created: ${t.title}`);
  if (t.assigneeId && t.assigneeId !== me()) next = withNotif(next, t.assigneeId, `New task assigned: ${t.title} (due ${fmtDate(t.dueDate)})`, '/tasks', 'assignment');
  return next;
}

export function saveTask(t: Task) {
  if (!t.title.trim()) throw new ActionError('Title is required');
  if (!t.dueDate) throw new ActionError('Due date is required');
  const d0 = getDb();
  const assignee = d0.users.find((u) => u.id === t.assigneeId);
  if (t.assigneeId && (!assignee || assignee.status !== 'active')) throw new ActionError('Tasks can be assigned only to active users');
  setDb((d) => {
    const old = d.tasks.find((x) => x.id === t.id);
    if (!old) return withLog(withTask(d, t), 'created', 'Task', t.title, t.id);
    let next: Db = { ...d, tasks: d.tasks.map((x) => (x.id === t.id ? t : x)) };
    if (t.assetId) next = withEvent(next, t.assetId, 'task', `Task updated: ${t.title}`);
    if (t.assigneeId && t.assigneeId !== old.assigneeId && t.assigneeId !== me()) next = withNotif(next, t.assigneeId, `Task assigned to you: ${t.title}`, '/tasks', 'assignment');
    return withLog(next, 'updated', 'Task', t.title, t.id);
  });
}

export function setTaskStatus(id: string, status: Task['status']) {
  setDb((d) => {
    const t = d.tasks.find((x) => x.id === id);
    if (!t) throw new ActionError('Task not found');
    const done = status === 'done';
    let next: Db = {
      ...d,
      tasks: d.tasks.map((x) => (x.id === id ? { ...x, status, completedAt: done ? now() : undefined, completedBy: done ? me() : undefined } : x)),
      notifications: done || status === 'cancelled' ? d.notifications.filter((n) => !n.id.startsWith(`rem_${id}_`)) : d.notifications,
    };
    if (t.assetId) next = withEvent(next, t.assetId, 'task', `Task "${t.title}" → ${status.replace('_', ' ')}`);
    if (done) {
      const nd = nextOf(t);
      if (nd) next = withTask(next, { ...t, ...nd, id: uid('tsk'), status: 'pending', completedAt: undefined, completedBy: undefined });
    }
    return withLog(next, `status → ${status}`, 'Task', t.title, id);
  });
}

// ---------- Documents ----------
export function saveDoc(doc: Doc, file?: { name: string; size: number }) {
  if (!doc.title.trim()) throw new ActionError('Title is required');
  if (!doc.ownerId) throw new ActionError('Every document must belong to an asset, vendor, branch, compliance item or user');
  if (doc.expiryDate && doc.issueDate && doc.expiryDate < doc.issueDate) throw new ActionError('Expiry date is before the issue date');
  setDb((d) => {
    const isNew = !d.docs.some((x) => x.id === doc.id);
    if (isNew && !file) throw new ActionError('Attach a file');
    const saved: Doc = isNew ? { ...doc, versions: [{ version: 1, fileName: file!.name, size: file!.size, uploadedAt: now(), uploadedBy: me() }] } : doc;
    let next: Db = { ...d, docs: isNew ? [saved, ...d.docs] : d.docs.map((x) => (x.id === doc.id ? saved : x)) };
    if (doc.ownerType === 'asset') next = withEvent(next, doc.ownerId, 'document', `Document ${isNew ? 'added' : 'updated'}: ${doc.title}`);
    if (isNew && doc.expiryDate) {
      next = withObligation(next, { title: `${doc.title} expires`, type: 'licence', docId: doc.id, assetId: doc.ownerType === 'asset' ? doc.ownerId : undefined, dueDate: doc.expiryDate, reminders: ['rp_30d', 'rp_7d'] });
    }
    return withLog(next, isNew ? 'uploaded' : 'updated', 'Document', doc.title, doc.id);
  });
}

export function addDocVersion(docId: string, file: { name: string; size: number }) {
  setDb((d) => {
    const doc = d.docs.find((x) => x.id === docId)!;
    const v = Math.max(...doc.versions.map((x) => x.version)) + 1;
    let next: Db = { ...d, docs: d.docs.map((x) => (x.id === docId ? { ...x, versions: [...x.versions, { version: v, fileName: file.name, size: file.size, uploadedAt: now(), uploadedBy: me() }] } : x)) };
    if (doc.ownerType === 'asset') next = withEvent(next, doc.ownerId, 'document', `New version v${v} of ${doc.title}`);
    return withLog(next, 'new version', 'Document', `${doc.title} v${v}`, docId);
  });
}

export function deleteDoc(id: string) {
  setDb((d) => {
    const doc = d.docs.find((x) => x.id === id);
    if (!doc) return d;
    // the asset / vendor / branch it belonged to is not touched; its own expiry reminder is cancelled
    let next: Db = { ...d, docs: d.docs.filter((x) => x.id !== id), shareLinks: d.shareLinks.filter((s) => s.docId !== id), obligations: d.obligations.map((o) => (o.docId === id && o.status === 'open' ? { ...o, status: 'cancelled' as const } : o)) };
    if (doc.ownerType === 'asset') next = withEvent(next, doc.ownerId, 'document', `Document deleted: ${doc.title}`);
    return withLog(next, 'deleted', 'Document', doc.title, id);
  });
}

// ---------- Maintenance ----------
export function saveService(s: ServiceLog) {
  if (!s.workDone.trim()) throw new ActionError('Describe the work done');
  if (s.cost < 0) throw new ActionError('Cost cannot be negative');
  setDb((d) => {
    const isNew = !d.serviceLogs.some((x) => x.id === s.id);
    const a = assetOf(d, s.assetId);
    let next: Db = { ...d, serviceLogs: isNew ? [s, ...d.serviceLogs] : d.serviceLogs.map((x) => (x.id === s.id ? s : x)) };
    // service cost flows into lifecycle expenses (one row per service, kept in sync)
    const ref = `SRV:${s.id}`;
    next = { ...next, expenses: next.expenses.filter((e) => e.reference !== ref) };
    if (s.cost > 0) next = { ...next, expenses: [{ id: uid('exp'), assetId: s.assetId, date: s.date, type: s.type === 'breakdown' ? 'repair' : 'service', amount: s.cost, vendorId: s.vendorId, reference: ref, createdBy: me() }, ...next.expenses] };
    if (isNew && s.scheduleId) {
      const sch = next.schedules.find((x) => x.id === s.scheduleId);
      if (sch?.basis === 'date' && sch.intervalDays) {
        next = { ...next, schedules: next.schedules.map((x) => (x.id === sch.id ? { ...x, nextDue: addDays(s.date, sch.intervalDays!) } : x)) };
      }
    }
    next = withEvent(next, a.id, 'service', `${isNew ? 'Service logged' : 'Service updated'}: ${s.workDone}`, s.cost ? `Cost ₹${s.cost.toLocaleString('en-IN')}` : undefined);
    return withLog(next, isNew ? 'logged' : 'updated', 'Service', `${a.code} ${s.workDone}`, s.id);
  });
}

export function deleteService(id: string) {
  setDb((d) => {
    const s = d.serviceLogs.find((x) => x.id === id)!;
    let next: Db = { ...d, serviceLogs: d.serviceLogs.filter((x) => x.id !== id), expenses: d.expenses.filter((e) => e.reference !== `SRV:${id}`) };
    next = withEvent(next, s.assetId, 'service', `Service entry deleted: ${s.workDone}`);
    return withLog(next, 'deleted', 'Service', s.workDone, id);
  });
}

export function saveCalibration(c: import('./types').CalibrationRecord) {
  if (!c.certificateNo.trim()) throw new ActionError('Certificate number is required');
  if (c.nextDue <= c.calibratedOn) throw new ActionError('Next due date must be after the calibration date');
  setDb((d) => {
    const isNew = !d.calibrations.some((x) => x.id === c.id);
    const a = assetOf(d, c.assetId);
    let next: Db = { ...d, calibrations: isNew ? [c, ...d.calibrations] : d.calibrations.map((x) => (x.id === c.id ? c : x)) };
    next = withEvent(next, a.id, 'calibration', `Calibration ${c.result} — cert. ${c.certificateNo}, next due ${fmtDate(c.nextDue)}`, c.remarks);
    if (c.result === 'fail') {
      next = withTask(next, { title: `Calibration failed — repair or replace ${a.name}`, assetId: a.id, priority: 'high', dueDate: addDays(today(), 3) });
    }
    return withLog(next, isNew ? 'recorded' : 'updated', 'Calibration', `${a.code} ${c.result}`, c.id);
  });
}

export function saveExpense(e: Expense) {
  if (!(e.amount > 0)) throw new ActionError('Amount must be more than zero');
  setDb((d) => {
    const isNew = !d.expenses.some((x) => x.id === e.id);
    let next: Db = { ...d, expenses: isNew ? [e, ...d.expenses] : d.expenses.map((x) => (x.id === e.id ? e : x)) };
    next = withEvent(next, e.assetId, 'expense', `Expense ${isNew ? 'added' : 'updated'}: ${e.type} ₹${e.amount.toLocaleString('en-IN')}`);
    return withLog(next, isNew ? 'created' : 'updated', 'Expense', `₹${e.amount}`, e.id);
  });
}

// ---------- Contacts ----------
export function mapContact(assetId: string, contactId: string, purpose: string) {
  if (!contactId) throw new ActionError('Choose a contact');
  if (!purpose.trim()) throw new ActionError('Purpose is required — e.g. "Breakdown service"');
  setDb((d) => {
    const c = d.contacts.find((x) => x.id === contactId)!;
    let next: Db = { ...d, assetContacts: [{ id: uid('ac'), assetId, contactId, purpose }, ...d.assetContacts] };
    next = withEvent(next, assetId, 'contact', `Contact mapped: ${purpose} — ${c.name}`);
    return withLog(next, 'mapped', 'Contact', `${c.name} → ${purpose}`, assetId);
  });
}

export function unmapContact(id: string) {
  setDb((d) => {
    const m = d.assetContacts.find((x) => x.id === id)!;
    const c = d.contacts.find((x) => x.id === m.contactId);
    let next: Db = { ...d, assetContacts: d.assetContacts.filter((x) => x.id !== id) };
    next = withEvent(next, m.assetId, 'contact', `Contact removed: ${c?.name}`);
    return withLog(next, 'unmapped', 'Contact', c?.name ?? '', m.assetId);
  });
}

// ---------- Requests & approvals ----------
export function matchWorkflow(d: Db, type: RequestType, value: number) {
  return d.workflows
    .filter((w) => w.isActive && w.requestType === type && (w.minValue ?? 0) <= value && (w.maxValue === undefined || w.maxValue === null || value <= w.maxValue))
    .sort((a, b) => a.priority - b.priority)[0];
}

export function approversFor(d: Db, r: Request, level: number): User[] {
  const wf = d.workflows.find((w) => w.id === r.workflowId);
  const lv = wf?.levels.find((l) => l.level === level);
  const active = d.users.filter((u) => u.status === 'active');
  if (!lv) return active.filter((u) => u.role === 'admin' || u.role === 'owner');
  const a = d.assets.find((x) => x.id === r.assetId);
  switch (lv.approverType) {
    case 'role': return active.filter((u) => u.role === lv.approverId);
    case 'member': return active.filter((u) => u.id === lv.approverId);
    case 'branch_manager': {
      const b = d.branches.find((x) => x.id === (a?.branchId ?? d.users.find((u) => u.id === r.requestedBy)?.branchId));
      return active.filter((u) => u.id === b?.managerId);
    }
    case 'department_head': {
      const dep = d.departments.find((x) => x.id === (a?.departmentId ?? d.users.find((u) => u.id === r.requestedBy)?.departmentId));
      return active.filter((u) => u.id === dep?.headId);
    }
  }
}

export function canAct(d: Db, user: User | null, r: Request): boolean {
  if (!user || r.status !== 'pending') return false;
  if (user.id === r.requestedBy && user.role !== 'owner') return false;
  return user.role === 'owner' || approversFor(d, r, r.currentLevel).some((u) => u.id === user.id);
}

export function createRequest(p: { type: RequestType; title: string; assetId?: string; categoryId?: string; quantity?: number; estimatedValue?: number; justification: string; neededBy?: string; payload?: Record<string, string> }): Request {
  if (!p.title.trim()) throw new ActionError('Title is required');
  if (!p.justification.trim()) throw new ActionError('Please add a justification');
  let created!: Request;
  setDb((d) => {
    const wf = matchWorkflow(d, p.type, p.estimatedValue ?? 0);
    const { no, counters } = nextNo('REQ', d);
    created = {
      id: uid('req'), no, ...p, requestedBy: me(), workflowId: wf?.id, currentLevel: 1, status: 'pending',
      actions: [{ level: 0, approverId: me(), action: 'submitted', at: now() }], createdAt: now(),
    };
    let next: Db = { ...d, counters, requests: [created, ...d.requests] };
    for (const u of approversFor(next, created, 1)) next = withNotif(next, u.id, `Approval needed: ${created.no} ${created.title}`, `/requests/inbox`, 'approval');
    if (p.assetId) next = withEvent(next, p.assetId, 'request', `Request ${no} raised: ${p.title}`);
    return withLog(next, 'raised', 'Request', `${no} ${p.title}`, created.id);
  });
  return created;
}

export function actOnRequest(id: string, approve: boolean, comments: string) {
  const d0 = getDb();
  const r = d0.requests.find((x) => x.id === id);
  if (!r) throw new ActionError('Request not found');
  const user = d0.users.find((u) => u.id === me()) ?? null;
  if (!canAct(d0, user, r)) throw new ActionError('You are not an approver for this level');
  if (!approve && !comments.trim()) throw new ActionError('Add a comment explaining the rejection');
  setDb((d) => {
    const wf = d.workflows.find((w) => w.id === r.workflowId);
    const maxLevel = wf ? Math.max(...wf.levels.map((l) => l.level)) : 1;
    const action = { level: r.currentLevel, approverId: me(), action: approve ? 'approved' : 'rejected', comments, at: now() } as const;
    let updated: Request = { ...r, actions: [...r.actions, action] };
    let next = d;
    if (!approve) {
      updated = { ...updated, status: 'rejected' };
      const ids = (r.payload?.transferIds ?? '').split(',').filter(Boolean);
      next = { ...next, transfers: next.transfers.map((t) => (ids.includes(t.id) ? { ...t, status: 'rejected' } : t)) };
      next = withNotif(next, r.requestedBy, `${r.no} was rejected: ${comments}`, '/requests/mine', 'approval');
    } else if (r.currentLevel < maxLevel) {
      updated = { ...updated, currentLevel: r.currentLevel + 1 };
      next = { ...next, requests: next.requests.map((x) => (x.id === id ? updated : x)) };
      for (const u of approversFor(next, updated, updated.currentLevel)) next = withNotif(next, u.id, `Approval needed (level ${updated.currentLevel}): ${r.no} ${r.title}`, '/requests/inbox', 'approval');
      next = withNotif(next, r.requestedBy, `${r.no} approved at level ${r.currentLevel}; waiting for level ${updated.currentLevel}`, '/requests/mine', 'approval');
    } else {
      updated = { ...updated, status: 'approved' };
      next = applyRequest(next, updated);
      next = withNotif(next, r.requestedBy, `${r.no} is approved`, '/requests/mine', 'approval');
    }
    next = { ...next, requests: next.requests.map((x) => (x.id === id ? updated : x)) };
    if (r.assetId) next = withEvent(next, r.assetId, 'request', `${r.no} ${approve ? 'approved' : 'rejected'} at level ${r.currentLevel}`, comments || undefined);
    return withLog(next, approve ? 'approved' : 'rejected', 'Request', `${r.no} level ${r.currentLevel}`, id);
  });
}

function applyRequest(d: Db, r: Request): Db {
  const p = r.payload ?? {};
  switch (r.type) {
    case 'transfer':
      return completePendingTransfers(d, (p.transferIds ?? '').split(',').filter(Boolean));
    case 'status_change':
    case 'disposal': {
      const st = p.statusId ?? d.statuses.find((s) => /dispos/i.test(s.name))?.id;
      return r.assetId && st ? applyStatus(d, r.assetId, st, p.reason || r.justification, p.notes) : d;
    }
    case 'repair': {
      const st = d.statuses.find((s) => /repair/i.test(s.name));
      let next = r.assetId && st ? applyStatus(d, r.assetId, st.id, 'Repair approved', r.title) : d;
      if (r.assetId) next = withTask(next, { title: `Repair: ${r.title}`, assetId: r.assetId, priority: 'high', dueDate: r.neededBy ?? addDays(today(), 3) });
      return next;
    }
    case 'addition': {
      if (!r.assetId) return d;
      const { no, counters } = nextNo('ADD', d);
      const add: Addition = { id: uid('add'), no, assetId: r.assetId, date: today(), putToUseDate: p.putToUseDate || today(), description: r.title, amount: r.estimatedValue ?? 0, status: 'capitalised', createdBy: r.requestedBy, invoiceNo: p.invoiceNo };
      let next: Db = { ...d, counters, additions: [add, ...d.additions] };
      const a = assetOf(next, r.assetId);
      next = withLedger(next, { assetId: a.id, book: 'books', type: 'addition', date: add.putToUseDate, gross: add.amount, depreciation: 0, branchId: a.branchId, costCentreId: a.costCentreId });
      return withEvent(next, a.id, 'addition', `Capital addition ${no} capitalised: ₹${add.amount.toLocaleString('en-IN')}`, add.description);
    }
    case 'return': {
      if (!r.assetId) return d;
      const a = assetOf(d, r.assetId);
      const store = d.statuses.find((s) => /storage|store/i.test(s.name));
      let next = withTransferRow(d, a, { branchId: a.branchId, locationId: a.locationId, departmentId: a.departmentId, custodianId: undefined }, 'assignment', today(), 'Returned to store (approved request)', 'completed');
      next = patchAsset(next, a.id, { custodianId: undefined, statusId: store?.id ?? a.statusId });
      return next;
    }
    default:
      return d;
  }
}

export function cancelRequest(id: string) {
  setDb((d) => {
    const r = d.requests.find((x) => x.id === id)!;
    const ids = (r.payload?.transferIds ?? '').split(',').filter(Boolean);
    let next: Db = {
      ...d,
      requests: d.requests.map((x) => (x.id === id ? { ...x, status: 'cancelled', actions: [...x.actions, { level: x.currentLevel, approverId: me(), action: 'cancelled', at: now() }] } : x)),
      transfers: d.transfers.filter((t) => !ids.includes(t.id)),
    };
    return withLog(next, 'cancelled', 'Request', r.no, id);
  });
}

// ---------- Labels, scans & audits ----------
export function recordScan(assetId: string, branchId?: string, locationId?: string, sessionId?: string, source: 'scan' | 'manual' = 'scan') {
  setDb((d) => {
    const a = assetOf(d, assetId);
    let next: Db = { ...d, scans: [{ id: uid('scn'), assetId, at: now(), by: me(), branchId, locationId, sessionId, source }, ...d.scans] };
    next = withEvent(next, a.id, 'scan', `Scanned at ${d.locations.find((l) => l.id === locationId)?.name ?? nameBranch(d, branchId)}`);
    return next;
  });
}

export function createAuditSession(s: Omit<AuditSession, 'id' | 'items' | 'status' | 'createdBy'>): AuditSession {
  const d0 = getDb();
  const expected = d0.assets.filter(
    (a) => !a.archived && a.branchId === s.branchId && (!s.locationIds.length || s.locationIds.includes(a.locationId ?? '')) && (!s.categoryIds.length || s.categoryIds.includes(a.categoryId)),
  );
  if (!expected.length) throw new ActionError('No assets match this branch, location and category selection');
  const session: AuditSession = { ...s, id: uid('aud'), status: 'planned', createdBy: me(), items: expected.map((a) => ({ assetId: a.id, expectedLocationId: a.locationId })) };
  setDb((d) => withLog({ ...d, auditSessions: [session, ...d.auditSessions] }, 'created', 'Audit session', `${s.name} (${expected.length} assets)`, session.id));
  return session;
}

export function scanInSession(sessionId: string, code: string, foundLocationId?: string): { result: AuditItem['result']; asset?: Asset } {
  const d0 = getDb();
  const s = d0.auditSessions.find((x) => x.id === sessionId);
  if (!s) throw new ActionError('Session not found');
  const a = d0.assets.find((x) => x.code.toLowerCase() === code.trim().toLowerCase() || x.serialNo?.toLowerCase() === code.trim().toLowerCase());
  if (!a) throw new ActionError(`No asset with code or serial "${code}"`);
  const existing = s.items.find((i) => i.assetId === a.id);
  if (existing?.scannedAt) throw new ActionError(`${a.code} was already scanned in this session`);
  const result: AuditItem['result'] = !existing ? 'unexpected' : foundLocationId && existing.expectedLocationId && foundLocationId !== existing.expectedLocationId ? 'moved' : 'found';
  setDb((d) => {
    const items = existing
      ? s.items.map((i) => (i.assetId === a.id ? { ...i, result, foundLocationId, scannedAt: now(), scannedBy: me() } : i))
      : [...s.items, { assetId: a.id, result, foundLocationId, scannedAt: now(), scannedBy: me() }];
    const next: Db = { ...d, auditSessions: d.auditSessions.map((x) => (x.id === sessionId ? { ...x, items, status: 'in_progress' } : x)) };
    return next;
  });
  recordScan(a.id, s.branchId, foundLocationId, sessionId);
  return { result, asset: a };
}

export function completeAuditSession(id: string) {
  setDb((d) => {
    const s = d.auditSessions.find((x) => x.id === id)!;
    const items = s.items.map((i) => (i.scannedAt ? i : { ...i, result: 'missing' as const }));
    return withLog({ ...d, auditSessions: d.auditSessions.map((x) => (x.id === id ? { ...x, items, status: 'completed' } : x)) }, 'completed', 'Audit session', `${s.name}: ${items.filter((i) => i.result === 'missing').length} missing`, id);
  });
}

export function resolveAuditItem(sessionId: string, assetId: string, resolution: 'update_location' | 'mark_lost' | 'accept' | 'found_later') {
  setDb((d) => {
    const s = d.auditSessions.find((x) => x.id === sessionId)!;
    const item = s.items.find((i) => i.assetId === assetId)!;
    let next = d;
    const a = assetOf(next, assetId);
    if (resolution === 'update_location' && item.foundLocationId) {
      next = withTransferRow(next, a, { branchId: s.branchId, locationId: item.foundLocationId, departmentId: a.departmentId, custodianId: a.custodianId }, 'audit', today(), `Audit ${s.name}: found at a different location`, 'completed');
      next = patchAsset(next, assetId, { branchId: s.branchId, locationId: item.foundLocationId });
    }
    if (resolution === 'mark_lost') {
      const lost = next.statuses.find((x) => /lost/i.test(x.name));
      if (lost) next = applyStatus(next, assetId, lost.id, `Not found in audit ${s.name}`);
    }
    const label = { update_location: 'Location updated', mark_lost: 'Marked lost', accept: 'Accepted as is', found_later: 'Found later' }[resolution];
    next = { ...next, auditSessions: next.auditSessions.map((x) => (x.id === sessionId ? { ...x, items: x.items.map((i) => (i.assetId === assetId ? { ...i, resolution: label, resolvedAt: now() } : i)) } : x)) };
    return withLog(next, 'resolved', 'Audit item', `${a.code}: ${label}`, sessionId);
  });
}

// ---------- Finance ----------
export function previewDepreciation(d: Db, periodId: string, assetIds: string[]) {
  const p = d.periods.find((x) => x.id === periodId)!;
  return assetIds
    .map((id) => d.assets.find((a) => a.id === id)!)
    .filter((a) => a && (a.putToUseDate || a.purchaseDate || '9') <= p.end)
    .map((a) => {
      const charge = booksChargeBetween(d, a, p.start, p.end);
      return { asset: a, charge };
    })
    .filter((x) => x.charge > 0);
}

export function postDepreciation(periodId: string, assetIds: string[]): DepRun {
  const d0 = getDb();
  const p = d0.periods.find((x) => x.id === periodId);
  if (!p) throw new ActionError('Choose a period');
  if (p.status === 'locked') throw new ActionError('This period is locked');
  if (d0.depRuns.some((r) => r.periodId === periodId && r.book === 'books' && r.status === 'posted')) throw new ActionError('Depreciation is already posted for this period. Reverse it first to re-run.');
  const prev = d0.periods.filter((x) => x.fy === p.fy && x.no < p.no);
  const missing = prev.find((x) => !d0.depRuns.some((r) => r.periodId === x.id && r.status === 'posted'));
  if (missing) throw new ActionError(`Post ${new Date(missing.start).toLocaleString('en-IN', { month: 'long' })} first — periods are posted in order.`);
  const lines = previewDepreciation(d0, periodId, assetIds);
  const byCc: Record<string, number> = {};
  lines.forEach((l) => (byCc[l.asset.costCentreId ?? 'none'] = (byCc[l.asset.costCentreId ?? 'none'] ?? 0) + l.charge));
  const run: DepRun = {
    id: uid('run'), book: 'books', periodId, status: 'posted', total: lines.reduce((s, l) => s + l.charge, 0),
    lines: lines.map((l) => ({ assetId: l.asset.id, opening: 0, charge: l.charge, closing: 0 })),
    postings: Object.entries(byCc).map(([costCentreId, amount]) => ({ costCentreId, amount })),
    postedAt: now(), postedBy: me(),
  };
  setDb((d) => {
    let next: Db = { ...d, depRuns: [run, ...d.depRuns], periods: d.periods.map((x) => (x.id === periodId ? { ...x, status: 'closed' } : x)) };
    for (const l of lines) next = withLedger(next, { assetId: l.asset.id, book: 'books', type: 'depreciation', date: p.end, gross: 0, depreciation: l.charge, branchId: l.asset.branchId, costCentreId: l.asset.costCentreId });
    return withLog(next, 'posted', 'Depreciation run', `${new Date(p.start).toLocaleString('en-IN', { month: 'short', year: 'numeric' })}: ₹${run.total.toLocaleString('en-IN')}`, run.id);
  });
  return run;
}

export function reverseDepreciation(runId: string) {
  setDb((d) => {
    const run = d.depRuns.find((r) => r.id === runId)!;
    const p = d.periods.find((x) => x.id === run.periodId)!;
    if (p.status === 'locked') throw new ActionError('Unlock the period before reversing');
    const later = d.depRuns.find((r) => r.status === 'posted' && r.book === run.book && (d.periods.find((x) => x.id === r.periodId)?.start ?? '') > p.start);
    if (later) throw new ActionError('Reverse later periods first');
    let next: Db = { ...d, depRuns: d.depRuns.map((r) => (r.id === runId ? { ...r, status: 'reversed' } : r)), periods: d.periods.map((x) => (x.id === p.id ? { ...x, status: 'open' } : x)) };
    for (const l of run.lines) {
      const a = d.assets.find((x) => x.id === l.assetId);
      if (a) next = withLedger(next, { assetId: a.id, book: 'books', type: 'reversal', date: p.end, gross: 0, depreciation: -l.charge, branchId: a.branchId, costCentreId: a.costCentreId });
    }
    return withLog(next, 'reversed', 'Depreciation run', `${p.fy} period ${p.no}`, runId);
  });
}

export function setAccountsAmount(runId: string, costCentreId: string, amount: number | undefined, voucher: string) {
  setDb((d) => withLog({ ...d, depRuns: d.depRuns.map((r) => (r.id === runId ? { ...r, postings: r.postings.map((p) => (p.costCentreId === costCentreId ? { ...p, accountsAmount: amount, voucher } : p)) } : r)) }, 'accounts amount', 'Depreciation run', `${costCentreId}: ₹${amount ?? 0}`, runId));
}

export function setPeriodStatus(id: string, status: 'open' | 'closed' | 'locked') {
  setDb((d) => {
    const p = d.periods.find((x) => x.id === id)!;
    return withLog({ ...d, periods: d.periods.map((x) => (x.id === id ? { ...x, status, lockedAt: status === 'locked' ? now() : undefined, lockedBy: status === 'locked' ? me() : undefined } : x)) }, status === 'locked' ? 'locked' : 'unlocked', 'Financial period', `${p.fy} P${p.no}`, id);
  });
}

export function saveAddition(a: Addition, capitalise: boolean) {
  if (!(a.amount > 0)) throw new ActionError('Amount must be more than zero');
  if (!a.description.trim()) throw new ActionError('Description is required');
  const d0 = getDb();
  if (capitalise && isLocked(d0, a.putToUseDate)) throw new ActionError('Put-to-use date is in a locked period');
  setDb((d) => {
    const isNew = !d.additions.some((x) => x.id === a.id);
    let row = a;
    let next = d;
    if (isNew) {
      const { no, counters } = nextNo('ADD', d);
      row = { ...a, no };
      next = { ...next, counters };
    }
    row = { ...row, status: capitalise ? 'capitalised' : row.status };
    next = { ...next, additions: isNew ? [row, ...next.additions] : next.additions.map((x) => (x.id === row.id ? row : x)) };
    if (capitalise) {
      const asset = assetOf(next, row.assetId);
      next = withLedger(next, { assetId: asset.id, book: 'books', type: 'addition', date: row.putToUseDate, gross: row.amount, depreciation: 0, branchId: asset.branchId, costCentreId: asset.costCentreId });
      next = withLedger(next, { assetId: asset.id, book: 'income_tax', type: 'addition', date: row.putToUseDate, gross: row.amount, depreciation: 0, branchId: asset.branchId, costCentreId: asset.costCentreId });
      next = withEvent(next, asset.id, 'addition', `Capital addition ${row.no} capitalised: ₹${row.amount.toLocaleString('en-IN')}`, row.description);
    }
    return withLog(next, capitalise ? 'capitalised' : 'saved', 'Capital addition', `${row.no} ₹${row.amount}`, row.id);
  });
}

// ---------- Notifications & reminders ----------
/** Simulated reminder engine: creates a notification for each reminder whose time has passed (deduped, suppressed when done). */
export function syncReminders() {
  setDb((d) => {
    let next = d;
    const presets = d.reminderPresets;
    const items: { key: string; title: string; due: string; time?: string; reminders: string[]; link: string; users: string[] }[] = [];
    d.obligations.filter((o) => o.status === 'open' && (!o.snoozedUntil || o.snoozedUntil <= today())).forEach((o) => items.push({ key: o.id, title: o.title, due: o.dueDate, time: o.dueTime, reminders: o.reminders, link: o.assetId ? `/assets/${o.assetId}#due` : '/renewals', users: o.notifyIds.length ? o.notifyIds : [o.createdBy] }));
    d.tasks.filter((t) => t.status === 'pending' || t.status === 'in_progress').forEach((t) => items.push({ key: t.id, title: t.title, due: t.dueDate, time: t.dueTime, reminders: t.reminders, link: '/tasks', users: [t.assigneeId ?? t.createdBy] }));
    for (const it of items) {
      const due = new Date(`${it.due}T${it.time || '09:00'}:00`).getTime();
      const fired = it.reminders
        .map((id) => presets.find((p) => p.id === id))
        .filter((p): p is NonNullable<typeof p> => !!p && reminderAt(p, it.due, it.time) <= Date.now())
        .sort((a, b) => a.minutesBefore - b.minutesBefore)[0];
      if (!fired) continue;
      const days = Math.round((due - Date.now()) / 86_400_000);
      const when = days < 0 ? `was due ${fmtDate(it.due)} (overdue)` : days === 0 ? 'is due today' : `is due on ${fmtDate(it.due)}`;
      for (const u of it.users) next = withNotif(next, u, `Reminder: ${it.title} ${when}`, it.link, 'reminder', `rem_${it.key}_${fired.id}_${u}`);
    }
    return next;
  });
}

export function markNotifications(ids: string[] | 'all', userId: string) {
  setDb((d) => ({ ...d, notifications: d.notifications.map((n) => ((ids === 'all' && (n.userId === userId || n.userId === 'all')) || (ids !== 'all' && ids.includes(n.id)) ? { ...n, read: true } : n)) }));
}

// ---------- Branding ----------
export function saveBrandDraft(t: BrandTokens) {
  setDb((d) => withLog({ ...d, settings: { ...d.settings, brandingDraft: t } }, 'saved draft', 'Branding', t.displayName));
}

export function publishBrand(t: BrandTokens) {
  setDb((d) => {
    const v = d.settings.brandingPublished.version + 1;
    const pub = { version: v, tokens: t, publishedAt: now(), publishedBy: me() };
    return withLog({ ...d, settings: { ...d.settings, brandingDraft: t, brandingPublished: pub, brandingHistory: [d.settings.brandingPublished, ...d.settings.brandingHistory].slice(0, 10) } }, 'published', 'Branding', `version ${v}`);
  });
}

export function restoreBrand(version: number) {
  const d0 = getDb();
  const old = d0.settings.brandingHistory.find((h) => h.version === version);
  if (!old) throw new ActionError('Version not found');
  publishBrand(old.tokens);
}

export { fyOf };

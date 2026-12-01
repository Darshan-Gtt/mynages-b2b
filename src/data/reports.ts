import type { Asset, Db } from '../lib/types';
import { ASSET_CLASS_LABEL, COVERAGE_LABEL, CRITICALITY_LABEL, currentCoverages, coverageState, custodyLabel, isDisposed, isServiceContract, latestCalibration, nameOf } from '../lib/compute';
import { booksNbv, booksSchedule, grossCost, itSchedule } from '../lib/depreciation';
import { fyOf, fyStart, groupBy, label, sum, today } from '../lib/utils';

export interface ReportCol { key: string; header: string; num?: boolean; money?: boolean }
export interface ReportResult { columns: ReportCol[]; rows: Record<string, string | number>[]; totals?: string[] }
export interface ReportCtx { assets: Asset[]; from: string; to: string; branchId?: string; categoryId?: string }
/** summaryBy: the column a FAR report groups on — the report page then offers a one-line-per-group Summary view. */
export interface ReportDef { id: string; code: string; group: string; title: string; description: string; usesDates?: boolean; summaryBy?: string; build: (db: Db, c: ReportCtx) => ReportResult }

const reg = (db: Db, a: Asset, asOf: string) => {
  const nbv = booksNbv(db, a, asOf);
  const gross = a.purchaseCost + sum(db.additions.filter((x) => x.assetId === a.id && x.status === 'capitalised' && x.putToUseDate <= asOf), (x) => x.amount);
  return { code: a.code, name: a.name, category: nameOf.category(db, a.categoryId), branch: nameOf.branch(db, a.branchId), location: nameOf.location(db, a.locationId), department: nameOf.department(db, a.departmentId), custodian: custodyLabel(db, a), costCentre: nameOf.costCentre(db, a.costCentreId), putToUse: a.putToUseDate ?? '', gross, acc: gross - nbv, nbv };
};
const REG_COLS: ReportCol[] = [
  { key: 'code', header: 'Asset ID' }, { key: 'name', header: 'Asset' }, { key: 'category', header: 'Category' }, { key: 'branch', header: 'Branch' }, { key: 'location', header: 'Location' },
  { key: 'putToUse', header: 'Put to use' }, { key: 'gross', header: 'Gross block', money: true }, { key: 'acc', header: 'Acc. depreciation', money: true }, { key: 'nbv', header: 'Net block', money: true },
];
const far = (by: 'category' | 'branch' | 'department' | 'custodian' | 'costCentre' | 'location', title: string, code: string): ReportDef => ({
  id: `far-${by}`, code, group: 'Fixed Assets Register', title, summaryBy: by, description: `Gross block, accumulated depreciation and net block as at the end date, grouped by ${label(by).toLowerCase()}.`,
  build: (db, c) => {
    // location names repeat across hospitals ("First floor · ICU"), so group by branch › location
    const rows = c.assets.filter((a) => !isDisposed(db, a)).map((a) => reg(db, a, c.to)).map((r) => (by === 'location' ? { ...r, location: `${r.branch} › ${r.location}` } : r)).sort((x, y) => String(x[by]).localeCompare(String(y[by])) || x.code.localeCompare(y.code));
    const lead: ReportCol = { key: by, header: label(by === 'costCentre' ? 'cost_centre' : by) };
    return { columns: [lead, ...REG_COLS.filter((x) => x.key !== by)], rows, totals: ['gross', 'acc', 'nbv'] };
  },
});

export const REPORTS: ReportDef[] = [
  far('category', 'FAR — by category', 'RPT-11'), far('branch', 'FAR — by branch', 'RPT-12'), far('department', 'FAR — by department', 'RPT-13'),
  far('custodian', 'FAR — by custodian', 'RPT-14'), far('costCentre', 'FAR — by cost centre', 'RPT-15'),
  far('location', 'FAR — by location (floor / room)', 'RPT-33'),
  {
    id: 'coverage', code: 'RPT-16', group: 'Coverage, Maintenance, Insurance, Warranty', title: 'Coverage report', description: 'Every asset with its current insurance, warranty and AMC status — including assets with no cover.',
    build: (db, c) => ({
      columns: [{ key: 'code', header: 'Asset ID' }, { key: 'name', header: 'Asset' }, { key: 'branch', header: 'Branch' }, { key: 'insurance', header: 'Insurance' }, { key: 'warranty', header: 'Warranty / AMC' }, { key: 'gap', header: 'Gap' }],
      rows: c.assets.filter((a) => !isDisposed(db, a)).map((a) => {
        const cs = currentCoverages(db, a.id);
        const ins = cs.find((x) => x.type === 'insurance');
        const war = cs.find((x) => x.type !== 'insurance');
        const st = (x?: typeof ins) => (x ? `${coverageState(x)} till ${x.endDate}` : 'None');
        return { code: a.code, name: a.name, branch: nameOf.branch(db, a.branchId), insurance: st(ins), warranty: st(war), gap: !ins || coverageState(ins) === 'lapsed' ? 'Uninsured' : '' };
      }),
    }),
  },
  {
    id: 'maintenance', code: 'RPT-17', group: 'Coverage, Maintenance, Insurance, Warranty', title: 'Maintenance report', usesDates: true, description: 'Service and repair events in the period with downtime and cost.',
    build: (db, c) => {
      const ids = new Set(c.assets.map((a) => a.id));
      return {
        columns: [{ key: 'date', header: 'Date' }, { key: 'asset', header: 'Asset' }, { key: 'type', header: 'Type' }, { key: 'work', header: 'Work done' }, { key: 'vendor', header: 'Provider' }, { key: 'downtime', header: 'Downtime (h)', num: true }, { key: 'cost', header: 'Cost', money: true }],
        rows: db.serviceLogs.filter((s) => ids.has(s.assetId) && s.date >= c.from && s.date <= c.to).sort((x, y) => x.date.localeCompare(y.date)).map((s) => ({ date: s.date, asset: nameOf.asset(db, s.assetId), type: label(s.type), work: s.workDone, vendor: nameOf.vendor(db, s.vendorId), downtime: s.downtimeHours ?? 0, cost: s.cost })),
        totals: ['downtime', 'cost'],
      };
    },
  },
  {
    id: 'insurance', code: 'RPT-18', group: 'Coverage, Maintenance, Insurance, Warranty', title: 'Insurance register', description: 'All current policies with sum insured, premium and expiry.',
    build: (db, c) => {
      const ids = new Set(c.assets.map((a) => a.id));
      return {
        columns: [{ key: 'number', header: 'Policy no.' }, { key: 'type', header: 'Policy type' }, { key: 'insurer', header: 'Insurer' }, { key: 'asset', header: 'Asset' }, { key: 'start', header: 'From' }, { key: 'end', header: 'To' }, { key: 'si', header: 'Sum insured', money: true }, { key: 'premium', header: 'Premium', money: true }],
        rows: db.coverages.filter((x) => ids.has(x.assetId) && x.type === 'insurance' && !x.supersededById).map((x) => ({ number: x.number, type: x.policyType ?? '', insurer: nameOf.vendor(db, x.vendorId), asset: nameOf.asset(db, x.assetId), start: x.startDate, end: x.endDate, si: x.sumInsured ?? 0, premium: x.cost ?? 0 })),
        totals: ['si', 'premium'],
      };
    },
  },
  {
    id: 'warranty', code: 'RPT-19', group: 'Coverage, Maintenance, Insurance, Warranty', title: 'Warranty & AMC register', description: 'Warranties and AMC contracts with expiry and value.',
    build: (db, c) => {
      const ids = new Set(c.assets.map((a) => a.id));
      return {
        columns: [{ key: 'type', header: 'Type' }, { key: 'number', header: 'Number' }, { key: 'provider', header: 'Provider' }, { key: 'asset', header: 'Asset' }, { key: 'end', header: 'Valid till' }, { key: 'state', header: 'Status' }, { key: 'value', header: 'Value', money: true }],
        rows: db.coverages.filter((x) => ids.has(x.assetId) && x.type !== 'insurance' && !x.supersededById).map((x) => ({ type: label(x.type), number: x.number, provider: nameOf.vendor(db, x.vendorId), asset: nameOf.asset(db, x.assetId), end: x.endDate, state: coverageState(x), value: x.cost ?? 0 })),
        totals: ['value'],
      };
    },
  },
  {
    id: 'ledger', code: 'RPT-20', group: 'Ledger, Mismatch, Backdated, Additions', title: 'Fixed assets ledger', usesDates: true, description: 'Every value movement in the period (Books and Income-Tax).',
    build: (db, c) => {
      const ids = new Set(c.assets.map((a) => a.id));
      return {
        columns: [{ key: 'no', header: 'Entry' }, { key: 'date', header: 'Date' }, { key: 'asset', header: 'Asset' }, { key: 'book', header: 'Book' }, { key: 'type', header: 'Type' }, { key: 'gross', header: 'Gross ±', money: true }, { key: 'dep', header: 'Depreciation ±', money: true }],
        rows: db.ledger.filter((e) => ids.has(e.assetId) && e.date >= c.from && e.date <= c.to).sort((x, y) => x.date.localeCompare(y.date)).map((e) => ({ no: e.no, date: e.date, asset: nameOf.asset(db, e.assetId), book: e.book === 'books' ? 'Books' : 'Income-Tax', type: label(e.type), gross: e.gross, dep: e.depreciation })),
        totals: ['gross', 'dep'],
      };
    },
  },
  {
    id: 'mismatch', code: 'RPT-21', group: 'Ledger, Mismatch, Backdated, Additions', title: 'Mismatch report', description: 'Depreciation posted in Mynages vs the amount booked in accounts, per cost centre. A positive difference means accounts booked less than Mynages.',
    build: (db) => ({
      columns: [{ key: 'period', header: 'Period' }, { key: 'cc', header: 'Cost centre' }, { key: 'mynages', header: 'Mynages', money: true }, { key: 'accounts', header: 'Accounts', money: true }, { key: 'diff', header: 'Not booked (Mynages − Accounts)', money: true }, { key: 'voucher', header: 'Voucher' }],
      rows: db.depRuns.filter((r) => r.status === 'posted').flatMap((r) => r.postings.filter((p) => p.accountsAmount === undefined || p.accountsAmount !== p.amount).map((p) => ({ period: db.periods.find((x) => x.id === r.periodId)?.start.slice(0, 7) ?? '', cc: nameOf.costCentre(db, p.costCentreId), mynages: p.amount, accounts: p.accountsAmount ?? 0, diff: p.amount - (p.accountsAmount ?? 0), voucher: p.voucher ?? 'Not entered' }))),
      totals: ['diff'],
    }),
  },
  {
    id: 'backdated', code: 'RPT-22', group: 'Ledger, Mismatch, Backdated, Additions', title: 'Backdated entries', description: 'Ledger entries whose effective date is earlier than the entry date by more than the threshold.',
    build: (db, c) => {
      const ids = new Set(c.assets.map((a) => a.id));
      return {
        columns: [{ key: 'no', header: 'Entry' }, { key: 'asset', header: 'Asset' }, { key: 'effective', header: 'Effective date' }, { key: 'recorded', header: 'Recorded on' }, { key: 'days', header: 'Days back', num: true }, { key: 'type', header: 'Type' }],
        rows: db.ledger.filter((e) => ids.has(e.assetId) && e.isBackdated).map((e) => ({ no: e.no, asset: nameOf.asset(db, e.assetId), effective: e.date, recorded: e.createdAt.slice(0, 10), days: Math.round((new Date(e.createdAt).getTime() - new Date(e.date).getTime()) / 86_400_000), type: label(e.type) })),
      };
    },
  },
  {
    id: 'additions', code: 'RPT-23', group: 'Ledger, Mismatch, Backdated, Additions', title: 'Capital additions', usesDates: true, description: 'Additions capitalised in the period.',
    build: (db, c) => {
      const ids = new Set(c.assets.map((a) => a.id));
      return {
        columns: [{ key: 'no', header: 'No.' }, { key: 'asset', header: 'Asset' }, { key: 'desc', header: 'Description' }, { key: 'date', header: 'Put to use' }, { key: 'status', header: 'Status' }, { key: 'amount', header: 'Amount', money: true }],
        rows: db.additions.filter((x) => ids.has(x.assetId) && x.putToUseDate >= c.from && x.putToUseDate <= c.to).map((x) => ({ no: x.no, asset: nameOf.asset(db, x.assetId), desc: x.description, date: x.putToUseDate, status: x.status, amount: x.amount })),
        totals: ['amount'],
      };
    },
  },
  {
    id: 'verification', code: 'RPT-24', group: 'Physical Verification, Shifted Within Unit', title: 'Physical verification', description: 'Results of every audit session — found, moved, missing, unexpected — with resolutions.',
    build: (db) => ({
      columns: [{ key: 'session', header: 'Session' }, { key: 'asset', header: 'Asset' }, { key: 'expected', header: 'Expected at' }, { key: 'found', header: 'Found at' }, { key: 'result', header: 'Result' }, { key: 'resolution', header: 'Resolution' }],
      rows: db.auditSessions.flatMap((s) => s.items.map((i) => ({ session: s.name, asset: nameOf.asset(db, i.assetId), expected: nameOf.location(db, i.expectedLocationId), found: i.foundLocationId ? nameOf.location(db, i.foundLocationId) : '', result: i.result ?? 'pending', resolution: i.resolution ?? '' }))),
    }),
  },
  {
    id: 'shifted', code: 'RPT-25', group: 'Physical Verification, Shifted Within Unit', title: 'Shifted within unit', usesDates: true, description: 'Intra-unit moves (location, department or custodian) in the period.',
    build: (db, c) => {
      const ids = new Set(c.assets.map((a) => a.id));
      return {
        columns: [{ key: 'no', header: 'No.' }, { key: 'date', header: 'Date' }, { key: 'asset', header: 'Asset' }, { key: 'branch', header: 'Branch' }, { key: 'from', header: 'From' }, { key: 'to', header: 'To' }, { key: 'reason', header: 'Reason' }],
        rows: db.transfers.filter((t) => ids.has(t.assetId) && t.scope === 'intra_unit' && t.status === 'completed' && t.date >= c.from && t.date <= c.to).map((t) => ({ no: t.no, date: t.date, asset: nameOf.asset(db, t.assetId), branch: nameOf.branch(db, t.toBranchId), from: `${nameOf.location(db, t.fromLocationId)} / ${nameOf.user(db, t.fromCustodianId)}`, to: `${nameOf.location(db, t.toLocationId)} / ${nameOf.user(db, t.toCustodianId)}`, reason: t.reason ?? '' })),
      };
    },
  },
  {
    id: 'acq-date', code: 'RPT-26', group: 'Acquired (Date / Vendor / PO), Costing, Custody', title: 'Acquired by date', usesDates: true, description: 'Assets purchased in the period.',
    build: (db, c) => ({
      columns: [{ key: 'date', header: 'Purchase date' }, { key: 'code', header: 'Asset ID' }, { key: 'name', header: 'Asset' }, { key: 'vendor', header: 'Vendor' }, { key: 'invoice', header: 'Invoice' }, { key: 'cost', header: 'Cost', money: true }],
      rows: c.assets.filter((a) => (a.purchaseDate ?? '') >= c.from && (a.purchaseDate ?? '') <= c.to).sort((x, y) => (x.purchaseDate ?? '').localeCompare(y.purchaseDate ?? '')).map((a) => ({ date: a.purchaseDate ?? '', code: a.code, name: a.name, vendor: nameOf.vendor(db, a.vendorId), invoice: a.invoiceNo ?? '', cost: a.purchaseCost })),
      totals: ['cost'],
    }),
  },
  {
    id: 'acq-vendor', code: 'RPT-27', group: 'Acquired (Date / Vendor / PO), Costing, Custody', title: 'Acquired by vendor', usesDates: true, description: 'Purchases in the period, totalled per vendor.',
    build: (db, c) => ({
      columns: [{ key: 'vendor', header: 'Vendor' }, { key: 'count', header: 'Assets', num: true }, { key: 'cost', header: 'Total cost', money: true }],
      rows: Object.entries(groupBy(c.assets.filter((a) => (a.purchaseDate ?? '') >= c.from && (a.purchaseDate ?? '') <= c.to), (a) => a.vendorId ?? '')).map(([v, xs]) => ({ vendor: nameOf.vendor(db, v), count: xs.length, cost: sum(xs, (a) => a.purchaseCost) })).sort((a, b) => Number(b.cost) - Number(a.cost)),
      totals: ['count', 'cost'],
    }),
  },
  {
    id: 'acq-po', code: 'RPT-28', group: 'Acquired (Date / Vendor / PO), Costing, Custody', title: 'Acquired by PO', description: 'Assets grouped by purchase order.',
    build: (db, c) => ({
      columns: [{ key: 'po', header: 'PO number' }, { key: 'vendor', header: 'Vendor' }, { key: 'assets', header: 'Assets' }, { key: 'cost', header: 'Total', money: true }],
      rows: Object.entries(groupBy(c.assets.filter((a) => a.poNo), (a) => a.poNo!)).map(([po, xs]) => ({ po, vendor: nameOf.vendor(db, xs[0].vendorId), assets: xs.map((a) => a.code).join(', '), cost: sum(xs, (a) => a.purchaseCost) })),
      totals: ['cost'],
    }),
  },
  {
    id: 'costing', code: 'RPT-29', group: 'Acquired (Date / Vendor / PO), Costing, Custody', title: 'Costing report', description: 'Cost breakup per asset — base, freight, installation, taxes — plus capital additions.',
    build: (db, c) => ({
      columns: [{ key: 'code', header: 'Asset ID' }, { key: 'name', header: 'Asset' }, { key: 'base', header: 'Base', money: true }, { key: 'freight', header: 'Freight', money: true }, { key: 'install', header: 'Installation', money: true }, { key: 'other', header: 'Other', money: true }, { key: 'additions', header: 'Additions', money: true }, { key: 'total', header: 'Capitalised', money: true }],
      rows: c.assets.map((a) => {
        const br = a.costBreakup ?? [{ component: 'base' as const, amount: a.purchaseCost }];
        const g = (k: string) => sum(br.filter((x) => x.component === k), (x) => x.amount);
        const add = sum(db.additions.filter((x) => x.assetId === a.id && x.status === 'capitalised'), (x) => x.amount);
        return { code: a.code, name: a.name, base: g('base'), freight: g('freight'), install: g('installation'), other: a.purchaseCost - g('base') - g('freight') - g('installation'), additions: add, total: a.purchaseCost + add };
      }),
      totals: ['base', 'freight', 'install', 'other', 'additions', 'total'],
    }),
  },
  {
    id: 'custody', code: 'RPT-30', group: 'Acquired (Date / Vendor / PO), Costing, Custody', title: 'Custody report', description: 'Who holds which asset, with acknowledgement status.',
    build: (db, c) => ({
      columns: [{ key: 'custodian', header: 'Custodian' }, { key: 'code', header: 'Asset ID' }, { key: 'name', header: 'Asset' }, { key: 'branch', header: 'Branch' }, { key: 'ack', header: 'Acknowledgement' }, { key: 'cost', header: 'Cost', money: true }],
      // A person, or the department holding it (hospitals allocate equipment to wards / ICUs).
      rows: c.assets.filter((a) => !isDisposed(db, a) && !['In store', '—', 'Not assigned'].includes(custodyLabel(db, a))).sort((x, y) => custodyLabel(db, x).localeCompare(custodyLabel(db, y))).map((a) => ({ custodian: custodyLabel(db, a), code: a.code, name: a.name, branch: nameOf.branch(db, a.branchId), ack: a.custodianId ? db.acks.filter((k) => k.assetId === a.id && k.userId === a.custodianId).sort((x, y) => y.createdAt.localeCompare(x.createdAt))[0]?.status ?? 'not requested' : 'Department-held', cost: a.purchaseCost })),
      totals: ['cost'],
    }),
  },
  {
    id: 'it-class', code: 'RPT-31', group: 'Income-Tax Classification, Depreciation as per Books', title: 'Income-Tax classification', description: 'WDV by Income-Tax block for the current financial year, with the 180-day half-rate flag.',
    build: (db, c) => ({
      columns: [{ key: 'block', header: 'IT block' }, { key: 'code', header: 'Asset ID' }, { key: 'name', header: 'Asset' }, { key: 'opening', header: 'Opening WDV', money: true }, { key: 'additions', header: 'Additions', money: true }, { key: 'rate', header: 'Rate %', num: true }, { key: 'half', header: '½ rate' }, { key: 'dep', header: 'Depreciation', money: true }, { key: 'closing', header: 'Closing WDV', money: true }],
      rows: c.assets.filter((a) => !isDisposed(db, a)).map((a) => {
        const r = itSchedule(db, a, c.to).at(-1);
        const s = db.subcategories.find((x) => x.id === a.subcategoryId);
        return { block: db.itBlocks.find((b) => b.id === s?.itBlockId)?.code ?? '', code: a.code, name: a.name, opening: r?.opening ?? 0, additions: r?.additions ?? 0, rate: r?.rate ?? 0, half: r?.halfRate ? 'Yes' : '', dep: r?.depreciation ?? 0, closing: r?.closing ?? 0 };
      }).sort((x, y) => x.block.localeCompare(y.block)),
      totals: ['opening', 'additions', 'dep', 'closing'],
    }),
  },
  {
    id: 'books-dep', code: 'RPT-32', group: 'Income-Tax Classification, Depreciation as per Books', title: 'Depreciation as per Books', description: 'Current financial year opening, additions, charge to date and closing net block per asset.',
    build: (db, c) => ({
      columns: [{ key: 'code', header: 'Asset ID' }, { key: 'name', header: 'Asset' }, { key: 'method', header: 'Method' }, { key: 'opening', header: 'Opening NBV', money: true }, { key: 'additions', header: 'Additions', money: true }, { key: 'dep', header: 'Depreciation', money: true }, { key: 'closing', header: 'Closing NBV', money: true }],
      rows: c.assets.filter((a) => !isDisposed(db, a)).map((a) => {
        const r = booksSchedule(db, a, c.to).find((x) => x.fy === fyOf(c.to));
        const s = db.subcategories.find((x) => x.id === a.subcategoryId);
        return { code: a.code, name: a.name, method: s?.booksMethod === 'slm' ? `SLM ${s.usefulLifeYears}y` : `WDV ${s?.booksRate}%`, opening: r?.opening ?? 0, additions: r?.additions ?? 0, dep: r?.depreciation ?? 0, closing: r?.closing ?? booksNbv(db, a, c.to) };
      }),
      totals: ['opening', 'additions', 'dep', 'closing'],
    }),
  },

  {
    id: 'inter-unit', code: 'RPT-34', group: 'Physical Verification, Shifted Within Unit', title: 'Inter-unit transfers', usesDates: true, description: 'Assets moved between branches / hospitals in the period, with status and reason.',
    build: (db, c) => {
      const ids = new Set(c.assets.map((a) => a.id));
      return {
        columns: [{ key: 'no', header: 'Transfer no.' }, { key: 'date', header: 'Date' }, { key: 'code', header: 'Asset ID' }, { key: 'name', header: 'Asset' }, { key: 'from', header: 'From' }, { key: 'to', header: 'To' }, { key: 'status', header: 'Status' }, { key: 'reason', header: 'Reason' }, { key: 'cost', header: 'Cost', money: true }],
        rows: db.transfers.filter((t) => ids.has(t.assetId) && t.scope === 'inter_unit' && t.date >= c.from && t.date <= c.to).sort((x, y) => x.date.localeCompare(y.date)).map((t) => {
          const a = db.assets.find((x) => x.id === t.assetId);
          return { no: t.no, date: t.date, code: a?.code ?? '', name: a?.name ?? '', from: nameOf.branch(db, t.fromBranchId), to: nameOf.branch(db, t.toBranchId), status: label(t.status), reason: t.reason ?? '', cost: a?.purchaseCost ?? 0 };
        }),
        totals: ['cost'],
      };
    },
  },
  {
    id: 'calibration-due', code: 'RPT-35', group: 'Coverage, Maintenance, Insurance, Warranty', title: 'Calibration due / overdue', description: 'Every asset that needs calibration, with its last certificate, next due date and status as at the end date.',
    build: (db, c) => ({
      columns: [{ key: 'state', header: 'Status' }, { key: 'due', header: 'Next due' }, { key: 'code', header: 'Asset ID' }, { key: 'name', header: 'Asset' }, { key: 'dept', header: 'Department' }, { key: 'last', header: 'Last calibrated' }, { key: 'cert', header: 'Certificate' }, { key: 'agency', header: 'Agency' }],
      rows: c.assets.filter((a) => !isDisposed(db, a) && db.subcategories.find((x) => x.id === a.subcategoryId)?.requiresCalibration).map((a) => {
        const cb = latestCalibration(db, a.id);
        const days = cb ? Math.round((new Date(cb.nextDue).getTime() - new Date(c.to).getTime()) / 86_400_000) : -1;
        const state = !cb ? 'Never calibrated' : days < 0 ? 'Overdue' : days <= 30 ? 'Due in 30 days' : 'OK';
        return { state, due: cb?.nextDue ?? '', code: a.code, name: a.name, dept: nameOf.department(db, a.departmentId), last: cb?.calibratedOn ?? '', cert: cb?.certificateNo ?? '', agency: cb ? (cb.performedBy === 'internal' ? 'In-house (BME)' : nameOf.vendor(db, cb.agencyId)) : '' };
      }).sort((x, y) => ['Overdue', 'Never calibrated', 'Due in 30 days', 'OK'].indexOf(x.state) - ['Overdue', 'Never calibrated', 'Due in 30 days', 'OK'].indexOf(y.state) || x.due.localeCompare(y.due)),
    }),
  },
  {
    id: 'scrap', code: 'RPT-36', group: 'Physical Verification, Shifted Within Unit', title: 'Scrap / condemnation register', description: 'Assets disposed, scrapped or condemned, with the reason, date and book value written off.',
    build: (db, c) => ({
      columns: [{ key: 'code', header: 'Asset ID' }, { key: 'name', header: 'Asset' }, { key: 'category', header: 'Category' }, { key: 'branch', header: 'Branch' }, { key: 'status', header: 'Status' }, { key: 'date', header: 'Date' }, { key: 'reason', header: 'Reason' }, { key: 'gross', header: 'Gross block', money: true }, { key: 'nbv', header: 'Book value written off', money: true }],
      rows: c.assets.filter((a) => isDisposed(db, a)).map((a) => {
        const ev = db.events.filter((e) => e.assetId === a.id && e.type === 'status').sort((x, y) => y.at.localeCompare(x.at))[0];
        const date = ev?.at.slice(0, 10) ?? a.updatedAt?.slice(0, 10) ?? '';
        return { code: a.code, name: a.name, category: nameOf.category(db, a.categoryId), branch: nameOf.branch(db, a.branchId), status: nameOf.status(db, a.statusId), date, reason: ev?.reason ?? '', gross: grossCost(db, a, date || c.to), nbv: booksNbv(db, a, date || c.to) };
      }),
      totals: ['gross', 'nbv'],
    }),
  },
  {
    id: 'critical', code: 'RPT-37', group: 'Fixed Assets Register', title: 'Life-support & critical equipment', description: 'Life-support and critical devices with location, calibration and service-contract status — for clinical safety reviews.',
    build: (db, c) => ({
      columns: [{ key: 'code', header: 'Asset ID' }, { key: 'name', header: 'Asset' }, { key: 'cls', header: 'Class' }, { key: 'crit', header: 'Criticality' }, { key: 'dept', header: 'Department' }, { key: 'status', header: 'Status' }, { key: 'cal', header: 'Calibration' }, { key: 'contract', header: 'AMC / CMC' }],
      rows: c.assets.filter((a) => !isDisposed(db, a) && (a.assetClass === 'life_support' || (a.criticality && a.criticality !== 'non_critical'))).map((a) => {
        const cb = latestCalibration(db, a.id);
        const sc = currentCoverages(db, a.id).find((x) => isServiceContract(x.type));
        return { code: a.code, name: a.name, cls: a.assetClass ? ASSET_CLASS_LABEL[a.assetClass] : '', crit: a.criticality ? CRITICALITY_LABEL[a.criticality] : '', dept: nameOf.department(db, a.departmentId), status: nameOf.status(db, a.statusId), cal: cb ? `${cb.nextDue < c.to ? 'Overdue' : 'Due'} ${cb.nextDue}` : 'No record', contract: sc ? `${COVERAGE_LABEL[sc.type]} till ${sc.endDate}` : 'None' };
      }),
    }),
  },
];

export const defaultRange = () => ({ from: fyStart(today()), to: today() });

import type {
  Acknowledgement, Asset, AssetContact, AssetEvent, AuditSession, Branch, CalibrationRecord, ComplianceItem, Contact, CostCentre, Coverage, Db, Department, DepRun,
  Doc, Expense, ItemMaster, LedgerEntry, Location, MaintenanceSchedule, Notification, Obligation, Request, Scan, ServiceLog, Task, Transfer, User, Vendor, Workflow,
} from '../lib/types';
import { INDUSTRY_TEMPLATES } from './masters';
import { HEALTHCARE_CATEGORIES, HEALTHCARE_SUBCATEGORIES } from './healthcare';
import { MYS_LOCATIONS, MYS_ROWS } from './hospitalAssets';
import { DB_VERSION, T, baseSettings, common, d, periodsFor, ts, u } from './seed';
import { addDays, addMonths, fyOf, fyStart, isoDate, lowerLabel } from '../lib/utils';
import { booksChargeBetween } from '../lib/depreciation';

/**
 * Sample tenant: Secure Hospital Asset Management (SeCURE Hospitals network).
 * Mysuru (MYS) assets are a cleaned set from the client's own sheet MYS_ALL_DATA.xlsx — IDs, names, make/model,
 * serials, departments, floors, class, criticality, doctor custody and movements are theirs. Purchase cost and dates
 * are estimates because the sheet has none. Shivamogga and Hassan carry a few clearly-tagged sample assets.
 */
export const HOSPITAL_DEFAULT_USER = 'u_h_ceo';

export function createHospitalDb(): Db {
  const MAIL = 'securehospital.example';
  const users: User[] = [
    u('u_h_ceo', 'Dr. Ramesh Gowda', `ramesh.gowda@${MAIL}`, '9845001122', 'Group CEO', 'SH001', 'owner', 'all', undefined, 'b_hq', 'dp_hq_admin'),
    u('u_h_admin', 'Kavitha Shenoy', `kavitha.shenoy@${MAIL}`, '9845002233', 'Head — Biomedical & Assets', 'SH004', 'admin', 'all', undefined, 'b_hq', 'dp_hq_admin'),
    u('u_h_fin', 'Prakash Hegde', `prakash.hegde@${MAIL}`, '9845003344', 'Finance Controller', 'SH007', 'finance', 'all', undefined, 'b_hq', 'dp_hq_fin'),
    u('u_h_mys', 'Suma Nagaraj', `suma.nagaraj@${MAIL}`, '9845004455', 'Hospital Administrator, Mysuru', 'SH021', 'editor', 'branch', 'b_mys', 'b_mys', 'dp_admin'),
    u('u_h_bme', 'Harish Kumar', `harish.kumar@${MAIL}`, '9845005566', 'Biomedical Engineer', 'SH034', 'editor', 'branch', 'b_mys', 'b_mys', 'dp_bme'),
    u('u_h_tech', 'Manjunath B', `manjunath.b@${MAIL}`, '9845006677', 'BME Technician', 'SH041', 'employee', 'all', undefined, 'b_mys', 'dp_bme'),
    u('u_h_nurse', 'Sr. Mary Joseph', `mary.joseph@${MAIL}`, '9845007788', 'Nursing Superintendent', 'SH052', 'viewer', 'branch', 'b_mys', 'b_mys', 'dp_ward'),
    u('u_h_audit', 'Raghavendra Rao', `raghavendra.rao@${MAIL}`, '9845008899', 'Internal Auditor', 'SH060', 'auditor', 'all', undefined, 'b_hq', 'dp_hq_fin'),
    u('u_h_shi', 'Deepak Shetty', `deepak.shetty@${MAIL}`, '9845009900', 'Unit Head, Shivamogga', 'SH071', 'editor', 'branch', 'b_shi', 'b_shi', 'dp_shi_admin'),
    u('u_h_has', 'Lakshmi Prasad', `lakshmi.prasad@${MAIL}`, '9845010011', 'Unit Head, Hassan', 'SH081', 'editor', 'branch', 'b_has', 'b_has', 'dp_has_admin'),
    // doctors who hold equipment in the client sheet ("Asset Owned By") — custodians, no admin rights
    u('u_dr_sridhar', 'Dr. Sridhar', `dr.sridhar@${MAIL}`, '9845020011', 'Consultant', 'DR101', 'employee', 'all', undefined, 'b_mys', 'dp_ot'),
    u('u_dr_vidya', 'Dr. Vidya Ranga', `dr.vidya@${MAIL}`, '9845020022', 'Consultant', 'DR102', 'employee', 'all', undefined, 'b_mys', 'dp_labour'),
    u('u_dr_siddarth', 'Dr. Siddarth', `dr.siddarth@${MAIL}`, '9845020033', 'Consultant', 'DR103', 'employee', 'all', undefined, 'b_mys', 'dp_opd'),
    u('u_dr_vishwas', 'Dr. Vishwas', `dr.vishwas@${MAIL}`, '9845020044', 'Consultant', 'DR104', 'employee', 'all', undefined, 'b_mys', 'dp_micu'),
    u('u_dr_devika', 'Dr. Devika', `dr.devika@${MAIL}`, '9845020055', 'Consultant', 'DR105', 'employee', 'all', undefined, 'b_mys', 'dp_nicu'),
  ];

  const branches: Branch[] = [
    { id: 'b_hq', code: 'HQ', name: 'Corporate office', type: 'head_office', address: 'Corporate office', city: 'Mysuru', state: 'Karnataka', pin: '570001', managerId: 'u_h_admin', isActive: true },
    { id: 'b_mys', code: 'MYS', name: 'SeCURE Hospital, Mysuru', type: 'hospital', address: 'Hospital campus', city: 'Mysuru', state: 'Karnataka', pin: '570001', managerId: 'u_h_mys', isActive: true },
    { id: 'b_shi', code: 'SHI', name: 'SeCURE Hospital, Shivamogga', type: 'hospital', address: 'Hospital campus', city: 'Shivamogga', state: 'Karnataka', pin: '577201', managerId: 'u_h_shi', isActive: true },
    { id: 'b_has', code: 'HAS', name: 'SeCURE Hospital, Hassan', type: 'hospital', address: 'Hospital campus', city: 'Hassan', state: 'Karnataka', pin: '573201', managerId: 'u_h_has', isActive: true },
  ];

  const costCentres: CostCentre[] = [
    { id: 'cc_crit', code: 'CC-100', name: 'Critical care (ER, ICU, NICU)', isActive: true }, { id: 'cc_surg', code: 'CC-200', name: 'Surgical services (OT, labour)', isActive: true },
    { id: 'cc_ipd', code: 'CC-300', name: 'Inpatient wards', isActive: true }, { id: 'cc_opd', code: 'CC-400', name: 'Outpatient (OPD)', isActive: true },
    { id: 'cc_diag', code: 'CC-500', name: 'Diagnostics & imaging', isActive: true }, { id: 'cc_supp', code: 'CC-600', name: 'Support services (BME, stores, pharmacy, facilities)', isActive: true },
    { id: 'cc_admin', code: 'CC-700', name: 'Administration', isActive: true },
  ];

  const D = (id: string, branchId: string, code: string, name: string, cc: string, headId?: string): Department => ({ id, branchId, code, name, costCentreId: cc, headId, isActive: true });
  const departments: Department[] = [
    D('dp_hq_admin', 'b_hq', 'ADM', 'Corporate administration', 'cc_admin', 'u_h_admin'), D('dp_hq_fin', 'b_hq', 'FIN', 'Finance & accounts', 'cc_admin', 'u_h_fin'),
    D('dp_er', 'b_mys', 'ER', 'Emergency (ER / casualty)', 'cc_crit'), D('dp_micu', 'b_mys', 'MICU', 'MICU', 'cc_crit', 'u_dr_vishwas'), D('dp_nicu', 'b_mys', 'NICU', 'NICU', 'cc_crit', 'u_dr_devika'),
    D('dp_ot', 'b_mys', 'OT', 'Operation theatre', 'cc_surg', 'u_dr_sridhar'), D('dp_labour', 'b_mys', 'LBR', 'Labour ward', 'cc_surg', 'u_dr_vidya'), D('dp_ward', 'b_mys', 'IPD', 'Wards (IPD)', 'cc_ipd', 'u_h_nurse'),
    D('dp_opd', 'b_mys', 'OPD', 'OPD', 'cc_opd'), D('dp_rad', 'b_mys', 'RAD', 'Radiology', 'cc_diag'), D('dp_bme', 'b_mys', 'BME', 'Biomedical engineering (BME)', 'cc_supp', 'u_h_bme'),
    D('dp_store', 'b_mys', 'STR', 'Stores', 'cc_supp'), D('dp_pharm', 'b_mys', 'PHA', 'Pharmacy', 'cc_supp'), D('dp_admin', 'b_mys', 'ADM', 'Administration & front office', 'cc_admin', 'u_h_mys'),
    D('dp_fac', 'b_mys', 'FAC', 'Facilities & housekeeping', 'cc_supp'),
    D('dp_shi_icu', 'b_shi', 'ICU', 'ICU', 'cc_crit'), D('dp_shi_ot', 'b_shi', 'OT', 'Operation theatre', 'cc_surg'), D('dp_shi_admin', 'b_shi', 'ADM', 'Administration', 'cc_admin', 'u_h_shi'),
    D('dp_has_icu', 'b_has', 'ICU', 'ICU', 'cc_crit'), D('dp_has_er', 'b_has', 'ER', 'Emergency', 'cc_crit'), D('dp_has_admin', 'b_has', 'ADM', 'Administration', 'cc_admin', 'u_h_has'),
  ];

  const locations: Location[] = [
    ...MYS_LOCATIONS.map(([name], i) => ({ id: `l_mys_${i + 1}`, branchId: 'b_mys', name, kind: 'room' as const, isActive: true })),
    { id: 'l_hq_1', branchId: 'b_hq', name: 'Ground floor · Corporate office', kind: 'room', isActive: true },
    { id: 'l_shi_icu', branchId: 'b_shi', name: 'First floor · ICU', kind: 'room', isActive: true }, { id: 'l_shi_ot', branchId: 'b_shi', name: 'Second floor · OT', kind: 'room', isActive: true },
    { id: 'l_shi_store', branchId: 'b_shi', name: 'Ground floor · Store', kind: 'store', isActive: true },
    { id: 'l_has_icu', branchId: 'b_has', name: 'First floor · ICU', kind: 'room', isActive: true }, { id: 'l_has_er', branchId: 'b_has', name: 'Ground floor · ER', kind: 'room', isActive: true },
  ];
  const locId = (name: string) => locations.find((l) => l.branchId === 'b_mys' && l.name === name)?.id;

  const V = (id: string, name: string, type: Vendor['type'], city: string, phone: string, email: string): Vendor => ({ id, name, type, city, phone, email, isActive: true, rating: 4 });
  const vendors: Vendor[] = [
    V('hv_bpl', 'BPL Medical Technologies', 'supplier', 'Bengaluru', '1800 425 2633', 'service@bplmedical.example'),
    V('hv_schiller', 'Schiller Healthcare India', 'supplier', 'Mumbai', '022 4000 1100', 'service@schiller.example'),
    V('hv_medion', 'Medion Healthcare', 'supplier', 'Hyderabad', '040 4000 2200', 'support@medion.example'),
    V('hv_ge', 'GE HealthCare (Wipro GE)', 'supplier', 'Bengaluru', '1800 102 0200', 'service.in@gehc.example'),
    V('hv_mindray', 'Mindray Medical India', 'supplier', 'Mumbai', '1800 266 4464', 'service@mindray.example'),
    V('hv_trivitron', 'Trivitron Healthcare', 'supplier', 'Chennai', '044 4000 3300', 'service@trivitron.example'),
    V('hv_surgicals', 'Sri Venkateshwara Surgicals, Mysuru', 'supplier', 'Mysuru', '0821 400 1122', 'orders@svsurgicals.example'),
    V('hv_janani', 'Janani Hospiline (hospital furniture)', 'supplier', 'Bengaluru', '080 4000 4400', 'sales@janani.example'),
    V('hv_cmc', 'MedServe Biomedical (CMC)', 'cmc_provider', 'Bengaluru', '080 4000 5500', 'cmc@medserve.example'),
    V('hv_amc', 'Karnataka Biomedical Services (AMC)', 'amc_provider', 'Mysuru', '0821 400 3344', 'amc@kbs.example'),
    V('hv_cal', 'BioCal Labs (NABL accredited)', 'calibration_agency', 'Bengaluru', '080 4000 6600', 'lab@biocal.example'),
    V('hv_gmv', 'Shivaraja Electricals & Maintenance', 'maintenance_vendor', 'Mysuru', '98441 58838', 'maintenance@shivaraja.example'),
    V('hv_cool', 'CoolAir HVAC Services', 'amc_provider', 'Mysuru', '0821 400 7788', 'service@coolair.example'),
    V('hv_ins', 'The New India Assurance Co Ltd', 'insurer', 'Mysuru', '1800 209 1415', 'mysuru.do@newindia.example'),
    V('hv_elec', 'Mysuru Electricals & Furniture', 'supplier', 'Mysuru', '0821 400 9900', 'sales@mysuruef.example'),
  ];
  const vendorFor = (make: string, sub: string) => {
    const m = make.toUpperCase();
    if (m.includes('BPL')) return 'hv_bpl';
    if (m.includes('SCHILLER')) return 'hv_schiller';
    if (m.includes('MEDION')) return 'hv_medion';
    if (m.includes('GE') || m.includes('WIPRO')) return 'hv_ge';
    if (m.includes('MINDRAY')) return 'hv_mindray';
    if (m.includes('TRIVITRON')) return 'hv_trivitron';
    if (sub.startsWith('hs_nm')) return 'hv_elec';
    if (['hs_bed', 'hs_trolley', 'hs_bedside'].includes(sub)) return 'hv_janani';
    return 'hv_surgicals';
  };

  const contacts: Contact[] = [
    { id: 'hc_naveen', name: 'Naveen Kumar', vendorId: 'hv_bpl', type: 'service_engineer', phone: '9845030011', email: 'naveen@bplmedical.example' },
    { id: 'hc_sanjay', name: 'Sanjay Rao', vendorId: 'hv_cmc', type: 'service_engineer', phone: '9845030022', notes: 'CMC engineer — 4-hour response for life-support devices' },
    { id: 'hc_rekha', name: 'Rekha Iyer', vendorId: 'hv_cal', type: 'service_engineer', phone: '9845030033' },
    { id: 'hc_shivaraja', name: 'Shivaraja', vendorId: 'hv_gmv', type: 'technician', phone: '9844158838', notes: 'General maintenance vendor in the client sheet' },
    { id: 'hc_anitha', name: 'Anitha M', vendorId: 'hv_ins', type: 'insurance_agent', phone: '9845030044' },
    { id: 'hc_kiran', name: 'Kiran Gowda', vendorId: 'hv_cool', type: 'technician', phone: '9845030055' },
  ];

  // ---------------- assets ----------------
  const cat = (sub: string) => HEALTHCARE_SUBCATEGORIES.find((s) => s.id === sub)!.categoryId;
  const ccOf = (dept: string) => departments.find((x) => x.id === dept)?.costCentreId;
  const colors = ['#0E7C86', '#3B6FB6', '#C98A1B', '#8E5BC7', '#C2557A', '#5E8C31'];
  const MYS_NOTE = 'From client sheet MYS_ALL_DATA.xlsx. Purchase cost and dates are demo estimates — the sheet has none.';
  const assets: Asset[] = MYS_ROWS.map((r, i) => {
    const pd = d(-r.ago);
    const big = r.cost >= 50_000;
    const n = String(1000 + i * 7);
    return {
      id: `ha_${r.code.toLowerCase()}`, code: r.code, name: r.name, categoryId: cat(r.sub), subcategoryId: r.sub, statusId: r.status, branchId: 'b_mys', locationId: locId(r.loc),
      departmentId: r.dept, costCentreId: ccOf(r.dept), custodianId: r.cust || undefined, serialNo: r.serial || undefined, purchaseDate: pd, putToUseDate: addDays(pd, big ? 10 : 2),
      purchaseCost: r.cost, vendorId: vendorFor(r.make, r.sub),
      // PO / invoice / GRN are blank for every row in the client sheet; filled only on high-value items so the PO-wise report can be shown
      invoiceNo: big ? `INV/${pd.slice(2, 4)}${pd.slice(5, 7)}/${n}` : undefined, poNo: big ? `SH/PO/${fyOf(pd)}/${n}` : undefined, grnNo: big ? `GRN/MYS/${pd.slice(2, 4)}/${n}` : undefined,
      assetClass: r.cls, criticality: r.crit, salvagePercent: 5,
      fields: Object.fromEntries([['make', r.make], ['model', r.model]].filter(([, x]) => x)) as Asset['fields'],
      tags: ['mys-sheet', 'cost-estimated', ...(r.cls === 'life_support' ? ['life-support'] : [])], notes: r.from === 'HUB' ? `${MYS_NOTE} Sheet says it moved from "HUB" — unit not identified, confirm with the client.` : MYS_NOTE,
      archived: false, photoColor: colors[i % colors.length], createdBy: 'u_h_admin', createdAt: `${pd}T12:00:00`,
    };
  });
  // a few sample assets so the other hospitals and the branch views are not empty
  const SAMPLE_NOTE = 'Sample record for the demo — not from the client sheet.';
  const sample: [string, string, string, string, string, string, number, number, Asset['assetClass'], Asset['criticality'], string?][] = [
    ['SHSHIME0001', 'Ventilator', 'hs_vent', 'b_shi', 'dp_shi_icu', 'l_shi_icu', 9_40_000, 640, 'life_support', 'critical', 'Mindray'],
    ['SHSHIME0002', 'Multipara monitor', 'hs_monitor', 'b_shi', 'dp_shi_icu', 'l_shi_icu', 1_78_000, 640, 'life_support', 'critical', 'Mindray'],
    ['SHSHIME0003', 'Multipara monitor', 'hs_monitor', 'b_shi', 'dp_shi_icu', 'l_shi_icu', 1_78_000, 640, 'life_support', 'critical', 'Mindray'],
    ['SHSHIME0004', 'Defibrillator', 'hs_defib', 'b_shi', 'dp_shi_icu', 'l_shi_icu', 3_10_000, 900, 'life_support', 'critical', 'BPL'],
    ['SHSHIME0005', 'Anaesthesia workstation', 'hs_anaes', 'b_shi', 'dp_shi_ot', 'l_shi_ot', 12_50_000, 1100, 'life_support', 'mission_critical', 'GE'],
    ['SHSHIME0006', 'ICU bed (motorised)', 'hs_bed', 'b_shi', 'dp_shi_icu', 'l_shi_icu', 1_35_000, 640, 'non_life_support', 'non_critical', 'Janani'],
    ['SHHASME0001', 'Ventilator', 'hs_vent', 'b_has', 'dp_has_icu', 'l_has_icu', 8_90_000, 420, 'life_support', 'critical', 'Medion'],
    ['SHHASME0002', 'Multipara monitor', 'hs_monitor', 'b_has', 'dp_has_icu', 'l_has_icu', 1_65_000, 420, 'life_support', 'critical', 'BPL'],
    ['SHHASME0003', 'Syringe pump', 'hs_pump', 'b_has', 'dp_has_icu', 'l_has_icu', 46_000, 420, 'life_support', 'non_critical', 'BPL'],
    ['SHHASME0004', 'ECG machine', 'hs_ecg', 'b_has', 'dp_has_er', 'l_has_er', 82_000, 760, 'non_life_support', 'non_critical', 'Schiller'],
    ['SHHASNM0001', 'Split AC 2 T', 'hs_nm_hvac', 'b_has', 'dp_has_er', 'l_has_er', 48_000, 760, 'non_life_support', 'non_critical'],
  ];
  sample.forEach(([code, name, sub, branch, dept, loc, cost, ago, cls, crit, make], i) => {
    const pd = d(-ago);
    assets.push({
      id: `ha_${code.toLowerCase()}`, code, name, categoryId: cat(sub), subcategoryId: sub, statusId: 'st_inuse', branchId: branch, locationId: loc, departmentId: dept, costCentreId: ccOf(dept),
      serialNo: `${code}-SN`, purchaseDate: pd, putToUseDate: addDays(pd, 7), purchaseCost: cost, vendorId: vendorFor(make ?? '', sub), invoiceNo: `INV/${pd.slice(2, 4)}/${2000 + i}`, poNo: `SH/PO/${fyOf(pd)}/${2000 + i}`, grnNo: `GRN/${branch.slice(2).toUpperCase()}/${2000 + i}`,
      assetClass: cls, criticality: crit, salvagePercent: 5, fields: make ? { make } : {}, tags: ['demo-sample'], notes: SAMPLE_NOTE, archived: false, photoColor: colors[i % colors.length],
      createdBy: 'u_h_admin', createdAt: `${pd}T12:00:00`,
    });
  });
  const A = (code: string) => assets.find((a) => a.code === code)!;
  const bySub = (sub: string) => assets.filter((a) => a.subcategoryId === sub && a.statusId === 'st_inuse');
  // live statuses for the demo
  const repairVent = bySub('hs_vent').find((a) => a.branchId === 'b_mys' && !a.custodianId)!;
  repairVent.statusId = 'st_repair';
  const calMon = bySub('hs_monitor').find((a) => a.branchId === 'b_mys')!;
  calMon.statusId = 'st_calib';

  // ---------------- coverage ----------------
  const cov: Coverage[] = [];
  let cn = 0;
  const C = (a: Asset, type: Coverage['type'], vendorId: string, start: number, end: number, cost?: number, extra: Partial<Coverage> = {}) =>
    cov.push({ id: `hcv${++cn}`, assetId: a.id, type, vendorId, number: `${type.toUpperCase()}/${a.code}/${new Date(d(start)).getFullYear()}`, startDate: d(start), endDate: d(end), cost, createdAt: ts(start), createdBy: 'u_h_admin', ...extra });
  const live = assets.filter((a) => a.statusId !== 'st_disposed');
  live.forEach((a, i) => {
    const age = Math.round((new Date(T()).getTime() - new Date(a.purchaseDate!).getTime()) / 86_400_000);
    if (age < 730 && a.categoryId === 'hc_me') C(a, 'warranty', a.vendorId!, -age, 730 - age);
    if (['hs_vent', 'hs_anaes', 'hs_imaging'].includes(a.subcategoryId) && a.purchaseCost >= 3_00_000) {
      const end = [12, 45, 120, 210, 300, -6][i % 6];
      C(a, 'cmc', 'hv_cmc', end - 365, end, Math.round(a.purchaseCost * 0.08), { visitsPerYear: 4, notes: 'Comprehensive — parts, labour and 4 PM visits' });
      C(a, 'insurance', 'hv_ins', end - 340, end + 25, Math.round(a.purchaseCost * 0.006), { policyType: 'Electronic equipment', sumInsured: a.purchaseCost });
    } else if (['hs_monitor', 'hs_defib', 'hs_pump'].includes(a.subcategoryId) && age >= 730) {
      const end = [20, 90, 160, 250][i % 4];
      C(a, 'amc', 'hv_amc', end - 365, end, Math.round(a.purchaseCost * 0.06), { visitsPerYear: 2 });
    } else if (a.subcategoryId === 'hs_nm_hvac') C(a, 'amc', 'hv_cool', -300, 65, 6_500, { visitsPerYear: 4 });
  });

  // ---------------- obligations ----------------
  const obl: Obligation[] = [];
  const O = (id: string, title: string, type: Obligation['type'], due: number, p: Partial<Obligation> = {}) =>
    obl.push({ id, title, type, dueDate: d(due), recurrence: 'none', autoRenew: false, reminders: ['rp_30d', 'rp_7d'], notifyIds: ['u_h_admin'], status: 'open', createdAt: ts(-60), createdBy: 'u_h_admin', ...p });
  for (const c of cov) {
    if (c.type === 'warranty' && c.endDate < d(0)) continue;
    const a = assets.find((x) => x.id === c.assetId)!;
    const label = c.type === 'insurance' ? `${c.policyType} policy` : c.type.toUpperCase();
    O(`ob_${c.id}`, c.type === 'warranty' ? `Warranty expiry — ${a.name} (${a.code})` : `Renew ${lowerLabel(label)} — ${a.name} (${a.code})`, c.type === 'insurance' ? 'insurance_premium' : c.type === 'warranty' ? 'warranty_expiry' : 'amc_renewal',
      Math.round((new Date(c.endDate).getTime() - new Date(d(0)).getTime()) / 86_400_000),
      { assetId: a.id, branchId: a.branchId, amount: c.type === 'warranty' ? undefined : c.cost, coverageId: c.id, notifyIds: a.branchId === 'b_mys' ? ['u_h_bme', 'u_h_admin'] : [a.branchId === 'b_shi' ? 'u_h_shi' : 'u_h_has'], contactId: c.vendorId === 'hv_cmc' ? 'hc_sanjay' : c.vendorId === 'hv_ins' ? 'hc_anitha' : undefined });
  }

  // ---------------- calibration (medical equipment, NABL agency or in-house BME) ----------------
  const calibrations: CalibrationRecord[] = [];
  const calAssets = live.filter((a) => HEALTHCARE_SUBCATEGORIES.find((s) => s.id === a.subcategoryId)?.requiresCalibration);
  calAssets.forEach((a, i) => {
    if (i % 17 === 5) return; // a few never calibrated — shows in the Calibration due report
    const months = HEALTHCARE_SUBCATEGORIES.find((s) => s.id === a.subcategoryId)!.calibrationMonths ?? 12;
    const ago = i % 11 === 0 ? months * 30 + 25 : i % 7 === 0 ? months * 30 - 12 : 40 + ((i * 37) % (months * 30 - 60));
    const on = d(-ago);
    const internal = a.subcategoryId === 'hs_diag';
    calibrations.push({
      id: `hcb${i}`, assetId: a.id, calibratedOn: on, nextDue: addMonths(on, months), agencyId: internal ? undefined : 'hv_cal', performedBy: internal ? 'internal' : 'external',
      certificateNo: internal ? `SH/BME/CAL/${on.slice(2, 4)}/${String(i + 1).padStart(4, '0')}` : `BCL/${on.slice(2, 4)}/MED/${String(4000 + i)}`,
      standardRef: internal ? 'Reference thermometer / BP simulator (BME)' : 'NABL CC-3311 · Fluke ProSim 8 / Impulse 7000', result: i % 23 === 3 ? 'adjusted' : 'pass', createdBy: 'u_h_bme',
    });
  });

  // ---------------- maintenance ----------------
  const schedules: MaintenanceSchedule[] = [];
  let sn = 0;
  const SC = (a: Asset, title: string, kind: MaintenanceSchedule['kind'], days: number, next: number, vendorId?: string) =>
    schedules.push({ id: `hms${++sn}`, assetId: a.id, title, kind, basis: 'date', intervalDays: days, nextDue: d(next), vendorId, assigneeId: a.branchId === 'b_mys' ? 'u_h_bme' : undefined, isActive: true });
  bySub('hs_vent').slice(0, 5).forEach((a, i) => SC(a, 'Quarterly PM — flow sensor, O₂ cell, alarm test', 'preventive', 90, [-4, 6, 18, 33, 61][i], 'hv_cmc'));
  bySub('hs_anaes').forEach((a, i) => SC(a, 'Quarterly PM — leak test, vaporiser check', 'preventive', 90, [9, 40, 72][i % 3], 'hv_cmc'));
  bySub('hs_defib').slice(0, 4).forEach((a, i) => SC(a, 'Monthly defibrillator energy & battery check', 'inspection', 30, [-2, 3, 11, 25][i]));
  bySub('hs_monitor').slice(0, 4).forEach((a, i) => SC(a, 'Half-yearly PM — NIBP calibration check, cables', 'preventive', 182, [14, 49, 88, 140][i], 'hv_amc'));
  bySub('hs_suction').slice(0, 3).forEach((a, i) => SC(a, 'Monthly suction vacuum test', 'inspection', 30, [1, 8, 15][i]));
  bySub('hs_nm_hvac').forEach((a, i) => SC(a, 'Quarterly AC service (AMC)', 'cleaning', 90, [21, 44][i % 2], 'hv_cool'));
  const services: ServiceLog[] = [];
  const S = (a: Asset, ago: number, type: ServiceLog['type'], vendorId: string | undefined, work: string, cost: number, extra: Partial<ServiceLog> = {}) =>
    services.push({ id: `hsv${services.length + 1}`, assetId: a.id, date: d(-ago), type, vendorId, workDone: work, cost, createdBy: 'u_h_bme', ...extra });
  S(repairVent, 3, 'breakdown', 'hv_cmc', 'Exhalation valve leak; high-pressure alarm. Part ordered under CMC.', 0, { downtimeHours: 72 });
  bySub('hs_vent').slice(0, 3).forEach((a, i) => S(a, 70 + i * 9, 'preventive', 'hv_cmc', 'Quarterly PM — flow sensor calibrated, O₂ cell replaced, alarms tested', 0, { scheduleId: schedules.find((s) => s.assetId === a.id)?.id }));
  bySub('hs_defib').slice(0, 2).forEach((a, i) => S(a, 28 + i * 3, 'inspection', undefined, 'Energy delivery test 200 J — within ±15%; battery OK', 0, { performedBy: 'Harish Kumar (BME)' }));
  bySub('hs_suction').slice(0, 2).forEach((a, i) => S(a, 45 + i * 20, 'breakdown', 'hv_surgicals', 'Vacuum gauge and regulator replaced', 3_800 + i * 600, { downtimeHours: 6 }));
  bySub('hs_monitor').slice(1, 3).forEach((a, i) => S(a, 120 + i * 15, 'preventive', 'hv_amc', 'Half-yearly PM — NIBP leak test, SpO2 probe replaced', i ? 2_400 : 0));
  bySub('hs_nm_hvac').forEach((a) => S(a, 69, 'preventive', 'hv_cool', 'Filter cleaning, gas pressure check', 0));
  const expenses: Expense[] = services.filter((s) => s.cost > 0).map((s) => ({ id: `hex_${s.id}`, assetId: s.assetId, date: s.date, type: s.type === 'breakdown' ? 'repair' : 'service', amount: s.cost, vendorId: s.vendorId, reference: `SRV:${s.id}`, createdBy: 'u_h_bme' }));
  for (const c of cov.filter((x) => x.cost && x.type !== 'warranty')) expenses.push({ id: `hex_${c.id}`, assetId: c.assetId, date: c.startDate, type: c.type === 'insurance' ? 'insurance' : 'amc', amount: c.cost!, vendorId: c.vendorId, notes: `${c.type.toUpperCase()} ${c.number}`, createdBy: 'u_h_fin' });

  // ---------------- custody, transfers (from the sheet's "Asset Movement-From") ----------------
  const transfers: Transfer[] = [];
  let tn = 0;
  for (const r of MYS_ROWS.filter((x) => x.from === 'HASSAN' || x.from === 'SHIMOGA')) {
    const a = A(r.code);
    const date = addDays(a.putToUseDate!, 120 + tn * 9) < T() ? addDays(a.putToUseDate!, 120 + tn * 9) : d(-5);
    transfers.push({ id: `htr${++tn}`, no: `TRF-${String(tn).padStart(4, '0')}`, assetId: a.id, fromBranchId: r.from === 'HASSAN' ? 'b_has' : 'b_shi', toBranchId: 'b_mys', toLocationId: a.locationId, toDepartmentId: a.departmentId,
      scope: 'inter_unit', source: 'manual', date, reason: `Moved to Mysuru (client sheet: from ${r.from === 'HASSAN' ? 'Hassan' : 'Shivamogga'})`, status: 'completed', createdAt: `${date}T11:00:00`, createdBy: 'u_h_admin' });
  }
  const pendingVent = bySub('hs_vent').find((a) => a.branchId === 'b_mys' && a.id !== repairVent.id && !a.custodianId && !transfers.some((t) => t.assetId === a.id))!;
  transfers.push({ id: `htr${++tn}`, no: `TRF-${String(tn).padStart(4, '0')}`, assetId: pendingVent.id, fromBranchId: 'b_mys', toBranchId: 'b_shi', toLocationId: 'l_shi_icu', toDepartmentId: 'dp_shi_icu', scope: 'inter_unit', source: 'manual', date: d(4), reason: 'ICU expansion at Shivamogga — 2 beds added', requestId: 'hreq2', status: 'pending', createdAt: ts(-1), createdBy: 'u_h_shi' });
  const acks: Acknowledgement[] = assets.filter((a) => a.custodianId).map((a, i) => ({ id: `hk${i}`, assetId: a.id, userId: a.custodianId!, status: i % 5 === 0 ? 'pending' : 'accepted', respondedAt: i % 5 === 0 ? undefined : ts(-200 + i), createdAt: ts(-210 + i) }));

  // ---------------- approvals ----------------
  const workflows: Workflow[] = [
    { id: 'hwf_tr', name: 'Inter-hospital transfer', requestType: 'transfer', levels: [{ level: 1, approverType: 'branch_manager' }, { level: 2, approverType: 'role', approverId: 'admin' }], priority: 1, isActive: true },
    { id: 'hwf_disp', name: 'Condemnation / disposal', requestType: 'disposal', levels: [{ level: 1, approverType: 'role', approverId: 'admin' }, { level: 2, approverType: 'role', approverId: 'finance' }], priority: 1, isActive: true },
    { id: 'hwf_req', name: 'New equipment request', requestType: 'asset_request', levels: [{ level: 1, approverType: 'department_head' }, { level: 2, approverType: 'role', approverId: 'admin' }, { level: 3, approverType: 'role', approverId: 'owner' }], priority: 1, isActive: true },
    { id: 'hwf_repair', name: 'Repair outside CMC / warranty', requestType: 'repair', levels: [{ level: 1, approverType: 'role', approverId: 'admin' }], priority: 1, isActive: true },
    { id: 'hwf_status', name: 'Status change (lost / scrap)', requestType: 'status_change', levels: [{ level: 1, approverType: 'role', approverId: 'admin' }], priority: 1, isActive: true },
  ];
  const scrapped = assets.find((a) => a.statusId === 'st_disposed')!;
  const requests: Request[] = [
    { id: 'hreq1', no: 'REQ-0001', type: 'asset_request', title: '2 multipara monitors for NICU', requestedBy: 'u_dr_devika', categoryId: 'hc_me', quantity: 2, estimatedValue: 3_60_000, justification: 'NICU census up 30%; two warmers have no dedicated monitor.', neededBy: d(30), workflowId: 'hwf_req', currentLevel: 2, status: 'pending', createdAt: ts(-6),
      actions: [{ level: 0, approverId: 'u_dr_devika', action: 'submitted', at: ts(-6) }, { level: 1, approverId: 'u_dr_devika', action: 'approved', comments: 'Department head', at: ts(-5) }] },
    { id: 'hreq2', no: 'REQ-0002', type: 'transfer', title: `Transfer ${pendingVent.name} (${pendingVent.code}) to Shivamogga`, requestedBy: 'u_h_shi', assetId: pendingVent.id, estimatedValue: pendingVent.purchaseCost, justification: 'ICU expansion at Shivamogga — 2 beds added', workflowId: 'hwf_tr', currentLevel: 1, status: 'pending', payload: { transferIds: `htr${tn}` }, createdAt: ts(-1),
      actions: [{ level: 0, approverId: 'u_h_shi', action: 'submitted', at: ts(-1) }] },
    { id: 'hreq3', no: 'REQ-0003', type: 'disposal', title: `Condemn ${scrapped.name} (${scrapped.code})`, requestedBy: 'u_h_mys', assetId: scrapped.id, estimatedValue: scrapped.purchaseCost, justification: 'Marked Scrap in the client sheet; beyond economical repair.', workflowId: 'hwf_disp', currentLevel: 2, status: 'approved', payload: { statusId: 'st_disposed', reason: 'Damaged beyond repair' }, createdAt: ts(-40),
      actions: [{ level: 0, approverId: 'u_h_mys', action: 'submitted', at: ts(-40) }, { level: 1, approverId: 'u_h_admin', action: 'approved', at: ts(-39) }, { level: 2, approverId: 'u_h_fin', action: 'approved', comments: 'Write off NBV; e-waste vendor to collect.', at: ts(-38) }] },
    { id: 'hreq4', no: 'REQ-0004', type: 'repair', title: `Repair ${repairVent.name} (${repairVent.code})`, requestedBy: 'u_h_bme', assetId: repairVent.id, estimatedValue: 0, justification: 'Exhalation valve leak — covered under CMC; logging for tracking.', workflowId: 'hwf_repair', currentLevel: 1, status: 'pending', createdAt: ts(-3),
      actions: [{ level: 0, approverId: 'u_h_bme', action: 'submitted', at: ts(-3) }] },
  ];

  // ---------------- tasks ----------------
  const tasks: Task[] = [];
  const TK = (id: string, title: string, due: number, p: Partial<Task> = {}) => tasks.push({ id, title, dueDate: d(due), priority: 'medium', status: 'pending', recurrence: 'none', reminders: ['rp_1d'], createdAt: ts(-8), createdBy: 'u_h_admin', ...p });
  TK('htk1', `Follow up CMC part for ${repairVent.code}`, 2, { assetId: repairVent.id, assigneeId: 'u_h_bme', priority: 'high' });
  TK('htk2', 'Collect serial numbers for medical assets missing them (MYS sheet)', 14, { assigneeId: 'u_h_bme', priority: 'high', description: '385 of 565 medical rows have no serial number. Needed for duplicate check and calibration certificates.' });
  TK('htk3', 'Get purchase cost, invoice, PO and GRN for MYS medical assets', 21, { assigneeId: 'u_h_fin', priority: 'high', description: 'Client sheet has no cost or dates for medical rows; FAR and depreciation use estimates until then.' });
  TK('htk4', 'Weekly crash-cart defibrillator check — ER', 1, { assetId: bySub('hs_defib')[0]?.id, assigneeId: 'u_h_tech', recurrence: 'monthly', dueTime: '08:00' });
  TK('htk5', 'Print & stick QR labels — MICU and ER', 5, { assigneeId: 'u_h_tech' });
  TK('htk6', 'Renew AERB licence for portable X-ray', 20, { assigneeId: 'u_h_mys', priority: 'high' });

  // ---------------- compliance (hospital licences) ----------------
  const compliance: ComplianceItem[] = [
    { id: 'hcp_bmw', licenceType: 'Bio-medical waste authorisation', authority: 'Karnataka State Pollution Control Board', number: 'KSPCB/BMW/MYS/2024/118', branchId: 'b_mys', issueDate: d(-700), expiryDate: d(395), renewalCycle: '5_years', ownerId: 'u_h_mys' },
    { id: 'hcp_fire', licenceType: 'Fire NOC', authority: 'Karnataka State Fire & Emergency Services', number: 'KSFES/MYS/NOC/2025/0442', branchId: 'b_mys', issueDate: d(-340), expiryDate: d(25), renewalCycle: 'yearly', ownerId: 'u_h_mys' },
    { id: 'hcp_aerb', licenceType: 'AERB licence — X-ray', authority: 'Atomic Energy Regulatory Board', number: 'AERB/MYS/XR/2022/3381', branchId: 'b_mys', issueDate: d(-1080), expiryDate: d(20), renewalCycle: '3_years', ownerId: 'u_h_bme' },
    { id: 'hcp_pndt', licenceType: 'PC-PNDT registration (ultrasound)', authority: 'District Appropriate Authority, Mysuru', number: 'PNDT/MYS/2023/0091', branchId: 'b_mys', issueDate: d(-900), expiryDate: d(925), renewalCycle: '5_years', ownerId: 'u_h_mys' },
    { id: 'hcp_drug', licenceType: 'Drug licence (pharmacy)', authority: 'Drugs Control Department, Karnataka', number: 'KA-MYS-20B/21B-1182', branchId: 'b_mys', issueDate: d(-1500), expiryDate: d(325), renewalCycle: '5_years', ownerId: 'u_h_mys' },
    { id: 'hcp_lift', licenceType: 'Lift licence', authority: 'Electrical Inspectorate, Karnataka', number: 'EI/MYS/LIFT/2025/0207', branchId: 'b_mys', issueDate: d(-370), expiryDate: d(-5), renewalCycle: 'yearly', ownerId: 'u_h_mys' },
    { id: 'hcp_fire_shi', licenceType: 'Fire NOC', authority: 'Karnataka State Fire & Emergency Services', number: 'KSFES/SMG/NOC/2025/0119', branchId: 'b_shi', issueDate: d(-200), expiryDate: d(165), renewalCycle: 'yearly', ownerId: 'u_h_shi' },
  ];
  for (const c of compliance) O(`ob_${c.id}`, `Renew ${c.licenceType} — ${branches.find((b) => b.id === c.branchId)?.name}`, 'licence', Math.round((new Date(c.expiryDate).getTime() - new Date(d(0)).getTime()) / 86_400_000), { branchId: c.branchId, complianceId: c.id, reminders: ['rp_30d', 'rp_15d'], notifyIds: [c.ownerId ?? 'u_h_admin'] });

  // ---------------- documents ----------------
  const docs: Doc[] = [];
  let dn = 0;
  const DOC = (ownerType: Doc['ownerType'], ownerId: string, title: string, category: string, ago: number, extra: Partial<Doc> = {}) => {
    dn++;
    docs.push({ id: `hdoc_${dn}`, title, category, ownerType, ownerId, tags: [], createdAt: ts(-ago), createdBy: 'u_h_admin', ...extra,
      versions: [{ version: 1, fileName: `${title.replace(/[^\w]+/g, '_').slice(0, 40)}.pdf`, size: 160_000 + dn * 9_337, uploadedAt: ts(-ago), uploadedBy: 'u_h_admin' }] });
  };
  for (const cb of calibrations.slice(0, 40)) DOC('asset', cb.assetId, `Calibration certificate ${cb.certificateNo}`, 'Calibration certificate', Math.round((Date.now() - new Date(cb.calibratedOn).getTime()) / 86_400_000), { number: cb.certificateNo, issueDate: cb.calibratedOn, expiryDate: cb.nextDue, issuer: cb.performedBy === 'internal' ? 'SeCURE BME, Mysuru' : 'BioCal Labs (NABL)' });
  for (const c of cov.filter((x) => x.type === 'cmc' || x.type === 'insurance')) DOC('asset', c.assetId, `${c.type === 'cmc' ? 'CMC contract' : 'Insurance policy'} ${c.number}`, c.type === 'cmc' ? 'AMC contract' : 'Insurance policy', 200, { number: c.number, issueDate: c.startDate, expiryDate: c.endDate });
  for (const c of compliance) DOC('compliance', c.id, `${c.licenceType} — ${c.number}`, 'Licence / NOC', 300, { number: c.number, issuer: c.authority, issueDate: c.issueDate, expiryDate: c.expiryDate });
  DOC('vendor', 'hv_cal', 'NABL accreditation certificate CC-3311', 'Licence / NOC', 400, { number: 'CC-3311', issuer: 'NABL', expiryDate: d(410) });

  const items: ItemMaster[] = [
    { id: 'him1', itemCode: 'SKU-ME-MPM', name: 'Multipara monitor (5-para)', categoryId: 'hc_me', subcategoryId: 'hs_monitor', make: 'BPL', model: 'Clarity series', unit: 'nos', usefulLifeYears: 10, requiresCalibration: true, isActive: true },
    { id: 'him2', itemCode: 'SKU-ME-VENT', name: 'ICU ventilator (adult)', categoryId: 'hc_me', subcategoryId: 'hs_vent', make: 'Medion', model: 'VENT-VIII', unit: 'nos', usefulLifeYears: 10, requiresCalibration: true, isActive: true },
    { id: 'him3', itemCode: 'SKU-ME-DEFIB', name: 'Biphasic defibrillator', categoryId: 'hc_me', subcategoryId: 'hs_defib', make: 'Schiller', model: 'Defigard', unit: 'nos', usefulLifeYears: 10, requiresCalibration: true, isActive: true },
    { id: 'him4', itemCode: 'SKU-ME-SYR', name: 'Syringe pump', categoryId: 'hc_me', subcategoryId: 'hs_pump', make: 'BPL', model: 'Acura S1', unit: 'nos', usefulLifeYears: 10, requiresCalibration: true, isActive: true },
    { id: 'him5', itemCode: 'SKU-ME-SUC', name: 'Suction apparatus (wall)', categoryId: 'hc_me', subcategoryId: 'hs_suction', make: 'Diamond', model: 'Wall mounted', unit: 'nos', usefulLifeYears: 13, requiresCalibration: true, isActive: true },
    { id: 'him6', itemCode: 'SKU-MF-ICUBED', name: 'ICU bed, motorised', categoryId: 'hc_mf', subcategoryId: 'hs_bed', make: 'Janani', model: 'ICU 5-function', unit: 'nos', usefulLifeYears: 10, requiresCalibration: false, isActive: true },
    { id: 'him7', itemCode: 'SKU-MF-BED', name: 'Hospital bed, fowler', categoryId: 'hc_mf', subcategoryId: 'hs_bed', make: 'Janani', model: 'Fowler', unit: 'nos', usefulLifeYears: 10, requiresCalibration: false, isActive: true },
    { id: 'him8', itemCode: 'SKU-NM-AC2T', name: 'Split AC 2 T', categoryId: 'hc_nm', subcategoryId: 'hs_nm_hvac', make: 'Daikin', model: 'Inverter', unit: 'nos', usefulLifeYears: 10, requiresCalibration: false, isActive: true },
  ];

  const assetContacts: AssetContact[] = [
    ...bySub('hs_vent').slice(0, 4).map((a, i) => ({ id: `ham${i}`, assetId: a.id, contactId: 'hc_sanjay', purpose: 'CMC breakdown & PM' })),
    ...calAssets.slice(0, 4).map((a, i) => ({ id: `hamc${i}`, assetId: a.id, contactId: 'hc_rekha', purpose: 'Calibration' })),
    ...assets.filter((a) => a.subcategoryId.startsWith('hs_nm')).slice(0, 4).map((a, i) => ({ id: `hamg${i}`, assetId: a.id, contactId: 'hc_shivaraja', purpose: 'General maintenance' })),
  ];

  // ---------------- audit sessions & scans ----------------
  const icuEr = assets.filter((a) => a.branchId === 'b_mys' && ['dp_micu', 'dp_er'].includes(a.departmentId ?? '') && a.statusId !== 'st_disposed');
  const auditDone: AuditSession = {
    id: 'haud1', name: 'Q2 verification — MICU & ER, Mysuru', branchId: 'b_mys', locationIds: [], categoryIds: [], auditorIds: ['u_h_audit'], startDate: d(-48), endDate: d(-46), status: 'completed', createdBy: 'u_h_audit',
    items: icuEr.map((a, i) => i === 2 ? { assetId: a.id, expectedLocationId: a.locationId, result: 'missing', resolution: 'Found in BME workshop for repair', resolvedAt: ts(-44) }
      : i === 5 ? { assetId: a.id, expectedLocationId: a.locationId, foundLocationId: locations.find((l) => l.name.includes('BME'))?.id ?? a.locationId, result: 'moved', scannedAt: ts(-47), scannedBy: 'u_h_audit', resolution: 'Location updated', resolvedAt: ts(-46) }
      : { assetId: a.id, expectedLocationId: a.locationId, foundLocationId: a.locationId, result: 'found', scannedAt: ts(-47 + (i % 2), 10 + (i % 6)), scannedBy: 'u_h_audit' }),
  };
  const auditPlanned: AuditSession = { id: 'haud2', name: 'Annual verification — Mysuru hospital', branchId: 'b_mys', locationIds: [], categoryIds: [], auditorIds: ['u_h_audit', 'u_h_bme'], startDate: d(2), endDate: d(9), status: 'planned', createdBy: 'u_h_audit',
    items: assets.filter((a) => a.branchId === 'b_mys' && a.statusId !== 'st_disposed').map((a) => ({ assetId: a.id, expectedLocationId: a.locationId })) };
  const scans: Scan[] = auditDone.items.filter((i) => i.scannedAt).map((i, k) => ({ id: `hsc${k}`, assetId: i.assetId, at: i.scannedAt!, by: 'u_h_audit', branchId: 'b_mys', locationId: i.foundLocationId, sessionId: 'haud1', source: 'scan' as const }));

  // ---------------- timeline ----------------
  const events: AssetEvent[] = [];
  const EV = (assetId: string, at: string, by: string, type: AssetEvent['type'], text: string, reason?: string) => events.push({ id: `hev${events.length}`, assetId, at, by, type, text, reason });
  for (const a of assets) EV(a.id, `${a.purchaseDate}T12:00:00`, a.createdBy, 'created', `Asset added — ${a.name}`, a.tags.includes('mys-sheet') ? 'Imported from MYS_ALL_DATA.xlsx' : undefined);
  for (const c of cov) EV(c.assetId, c.createdAt, c.createdBy, 'coverage', `${c.type === 'insurance' ? `${c.policyType} policy` : c.type.toUpperCase()} ${c.number} added (till ${c.endDate.split('-').reverse().join('-')})`);
  for (const s of services) EV(s.assetId, `${s.date}T15:00:00`, s.createdBy, 'service', `Service logged: ${s.workDone}`, s.cost ? `Cost ₹${s.cost.toLocaleString('en-IN')}` : undefined);
  for (const c of calibrations) EV(c.assetId, `${c.calibratedOn}T14:00:00`, c.createdBy, 'calibration', `Calibration ${c.result} — cert. ${c.certificateNo}`);
  for (const t of transfers.filter((x) => x.status === 'completed')) EV(t.assetId, t.createdAt, t.createdBy, 'transfer', `Inter-unit ${t.no}`, t.reason);
  EV(repairVent.id, ts(-3), 'u_h_bme', 'status', 'Status In use → In repair', 'Breakdown — exhalation valve leak');
  EV(calMon.id, ts(-2), 'u_h_bme', 'status', 'Status In use → Under calibration', 'Scheduled calibration');
  for (const a of assets.filter((x) => x.statusId === 'st_disposed')) EV(a.id, ts(-38), 'u_h_fin', 'status', 'Status In use → Disposed / Scrapped', 'Marked Scrap in client sheet');

  // ---------------- finance: ledger & depreciation runs ----------------
  const fy0 = fyStart(T());
  const periods = periodsFor(fy0);
  const curMonthStart = isoDate(new Date(new Date().getFullYear(), new Date().getMonth(), 1));
  const ledger: LedgerEntry[] = [];
  let ln = 0;
  const LG = (e: Omit<LedgerEntry, 'id' | 'no' | 'createdAt' | 'isBackdated'>, createdAt: string, isBackdated = false) => {
    ln++;
    ledger.push({ ...e, id: `hfal${ln}`, no: `FAL-${String(ln).padStart(5, '0')}`, createdAt, isBackdated });
  };
  for (const a of assets) {
    const createdAt = a.tags.includes('mys-sheet') ? ts(-60) : `${a.purchaseDate}T12:00:00`; // MYS rows were entered when the sheet was imported
    const back = a.tags.includes('mys-sheet') && a.putToUseDate! < d(-90);
    LG({ assetId: a.id, book: 'books', type: 'acquisition', date: a.putToUseDate!, gross: a.purchaseCost, depreciation: 0, branchId: a.branchId, costCentreId: a.costCentreId }, createdAt, back);
    LG({ assetId: a.id, book: 'income_tax', type: 'acquisition', date: a.putToUseDate!, gross: a.purchaseCost, depreciation: 0, branchId: a.branchId, costCentreId: a.costCentreId }, createdAt, back);
  }
  for (const t of transfers.filter((x) => x.status === 'completed')) {
    const a = assets.find((x) => x.id === t.assetId)!;
    LG({ assetId: a.id, book: 'books', type: 'transfer_out', date: t.date, gross: -a.purchaseCost, depreciation: 0, branchId: t.fromBranchId!, costCentreId: a.costCentreId }, t.createdAt);
    LG({ assetId: a.id, book: 'books', type: 'transfer_in', date: t.date, gross: a.purchaseCost, depreciation: 0, branchId: t.toBranchId!, costCentreId: a.costCentreId }, t.createdAt);
  }
  for (const a of assets.filter((x) => x.statusId === 'st_disposed')) LG({ assetId: a.id, book: 'books', type: 'disposal', date: d(-38), gross: -a.purchaseCost, depreciation: 0, branchId: a.branchId, costCentreId: a.costCentreId }, ts(-38));

  const settings = baseSettings({ name: 'Secure Hospital Asset Management', slug: 'secure-hospital', industry: 'Healthcare', city: 'Mysuru' }, INDUSTRY_TEMPLATES.Healthcare);
  const brand = {
    ...settings.brandingPublished.tokens, displayName: 'Secure Hospital', primary: '#0E7C86', secondary: '#0B3B4A', accent: '#F4C76B',
    loginWelcome: 'Welcome to SeCURE Hospitals’ asset workspace — every hospital, every device, one register. Sign in with your work email or mobile.',
    pdfFooter: 'Secure Hospital Asset Management · SeCURE Hospitals network, Karnataka', emailFooter: 'Secure Hospital Asset Management — powered by Mynages',
  };
  settings.brandingDraft = brand;
  settings.brandingPublished = { version: 1, tokens: brand, publishedAt: ts(-90), publishedBy: 'u_h_admin' };
  settings.depConvention = 'daily';
  settings.assetCode = { pattern: 'org_branch_category', orgCode: 'SH' };
  settings.plan = { name: 'Business Growth', contractNo: 'MYN-B2B-2026-0219', validTill: d(330), limits: { users: 250, branches: 10, assets: 25000, storageGb: 250 } };

  const partial: Db = {
    version: DB_VERSION, settings, ...common('Healthcare'), categories: structuredClone(HEALTHCARE_CATEGORIES), subcategories: structuredClone(HEALTHCARE_SUBCATEGORIES),
    users, branches, locations, departments, costCentres, clientOrgs: [], items, assets, events, coverages: cov, obligations: obl, tasks, docs, shareLinks: [],
    vendors, contacts, assetContacts, checkouts: [], transfers, acks, workflows, requests, schedules, serviceLogs: services, calibrations, expenses, additions: [], periods,
    ledger, depRuns: [], scans, auditSessions: [auditDone, auditPlanned], compliance, notifications: [], auditLogs: [], feedback: [],
    // continue numbering after the client's existing labels (565 medical, 784 non-medical in the MYS sheet)
    counters: { SHMYSME: 565, SHMYSNM: 784, SHSHIME: 6, SHHASME: 4, SHHASNM: 1, REQ: 4, TRF: tn, FAL: ln },
  };

  const depRuns: DepRun[] = [];
  const liveAssets = assets.filter((a) => a.statusId !== 'st_disposed');
  for (const p of periods.filter((x) => x.end < curMonthStart)) {
    const lines = liveAssets.map((a) => ({ assetId: a.id, opening: 0, charge: booksChargeBetween(partial, a, p.start, p.end), closing: 0 })).filter((l) => l.charge > 0);
    const byCc: Record<string, number> = {};
    lines.forEach((l) => {
      const a = assets.find((x) => x.id === l.assetId)!;
      byCc[a.costCentreId ?? 'none'] = (byCc[a.costCentreId ?? 'none'] ?? 0) + l.charge;
      LG({ assetId: a.id, book: 'books', type: 'depreciation', date: p.end, gross: 0, depreciation: l.charge, branchId: a.branchId, costCentreId: a.costCentreId }, `${addDays(p.end, 3)}T18:00:00`);
    });
    const postings = Object.entries(byCc).map(([costCentreId, amount]) => ({ costCentreId, amount, accountsAmount: amount, voucher: `JV/${p.fy}/${String(p.no).padStart(2, '0')}/${costCentreId.slice(3).toUpperCase()}` }));
    depRuns.unshift({ id: `hrun_${p.id}`, book: 'books', periodId: p.id, status: 'posted', total: lines.reduce((s, l) => s + l.charge, 0), lines, postings, postedAt: `${addDays(p.end, 3)}T18:00:00`, postedBy: 'u_h_fin' });
    p.status = addDays(p.end, 45) < T() ? 'locked' : 'closed';
    if (p.status === 'locked') { p.lockedAt = `${addDays(p.end, 10)}T10:00:00`; p.lockedBy = 'u_h_fin'; }
  }

  const notifications: Notification[] = [
    { id: 'hn1', userId: 'u_h_admin', text: 'Approval needed (level 2): REQ-0001 2 multipara monitors for NICU', link: '/requests/inbox', at: ts(-5), read: false, kind: 'approval' },
    { id: 'hn2', userId: 'u_h_mys', text: `Approval needed: REQ-0002 Transfer ${pendingVent.code} to Shivamogga`, link: '/requests/inbox', at: ts(-1), read: false, kind: 'approval' },
    { id: 'hn3', userId: 'u_h_bme', text: 'Calibration overdue on several medical devices — see Calibration due report (RPT-35)', link: '/reports/view/calibration-due', at: ts(-1), read: false, kind: 'reminder' },
    { id: 'hn4', userId: 'all', text: 'Q2 verification — MICU & ER closed: 1 missing (found later), 1 moved', link: '/labels/audits', at: ts(-46), read: true, kind: 'system' },
    { id: 'hn5', userId: 'u_h_ceo', text: 'Lift licence at Mysuru expired 5 days ago', link: '/compliance', at: ts(-4), read: false, kind: 'reminder' },
  ];

  return { ...partial, depRuns, ledger, notifications, counters: { ...partial.counters, FAL: ln } };
}

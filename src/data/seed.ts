import type {
  Asset, AssetContact, AssetEvent, AuditSession, Branch, CalibrationRecord, Checkout, ClientOrg, Contact, CostCentre, Coverage, Db,
  Department, Doc, Expense, ItemMaster, LedgerEntry, Location, MaintenanceSchedule, Notification, Obligation, Period, Request,
  Scan, ServiceLog, Settings, Task, Transfer, User, Vendor, Workflow, Acknowledgement, ComplianceItem, Addition, DepRun, ShareLink, BrandTokens,
} from '../lib/types';
import { CATEGORIES, IT_BLOCKS, MODULES, REMINDER_PRESETS, ROLES, STATUSES, SUBCATEGORIES, INDUSTRY_TEMPLATES } from './masters';
import { addDays, addMonths, fyOf, fyStart, isoDate, lowerLabel, today } from '../lib/utils';
import { booksChargeBetween } from '../lib/depreciation';
import { HEALTHCARE_CATEGORIES, HEALTHCARE_IT_BLOCKS, HEALTHCARE_SUBCATEGORIES } from './healthcare';

export const DB_VERSION = 4;

export const T = () => today();
export const d = (n: number) => addDays(T(), n);
export const ts = (n: number, h = 11) => `${d(n)}T${String(h).padStart(2, '0')}:20:00`;

const DEFAULT_BRAND: BrandTokens = {
  displayName: 'Acme Engineering', primary: '#14B8A6', secondary: '#0F2D3D', accent: '#F4C76B', mode: 'light', font: 'Poppins', radius: 'rounded',
  loginWelcome: 'Welcome to Acme Engineering’s asset workspace. Sign in with your work email or mobile.',
  pdfFooter: 'Acme Engineering Pvt Ltd · Plot 14, Hinjewadi Phase 2, Pune 411057 · GSTIN 27AAACA1234F1Z5',
  emailFooter: 'Acme Engineering Pvt Ltd — asset management powered by Mynages',
};

export function baseSettings(company: Settings['company'], enabled: string[]): Settings {
  return {
    company,
    regional: { language: 'English', currency: 'INR', timeZone: 'Asia/Kolkata', dateFormat: 'DD MMM YYYY', fyStartMonth: 4 },
    security: { mfaRequired: false, sessionTimeoutMins: 60 },
    modules: Object.fromEntries(MODULES.filter((m) => m.toggle).map((m) => [m.id, enabled.includes(m.id)])),
    notificationPrefs: {
      reminder: { inApp: true, email: true }, approval: { inApp: true, email: true }, assignment: { inApp: true, email: false },
      acknowledgement: { inApp: true, email: false }, system: { inApp: true, email: false },
    },
    brandingDraft: { ...DEFAULT_BRAND, displayName: company.name.replace(/\s+(pvt|private)?\.?\s*(ltd|limited)\.?$/i, '') },
    brandingPublished: { version: 1, tokens: { ...DEFAULT_BRAND, displayName: company.name.replace(/\s+(pvt|private)?\.?\s*(ltd|limited)\.?$/i, '') }, publishedAt: ts(-420), publishedBy: 'u_suresh' },
    brandingHistory: [],
    plan: { name: 'Business Growth', contractNo: 'MYN-B2B-2025-0142', validTill: d(240), limits: { users: 150, branches: 10, assets: 25000, storageGb: 250 } },
    onboardingCompleted: true,
    statusChangeApproval: true,
    backdateThresholdDays: 30,
  };
}

/** Masters every company starts with. Healthcare gets the medical category pack instead of the corporate one. */
export function common(industry?: string): Pick<Db, 'roles' | 'statuses' | 'reminderPresets' | 'itBlocks' | 'categories' | 'subcategories'> {
  const hc = industry === 'Healthcare';
  return {
    roles: structuredClone(ROLES), statuses: structuredClone(STATUSES), reminderPresets: structuredClone(REMINDER_PRESETS),
    itBlocks: structuredClone(hc ? [...IT_BLOCKS, ...HEALTHCARE_IT_BLOCKS] : IT_BLOCKS),
    categories: structuredClone(hc ? HEALTHCARE_CATEGORIES : CATEGORIES), subcategories: structuredClone(hc ? HEALTHCARE_SUBCATEGORIES : SUBCATEGORIES),
  };
}

export function periodsFor(fy0: string): Period[] {
  const out: Period[] = [];
  for (let i = 0; i < 12; i++) {
    const start = addMonths(fy0, i);
    const end = addDays(addMonths(fy0, i + 1), -1);
    out.push({ id: `per_${fyOf(fy0)}_${i + 1}`, fy: fyOf(fy0), no: i + 1, start, end, status: 'open' });
  }
  return out;
}

/** A brand-new company straight after sign-up — first-run onboarding, empty states everywhere. */
export function createEmptyDb(company?: { name: string; slug: string; industry: string; city: string }): Db {
  const c = company ?? { name: 'Sahyog Engineering Pvt Ltd', slug: 'sahyog-engg', industry: 'Manufacturing', city: 'Pune' };
  const owner: User = {
    id: 'u_owner', name: 'Rohan Kulkarni', email: 'rohan@sahyogengg.in', mobile: '9988776655', designation: 'Director', employeeCode: 'E001',
    role: 'owner', scopeType: 'all', status: 'active', createdAt: new Date().toISOString(),
  };
  const settings = baseSettings({ ...c }, INDUSTRY_TEMPLATES[c.industry] ?? INDUSTRY_TEMPLATES.Default);
  settings.onboardingCompleted = false;
  settings.brandingPublished.publishedBy = owner.id;
  settings.plan = { name: 'To be assigned', contractNo: '—', validTill: d(30), limits: { users: 25, branches: 1, assets: 2000, storageGb: 50 } };
  return {
    version: DB_VERSION, settings, ...common(c.industry), users: [owner], branches: [], locations: [], departments: [], costCentres: [], clientOrgs: [],
    items: [], assets: [], events: [], coverages: [], obligations: [], tasks: [], docs: [], shareLinks: [], vendors: [], contacts: [],
    assetContacts: [], checkouts: [], transfers: [], acks: [], workflows: [], requests: [], schedules: [], serviceLogs: [], calibrations: [],
    expenses: [], additions: [], periods: periodsFor(fyStart(T())), ledger: [], depRuns: [], scans: [], auditSessions: [], compliance: [],
    notifications: [{ id: 'nt_welcome', userId: owner.id, text: `Welcome to Mynages, ${owner.name.split(' ')[0]}! Finish setting up your company to get started.`, at: new Date().toISOString(), read: false, kind: 'system' }],
    auditLogs: [], feedback: [], counters: {},
  };
}

// ---------------------------------------------------------------------------------------------
// Sample company: Acme Engineering Pvt Ltd
// ---------------------------------------------------------------------------------------------
export function createSampleDb(): Db {
  const users: User[] = [
    u('u_suresh', 'Suresh Iyer', 'suresh.iyer@acmeengg.in', '9890011122', 'Managing Director', 'E001', 'owner', 'all', undefined, 'b_hq', 'dp_admin'),
    u('u_meera', 'Meera Joshi', 'meera.joshi@acmeengg.in', '9822045678', 'Admin Manager', 'E014', 'admin', 'all', undefined, 'b_hq', 'dp_admin'),
    u('u_rajesh', 'Rajesh Agarwal', 'rajesh.agarwal@acmeengg.in', '9823456712', 'Finance Controller', 'E007', 'finance', 'all', undefined, 'b_hq', 'dp_fin'),
    u('u_rohit', 'Rohit Verma', 'rohit.verma@acmeengg.in', '9765432109', 'IT Manager', 'E022', 'editor', 'department', 'dp_it', 'b_hq', 'dp_it'),
    u('u_amit', 'Amit Sharma', 'amit.sharma@acmeengg.in', '9850012345', 'Plant Head', 'E031', 'editor', 'branch', 'b_ck', 'b_ck', 'dp_prod'),
    u('u_pooja', 'Pooja Nair', 'pooja.nair@acmeengg.in', '9881234567', 'Maintenance Engineer', 'E045', 'editor', 'branch', 'b_ck', 'b_ck', 'dp_maint'),
    u('u_vikram', 'Vikram Rathod', 'vikram.rathod@acmeengg.in', '9890098765', 'Internal Auditor', 'E052', 'auditor', 'all', undefined, 'b_hq', 'dp_fin'),
    u('u_anil', 'Anil Deshmukh', 'anil.deshmukh@acmeengg.in', '9820011223', 'Regional Sales Manager', 'E060', 'viewer', 'branch', 'b_mu', 'b_mu', 'dp_sales'),
    u('u_kiran', 'Kiran Kulkarni', 'kiran.kulkarni@acmeengg.in', '9845012345', 'R&D Lead', 'E071', 'editor', 'branch', 'b_bl', 'b_bl', 'dp_rnd'),
    u('u_sneha', 'Sneha Patil', 'sneha.patil@acmeengg.in', '9767012345', 'Software Engineer', 'E104', 'employee', 'all', undefined, 'b_hq', 'dp_it'),
    u('u_farhan', 'Farhan Shaikh', 'farhan.shaikh@acmeengg.in', '9890567123', 'Maintenance Technician', 'E118', 'employee', 'all', undefined, 'b_ck', 'dp_maint'),
    u('u_lakshmi', 'Lakshmi Rao', 'lakshmi.rao@acmeengg.in', '9900123456', 'Quality Engineer', 'E126', 'employee', 'all', undefined, 'b_ck', 'dp_qa'),
    u('u_neha', 'Neha Bhosale', 'neha.bhosale@acmeengg.in', '9822334455', 'Design Engineer', 'E132', 'employee', 'all', undefined, 'b_bl', 'dp_rnd'),
    u('u_deepa', 'Deepa Menon', 'deepa.menon@acmeengg.in', '9846012345', 'HR Executive', 'E140', 'admin', 'all', undefined, 'b_hq', 'dp_admin', 'invited'),
  ];

  const branches: Branch[] = [
    { id: 'b_hq', code: 'PUN-HQ', name: 'Pune HQ', type: 'head_office', address: 'Plot 14, Rajiv Gandhi Infotech Park, Hinjewadi Phase 2', city: 'Pune', state: 'Maharashtra', pin: '411057', gstin: '27AAACA1234F1Z5', phone: '020 6712 4400', managerId: 'u_meera', isActive: true },
    { id: 'b_ck', code: 'CHK-PLT', name: 'Chakan Plant', type: 'plant', address: 'Gat No. 312, Chakan MIDC Phase II, Khed', city: 'Pune', state: 'Maharashtra', pin: '410501', gstin: '27AAACA1234F2Z4', phone: '02135 612 800', managerId: 'u_amit', isActive: true },
    { id: 'b_mu', code: 'MUM-SO', name: 'Mumbai Sales Office', type: 'office', address: '5th Floor, Kanakia Wall Street, Andheri-Kurla Road, Andheri East', city: 'Mumbai', state: 'Maharashtra', pin: '400093', phone: '022 4890 1100', managerId: 'u_anil', isActive: true },
    { id: 'b_bl', code: 'BLR-RND', name: 'Bengaluru R&D Centre', type: 'lab', address: 'Block C, Prestige Tech Park, Whitefield', city: 'Bengaluru', state: 'Karnataka', pin: '560066', gstin: '29AAACA1234F1Z1', phone: '080 4567 2200', managerId: 'u_kiran', isActive: true },
  ];

  const L = (id: string, branchId: string, name: string, kind: Location['kind'] = 'room'): Location => ({ id, branchId, name, kind, isActive: true });
  const locations: Location[] = [
    L('l_hq_it', 'b_hq', 'Tower A · 3rd floor · IT bay'), L('l_hq_srv', 'b_hq', 'Tower A · B1 · Server room'), L('l_hq_fin', 'b_hq', 'Tower A · 2nd floor · Finance'),
    L('l_hq_conf', 'b_hq', 'Tower A · 4th floor · Board room'), L('l_hq_store', 'b_hq', 'Ground floor · IT store', 'store'), L('l_hq_park', 'b_hq', 'Basement parking', 'area'),
    L('l_ck_l1', 'b_ck', 'Shop floor · Line 1', 'area'), L('l_ck_l2', 'b_ck', 'Shop floor · Line 2', 'area'), L('l_ck_qc', 'b_ck', 'Quality lab'), L('l_ck_util', 'b_ck', 'Utility block', 'building'),
    L('l_ck_store', 'b_ck', 'Main store', 'store'), L('l_ck_office', 'b_ck', 'Plant office'), L('l_ck_yard', 'b_ck', 'Yard & dispatch', 'area'),
    L('l_mu_sales', 'b_mu', '5th floor · Sales bay'), L('l_mu_conf', 'b_mu', '5th floor · Conference room'), L('l_mu_park', 'b_mu', 'Basement parking', 'area'),
    L('l_bl_lab1', 'b_bl', 'R&D lab 1'), L('l_bl_lab2', 'b_bl', 'Test lab 2'), L('l_bl_ws', 'b_bl', 'Workstation area', 'area'),
  ];

  const costCentres: CostCentre[] = [
    { id: 'cc_corp', code: 'CC-100', name: 'Corporate', isActive: true }, { id: 'cc_mfg', code: 'CC-200', name: 'Manufacturing', isActive: true },
    { id: 'cc_sales', code: 'CC-300', name: 'Sales & Marketing', isActive: true }, { id: 'cc_rnd', code: 'CC-400', name: 'Research & Development', isActive: true },
  ];

  const departments: Department[] = [
    { id: 'dp_admin', branchId: 'b_hq', code: 'ADM', name: 'Administration', headId: 'u_meera', costCentreId: 'cc_corp', isActive: true },
    { id: 'dp_fin', branchId: 'b_hq', code: 'FIN', name: 'Finance & Accounts', headId: 'u_rajesh', costCentreId: 'cc_corp', isActive: true },
    { id: 'dp_it', branchId: 'b_hq', code: 'IT', name: 'Information Technology', headId: 'u_rohit', costCentreId: 'cc_corp', isActive: true },
    { id: 'dp_prod', branchId: 'b_ck', code: 'PRD', name: 'Production', headId: 'u_amit', costCentreId: 'cc_mfg', isActive: true },
    { id: 'dp_maint', branchId: 'b_ck', code: 'MNT', name: 'Maintenance', headId: 'u_pooja', costCentreId: 'cc_mfg', isActive: true },
    { id: 'dp_qa', branchId: 'b_ck', code: 'QA', name: 'Quality Assurance', headId: 'u_pooja', costCentreId: 'cc_mfg', isActive: true },
    { id: 'dp_sales', branchId: 'b_mu', code: 'SLS', name: 'Sales', headId: 'u_anil', costCentreId: 'cc_sales', isActive: true },
    { id: 'dp_rnd', branchId: 'b_bl', code: 'RND', name: 'Research & Development', headId: 'u_kiran', costCentreId: 'cc_rnd', isActive: true },
  ];

  const V = (id: string, name: string, type: Vendor['type'], city: string, phone: string, email: string, gstin?: string): Vendor => ({ id, name, type, city, phone, email, gstin, isActive: true, rating: 4 });
  const vendors: Vendor[] = [
    V('v_dell', 'Dell Technologies India Pvt Ltd', 'supplier', 'Bengaluru', '1800 425 4026', 'enterprise.in@dell.com', '29AABCD1234E1Z2'),
    V('v_hp', 'HP India Sales Pvt Ltd', 'supplier', 'Bengaluru', '1800 108 4747', 'b2b.india@hp.com', '29AABCH5678F1Z9'),
    V('v_ingram', 'Ingram Micro India', 'supplier', 'Mumbai', '022 6802 6000', 'orders@ingrammicro.co.in', '27AAACI1111G1Z3'),
    V('v_haas', 'Haas Automation India Pvt Ltd', 'supplier', 'Pune', '020 6730 5000', 'service.india@haascnc.com', '27AABCH9988K1Z1'),
    V('v_atlas', 'Atlas Copco (India) Ltd', 'amc_provider', 'Pune', '020 6741 5000', 'service.pune@atlascopco.com', '27AAACA2211H1Z6'),
    V('v_kirloskar', 'Kirloskar Oil Engines Ltd', 'amc_provider', 'Pune', '020 2581 0341', 'genset.service@kirloskar.com', '27AABCK1234M1Z8'),
    V('v_mitutoyo', 'Mitutoyo South Asia Pvt Ltd', 'supplier', 'Pune', '020 6603 3643', 'pune@mitutoyo.co.in'),
    V('v_calib', 'Precision Calibration Labs (NABL)', 'calibration_agency', 'Pune', '020 2712 3344', 'lab@precisioncal.in', '27AAEFP4455C1Z2'),
    V('v_zeiss', 'Carl Zeiss India (Bangalore) Pvt Ltd', 'supplier', 'Bengaluru', '080 4343 8000', 'metrology.in@zeiss.com'),
    V('v_toyota', 'Kothari Toyota, Pune', 'dealer', 'Pune', '020 6600 2200', 'service@kotharitoyota.com'),
    V('v_mahindra', 'Sai Service Mahindra, Chakan', 'dealer', 'Pune', '02135 249 900', 'chakan@saiservice.com'),
    V('v_godrej', 'Godrej & Boyce Mfg Co Ltd', 'supplier', 'Mumbai', '1800 209 5511', 'mhe@godrej.com'),
    V('v_bluestar', 'Blue Star Ltd', 'amc_provider', 'Mumbai', '1800 209 1177', 'service@bluestarindia.com'),
    V('v_schneider', 'Schneider Electric (APC) India', 'amc_provider', 'Bengaluru', '1800 419 4272', 'in-apc.support@se.com'),
    V('v_icici', 'ICICI Lombard General Insurance', 'insurer', 'Mumbai', '1800 2666', 'corporate.claims@icicilombard.com'),
    V('v_newindia', 'The New India Assurance Co Ltd', 'insurer', 'Mumbai', '1800 209 1415', 'pune.do2@newindia.co.in'),
    V('v_ramesh', 'Ramesh Electricals & Services', 'service_provider', 'Chakan', '98220 41177', 'ramesh.electricals@gmail.com'),
    V('v_featherlite', 'Featherlite Office Systems', 'supplier', 'Bengaluru', '1800 425 8181', 'sales@featherlitefurniture.com'),
  ];

  const contacts: Contact[] = [
    { id: 'c_prakash', name: 'Prakash Kulkarni', vendorId: 'v_dell', type: 'account_manager', phone: '9822011223', email: 'prakash.k@dell.com' },
    { id: 'c_nikhil', name: 'Nikhil Jadhav', vendorId: 'v_atlas', type: 'service_engineer', phone: '9881122334', email: 'nikhil.jadhav@atlascopco.com' },
    { id: 'c_santosh', name: 'Santosh More', vendorId: 'v_kirloskar', type: 'service_engineer', phone: '9850223344' },
    { id: 'c_ashwini', name: 'Ashwini Deshpande', vendorId: 'v_icici', type: 'insurance_agent', phone: '9823344556', email: 'ashwini.d@icicilombard.com' },
    { id: 'c_ravi', name: 'Ravi Shetty', vendorId: 'v_bluestar', type: 'technician', phone: '9819988776' },
    { id: 'c_manoj', name: 'Manoj Gupta', vendorId: 'v_calib', type: 'service_engineer', phone: '9890112233', email: 'manoj@precisioncal.in' },
    { id: 'c_ramesh', name: 'Ramesh Pawar', vendorId: 'v_ramesh', type: 'technician', phone: '9822041177' },
    { id: 'c_sunita', name: 'Sunita Rao', vendorId: 'v_newindia', type: 'insurance_agent', phone: '9820456789' },
    { id: 'c_imran', name: 'Imran Khan', vendorId: 'v_toyota', type: 'service_engineer', phone: '9767123456', notes: 'Service advisor — books slots within 2 days' },
    { id: 'c_harish', name: 'Harish Rao', vendorId: 'v_haas', type: 'service_engineer', phone: '9845123987', email: 'harish.rao@haascnc.com' },
  ];

  // ---------------- assets ----------------
  type Row = [id: string, sub: string, name: string, branch: string, loc: string, dept: string, cc: string, cust: string | undefined, cost: number, ago: number, vendor: string, serial: string, status: string, fields: Record<string, string | number>, extra?: Partial<Asset>];
  const rows: Row[] = [
    ['a_lap1', 'sub_laptop', 'Dell Latitude 5440', 'b_hq', 'l_hq_it', 'dp_it', 'cc_corp', 'u_rohit', 92_500, 410, 'v_dell', 'DL5440-7H2KQ93', 'st_inuse', { brand: 'Dell', model: 'Latitude 5440', processor: 'Intel Core i7-1365U', ram: '16 GB', storage: '512 GB SSD', operating_system: 'Windows 11 Pro', hostname: 'ACME-LT-0142' }],
    ['a_lap2', 'sub_laptop', 'Dell Latitude 5440', 'b_hq', 'l_hq_it', 'dp_it', 'cc_corp', 'u_sneha', 92_500, 12, 'v_dell', 'DL5440-9KQ2M11', 'st_inuse', { brand: 'Dell', model: 'Latitude 5440', processor: 'Intel Core i7-1365U', ram: '16 GB', storage: '512 GB SSD', operating_system: 'Windows 11 Pro', hostname: 'ACME-LT-0188' }],
    ['a_lap3', 'sub_laptop', 'Dell Latitude 7440', 'b_hq', 'l_hq_fin', 'dp_fin', 'cc_corp', 'u_rajesh', 1_24_000, 980, 'v_dell', 'DL7440-3PZ8C04', 'st_inuse', { brand: 'Dell', model: 'Latitude 7440', processor: 'Intel Core i7-1365U', ram: '32 GB', storage: '1 TB SSD', operating_system: 'Windows 11 Pro', hostname: 'ACME-LT-0071' }],
    ['a_lap4', 'sub_laptop', 'HP EliteBook 840 G10', 'b_hq', 'l_hq_it', 'dp_admin', 'cc_corp', 'u_meera', 1_08_000, 520, 'v_hp', '5CG3241ZXQ', 'st_inuse', { brand: 'HP', model: 'EliteBook 840 G10', processor: 'Intel Core i5-1345U', ram: '16 GB', storage: '512 GB SSD', operating_system: 'Windows 11 Pro', hostname: 'ACME-LT-0115' }],
    ['a_lap5', 'sub_laptop', 'HP EliteBook 840 G10', 'b_mu', 'l_mu_sales', 'dp_sales', 'cc_sales', 'u_anil', 1_08_000, 520, 'v_hp', '5CG3241ZXR', 'st_inuse', { brand: 'HP', model: 'EliteBook 840 G10', processor: 'Intel Core i5-1345U', ram: '16 GB', storage: '512 GB SSD', operating_system: 'Windows 11 Pro', hostname: 'ACME-LT-0116' }],
    ['a_lap6', 'sub_laptop', 'Dell Precision 3581', 'b_bl', 'l_bl_ws', 'dp_rnd', 'cc_rnd', 'u_neha', 1_86_000, 300, 'v_dell', 'DP3581-6TR4X22', 'st_inuse', { brand: 'Dell', model: 'Precision 3581', processor: 'Intel Core i7-13700H', ram: '32 GB', storage: '1 TB SSD', operating_system: 'Windows 11 Pro', hostname: 'ACME-WS-0021' }],
    ['a_lap7', 'sub_laptop', 'Dell Latitude 5430', 'b_hq', 'l_hq_it', 'dp_it', 'cc_corp', undefined, 84_000, 1110, 'v_dell', 'DL5430-2WQ7N55', 'st_repair', { brand: 'Dell', model: 'Latitude 5430', processor: 'Intel Core i5-1245U', ram: '16 GB', storage: '512 GB SSD', operating_system: 'Windows 11 Pro', hostname: 'ACME-LT-0049' }],
    ['a_lap8', 'sub_laptop', 'HP ProBook 450 G9', 'b_mu', 'l_mu_sales', 'dp_sales', 'cc_sales', undefined, 68_000, 700, 'v_hp', '5CD2190KLM', 'st_lost', { brand: 'HP', model: 'ProBook 450 G9', processor: 'Intel Core i5-1235U', ram: '8 GB', storage: '512 GB SSD', operating_system: 'Windows 11 Pro', hostname: 'ACME-LT-0098' }],
    ['a_lap9', 'sub_laptop', 'Dell Latitude 5440', 'b_hq', 'l_hq_store', 'dp_it', 'cc_corp', undefined, 92_500, 45, 'v_dell', 'DL5440-1AB9Z77', 'st_store', { brand: 'Dell', model: 'Latitude 5440', processor: 'Intel Core i7-1365U', ram: '16 GB', storage: '512 GB SSD', operating_system: 'Windows 11 Pro', hostname: 'ACME-LT-0190' }],
    ['a_lap10', 'sub_laptop', 'Dell Precision 3581', 'b_bl', 'l_bl_ws', 'dp_rnd', 'cc_rnd', 'u_kiran', 1_86_000, 300, 'v_dell', 'DP3581-6TR4X29', 'st_inuse', { brand: 'Dell', model: 'Precision 3581', processor: 'Intel Core i7-13700H', ram: '32 GB', storage: '1 TB SSD', operating_system: 'Windows 11 Pro', hostname: 'ACME-WS-0022' }],
    ['a_desk1', 'sub_desktop', 'HP EliteDesk 800 G9', 'b_ck', 'l_ck_office', 'dp_prod', 'cc_mfg', 'u_amit', 72_000, 640, 'v_hp', '4CE2311BXT', 'st_inuse', { brand: 'HP', model: 'EliteDesk 800 G9', processor: 'Intel Core i5-12500', ram: '16 GB', storage: '512 GB SSD', operating_system: 'Windows 11 Pro', hostname: 'ACME-DT-CK-03' }],
    ['a_desk2', 'sub_desktop', 'HP EliteDesk 800 G9', 'b_ck', 'l_ck_qc', 'dp_qa', 'cc_mfg', 'u_lakshmi', 72_000, 640, 'v_hp', '4CE2311BXU', 'st_inuse', { brand: 'HP', model: 'EliteDesk 800 G9', processor: 'Intel Core i5-12500', ram: '16 GB', storage: '512 GB SSD', operating_system: 'Windows 11 Pro', hostname: 'ACME-DT-CK-04' }],
    ['a_desk3', 'sub_desktop', 'HP ProDesk 400 G6', 'b_ck', 'l_ck_store', 'dp_prod', 'cc_mfg', undefined, 48_000, 2150, 'v_hp', '4CE0129QWE', 'st_disposed', { brand: 'HP', model: 'ProDesk 400 G6', processor: 'Intel Core i3-9100', ram: '8 GB', storage: '256 GB SSD', operating_system: 'Windows 11 Pro', hostname: 'ACME-DT-CK-01' }],
    ['a_srv1', 'sub_server', 'Dell PowerEdge R750', 'b_hq', 'l_hq_srv', 'dp_it', 'cc_corp', 'u_rohit', 8_45_000, 760, 'v_dell', 'PER750-J8K2L91', 'st_inuse', { brand: 'Dell', model: 'PowerEdge R750', processor: '2× Xeon Silver 4314', ram: '64 GB', storage: '2 TB SSD', operating_system: 'Ubuntu 22.04', hostname: 'acme-erp-db01', rack_position: 'Rack 2 · U12–U14' }],
    ['a_srv2', 'sub_server', 'Dell PowerEdge R650', 'b_hq', 'l_hq_srv', 'dp_it', 'cc_corp', 'u_rohit', 5_90_000, 760, 'v_dell', 'PER650-J8K2L94', 'st_inuse', { brand: 'Dell', model: 'PowerEdge R650', processor: 'Xeon Silver 4310', ram: '64 GB', storage: '1 TB SSD', operating_system: 'Ubuntu 22.04', hostname: 'acme-app01', rack_position: 'Rack 2 · U8–U9' }],
    ['a_prn1', 'sub_printer', 'HP LaserJet Pro M404dn', 'b_hq', 'l_hq_fin', 'dp_fin', 'cc_corp', undefined, 24_500, 900, 'v_hp', 'PHBRM40411', 'st_inuse', { brand: 'HP', model: 'LaserJet Pro M404dn', type: 'Laser mono', ip_address: '10.10.2.41' }],
    ['a_prn2', 'sub_printer', 'HP Color LaserJet MFP M480f', 'b_mu', 'l_mu_sales', 'dp_sales', 'cc_sales', undefined, 78_000, 430, 'v_hp', 'CNBRS48022', 'st_inuse', { brand: 'HP', model: 'Color LaserJet MFP M480f', type: 'MFP', ip_address: '10.30.1.20' }],
    ['a_sw1', 'sub_network', 'Cisco Catalyst 9200L-48P', 'b_hq', 'l_hq_srv', 'dp_it', 'cc_corp', 'u_rohit', 3_20_000, 760, 'v_ingram', 'FOC2547X0QP', 'st_inuse', { brand: 'Cisco', model: 'C9200L-48P-4G', ports: 48, management_ip: '10.10.0.2' }],
    ['a_sw2', 'sub_network', 'Cisco Catalyst 9200L-24P', 'b_ck', 'l_ck_office', 'dp_prod', 'cc_mfg', undefined, 1_85_000, 760, 'v_ingram', 'FOC2547X1AA', 'st_inuse', { brand: 'Cisco', model: 'C9200L-24P-4G', ports: 24, management_ip: '10.20.0.2' }],
    ['a_cnc1', 'sub_cnc', 'Haas VF-2 Vertical Machining Centre', 'b_ck', 'l_ck_l1', 'dp_prod', 'cc_mfg', 'u_amit', 48_50_000, 1290, 'v_haas', 'HAAS-VF2-1098821', 'st_inuse', { make: 'Haas', model: 'VF-2', capacity: '762 × 406 × 508 mm', rated_power: 22.4, year_of_manufacture: 2022, running_hours: 9_420, installed_by: 'Haas Factory Outlet, Pune' }],
    ['a_cnc2', 'sub_cnc', 'Haas ST-10 CNC Lathe', 'b_ck', 'l_ck_l1', 'dp_prod', 'cc_mfg', 'u_amit', 32_40_000, 1050, 'v_haas', 'HAAS-ST10-3311902', 'st_inuse', { make: 'Haas', model: 'ST-10', capacity: 'Ø 356 mm swing', rated_power: 11.2, year_of_manufacture: 2023, running_hours: 7_110, installed_by: 'Haas Factory Outlet, Pune' }],
    ['a_press1', 'sub_press', 'Santec 100T Hydraulic Press', 'b_ck', 'l_ck_l2', 'dp_prod', 'cc_mfg', 'u_amit', 18_20_000, 1600, 'v_ramesh', 'SNT-HP100-2021-07', 'st_inuse', { make: 'Santec', model: 'HP-100', capacity: '100 tonnes', rated_power: 15, year_of_manufacture: 2021, running_hours: 11_870, tonnage: 100 }],
    ['a_comp1', 'sub_comp', 'Atlas Copco GA30 Screw Compressor', 'b_ck', 'l_ck_util', 'dp_maint', 'cc_mfg', 'u_pooja', 9_60_000, 1180, 'v_atlas', 'AII-GA30-582211', 'st_inuse', { make: 'Atlas Copco', model: 'GA30 VSD+', capacity: '5.8 m³/min @ 7.5 bar', rated_power: 30, year_of_manufacture: 2022, running_hours: 14_220 }],
    ['a_dg1', 'sub_dg', 'Kirloskar 250 kVA DG Set', 'b_ck', 'l_ck_util', 'dp_maint', 'cc_mfg', 'u_pooja', 22_80_000, 1420, 'v_kirloskar', 'KOEL-250-KG2-77812', 'st_inuse', { make: 'Kirloskar', model: 'KG2 250', capacity: '250 kVA', rated_power: 200, year_of_manufacture: 2021, running_hours: 2_315, kva_rating: 250 }],
    ['a_dg2', 'sub_dg', 'Kirloskar 125 kVA DG Set', 'b_hq', 'l_hq_park', 'dp_admin', 'cc_corp', 'u_meera', 13_90_000, 1500, 'v_kirloskar', 'KOEL-125-KG1-55120', 'st_inuse', { make: 'Kirloskar', model: 'KG1 125', capacity: '125 kVA', rated_power: 100, year_of_manufacture: 2021, running_hours: 1_480, kva_rating: 125 }],
    ['a_cal1', 'sub_caliper', 'Mitutoyo Digimatic Caliper 0–150 mm', 'b_ck', 'l_ck_qc', 'dp_qa', 'cc_mfg', 'u_lakshmi', 12_800, 820, 'v_mitutoyo', 'MIT-500-196-C1', 'st_inuse', { make: 'Mitutoyo', model: '500-196-30', range: '0–150 mm', least_count: '0.01 mm', accuracy_class: '±0.02 mm', calibration_mode: 'External' }],
    ['a_cal2', 'sub_caliper', 'Mitutoyo Digimatic Caliper 0–300 mm', 'b_ck', 'l_ck_qc', 'dp_qa', 'cc_mfg', 'u_lakshmi', 24_500, 820, 'v_mitutoyo', 'MIT-500-197-C2', 'st_inuse', { make: 'Mitutoyo', model: '500-197-30', range: '0–300 mm', least_count: '0.01 mm', accuracy_class: '±0.03 mm', calibration_mode: 'External' }],
    ['a_cal3', 'sub_caliper', 'Mitutoyo Vernier Caliper 0–200 mm', 'b_ck', 'l_ck_l1', 'dp_prod', 'cc_mfg', 'u_farhan', 6_900, 1400, 'v_mitutoyo', 'MIT-530-118-C3', 'st_inuse', { make: 'Mitutoyo', model: '530-118', range: '0–200 mm', least_count: '0.02 mm', calibration_mode: 'Internal' }],
    ['a_gau1', 'sub_gauge', 'Wika Pressure Gauge 0–16 bar (Compressor)', 'b_ck', 'l_ck_util', 'dp_maint', 'cc_mfg', 'u_pooja', 6_800, 1180, 'v_atlas', 'WIKA-232-16B-01', 'st_inuse', { make: 'Wika', model: '232.50', range: '0–16 bar', least_count: '0.2 bar', accuracy_class: 'Class 1.0', calibration_mode: 'External' }],
    ['a_gau2', 'sub_gauge', 'Wika Pressure Gauge 0–250 bar (Press)', 'b_ck', 'l_ck_l2', 'dp_prod', 'cc_mfg', 'u_farhan', 7_400, 1600, 'v_ramesh', 'WIKA-232-250B-02', 'st_calib', { make: 'Wika', model: '232.50', range: '0–250 bar', least_count: '5 bar', accuracy_class: 'Class 1.0', calibration_mode: 'External' }],
    ['a_mm1', 'sub_multimeter', 'Fluke 87V Industrial Multimeter', 'b_ck', 'l_ck_util', 'dp_maint', 'cc_mfg', 'u_farhan', 48_000, 950, 'v_ingram', 'FLK87V-39221877', 'st_inuse', { make: 'Fluke', model: '87V', range: '1000 V AC/DC, 10 A', least_count: '0.1 mV', accuracy_class: '±0.05%', calibration_mode: 'External' }],
    ['a_mm2', 'sub_multimeter', 'Fluke 117 Electrician Multimeter', 'b_bl', 'l_bl_lab2', 'dp_rnd', 'cc_rnd', 'u_kiran', 21_500, 600, 'v_ingram', 'FLK117-41022110', 'st_inuse', { make: 'Fluke', model: '117', range: '600 V', least_count: '0.1 mV', calibration_mode: 'External' }],
    ['a_cmm1', 'sub_cmm', 'Zeiss Contura CMM', 'b_ck', 'l_ck_qc', 'dp_qa', 'cc_mfg', 'u_lakshmi', 62_00_000, 880, 'v_zeiss', 'ZEISS-CON-71002', 'st_inuse', { make: 'Carl Zeiss', model: 'Contura 7/10/6', range: '700 × 1000 × 600 mm', least_count: '0.1 µm', accuracy_class: 'MPE_E 1.8 + L/300 µm', calibration_mode: 'External' }],
    ['a_car1', 'sub_car', 'Toyota Innova Crysta ZX', 'b_hq', 'l_hq_park', 'dp_admin', 'cc_corp', 'u_suresh', 24_60_000, 1000, 'v_toyota', 'MBJ11AK41P0047821', 'st_inuse', { make: 'Toyota', model: 'Innova Crysta', variant: '2.4 ZX 7-seater', fuel: 'Diesel', registration_number: 'MH12 TK 4521', chassis_number: 'MBJ11AK41P0047821', engine_number: '2GD-C112847', manufacturing_year: 2023, odometer_reading: 48_210, fastag_id: '34161FA820328E0400F1A2B3' }],
    ['a_car2', 'sub_car', 'Honda City VX', 'b_mu', 'l_mu_park', 'dp_sales', 'cc_sales', 'u_anil', 14_20_000, 720, 'v_toyota', 'MAKGN6650NN112298', 'st_inuse', { make: 'Honda', model: 'City', variant: 'VX CVT', fuel: 'Petrol', registration_number: 'MH02 FG 1199', chassis_number: 'MAKGN6650NN112298', manufacturing_year: 2024, odometer_reading: 31_540 }],
    ['a_truck1', 'sub_truck', 'Mahindra Bolero Pik-Up', 'b_ck', 'l_ck_yard', 'dp_prod', 'cc_mfg', 'u_farhan', 9_80_000, 1360, 'v_mahindra', 'MA1ZP2GHKN5A20981', 'st_inuse', { make: 'Mahindra', model: 'Bolero Pik-Up', variant: 'FB 1.7T', fuel: 'Diesel', registration_number: 'MH14 GU 7788', chassis_number: 'MA1ZP2GHKN5A20981', manufacturing_year: 2022, odometer_reading: 91_300 }],
    ['a_fork1', 'sub_forklift', 'Godrej GX 300 Diesel Forklift', 'b_ck', 'l_ck_store', 'dp_prod', 'cc_mfg', 'u_amit', 11_50_000, 1250, 'v_godrej', 'GDJ-GX300-221145', 'st_inuse', { make: 'Godrej', model: 'GX 300', capacity: '3 tonnes', fuel: 'Diesel', hour_meter: 6_210 }],
    ['a_ws1', 'sub_workstation', 'Featherlite 8-seater linear workstation', 'b_hq', 'l_hq_it', 'dp_it', 'cc_corp', undefined, 3_60_000, 1300, 'v_featherlite', 'FTL-WS8-HQ-01', 'st_inuse', { make: 'Featherlite', seats: 8, material: 'Laminate' }],
    ['a_ws2', 'sub_workstation', 'Featherlite 6-seater cluster', 'b_bl', 'l_bl_ws', 'dp_rnd', 'cc_rnd', undefined, 2_85_000, 400, 'v_featherlite', 'FTL-WS6-BL-01', 'st_inuse', { make: 'Featherlite', seats: 6, material: 'Laminate' }],
    ['a_chair1', 'sub_chair', 'Featherlite Optima chairs (set of 20)', 'b_hq', 'l_hq_it', 'dp_admin', 'cc_corp', undefined, 2_10_000, 1300, 'v_featherlite', 'FTL-OPT-20-HQ', 'st_inuse', { make: 'Featherlite', model: 'Optima HB', quantity_in_set: 20 }],
    ['a_ac1', 'sub_ac', 'Daikin 3T Cassette AC — Board room', 'b_hq', 'l_hq_conf', 'dp_admin', 'cc_corp', undefined, 1_42_000, 1150, 'v_bluestar', 'DKN-FCQ100-11872', 'st_inuse', { brand: 'Daikin', model: 'FCQ100KAVEA', tonnage: '3 T', type: 'Cassette', star_rating: 3 }],
    ['a_ac2', 'sub_ac', 'Daikin 2T Split AC — Server room', 'b_hq', 'l_hq_srv', 'dp_it', 'cc_corp', undefined, 78_000, 760, 'v_bluestar', 'DKN-FTKM60-55210', 'st_inuse', { brand: 'Daikin', model: 'FTKM60U', tonnage: '2 T', type: 'Split', star_rating: 5 }],
    ['a_ac3', 'sub_ac', 'Blue Star 1.5T Split AC — Quality lab', 'b_ck', 'l_ck_qc', 'dp_qa', 'cc_mfg', undefined, 52_000, 880, 'v_bluestar', 'BS-IC518-88123', 'st_repair', { brand: 'Blue Star', model: 'IC518DBTU', tonnage: '1.5 T', type: 'Split', star_rating: 3 }],
    ['a_proj1', 'sub_projector', 'Epson EB-2250U Projector', 'b_mu', 'l_mu_conf', 'dp_sales', 'cc_sales', undefined, 1_15_000, 880, 'v_ingram', 'EPS-2250U-X4T2', 'st_inuse', { brand: 'Epson', model: 'EB-2250U', lumens: 5000, lamp_hours: 1_840 }],
    ['a_proj2', 'sub_projector', 'BenQ MW560 Projector', 'b_hq', 'l_hq_conf', 'dp_admin', 'cc_corp', undefined, 42_000, 1600, 'v_ingram', 'BNQ-MW560-77A1', 'st_inuse', { brand: 'BenQ', model: 'MW560', lumens: 4000, lamp_hours: 3_920 }],
    ['a_pur1', 'sub_purifier', 'Aquaguard Commercial RO 50 LPH', 'b_ck', 'l_ck_office', 'dp_admin', 'cc_mfg', undefined, 68_000, 600, 'v_ramesh', 'EUR-COM50-2210', 'st_inuse', { brand: 'Eureka Forbes', model: 'Aquaguard Commercial 50', capacity: '50' }],
    ['a_ups1', 'sub_ups', 'APC Smart-UPS 20 kVA', 'b_hq', 'l_hq_srv', 'dp_it', 'cc_corp', 'u_rohit', 4_80_000, 760, 'v_schneider', 'APC-SRT20K-AS1122', 'st_inuse', { make: 'APC', model: 'Galaxy VS 20', rating: 20, battery_bank: '32 × 12V 42Ah', battery_replaced_on: d(-420) }],
    ['a_tr1', 'sub_transformer', 'Kirloskar 500 kVA Transformer', 'b_ck', 'l_ck_util', 'dp_maint', 'cc_mfg', 'u_pooja', 28_40_000, 1700, 'v_kirloskar', 'KEC-TR500-19922', 'st_inuse', { make: 'Kirloskar Electric', rating: 500, voltage_ratio: '22 kV / 433 V', oil_type: 'Mineral oil' }],
  ];
  const colors = ['#0E9384', '#3B6FB6', '#C98A1B', '#8E5BC7', '#C2557A', '#5E8C31'];
  const counters: Record<string, number> = {};
  const assets: Asset[] = rows.map(([id, sub, name, branch, loc, dept, cc, cust, cost, ago, vendor, serial, status, fields, extra], i) => {
    const s = SUBCATEGORIES.find((x) => x.id === sub)!;
    const cat = CATEGORIES.find((c) => c.id === s.categoryId)!;
    counters[cat.codePrefix] = (counters[cat.codePrefix] ?? 0) + 1;
    const pd = d(-ago);
    return {
      id, code: `${cat.codePrefix}-${String(counters[cat.codePrefix]).padStart(4, '0')}`, name, categoryId: cat.id, subcategoryId: sub, statusId: status, branchId: branch,
      locationId: loc, departmentId: dept, costCentreId: cc, custodianId: cust, serialNo: serial, purchaseDate: pd, putToUseDate: addDays(pd, cost > 10_00_000 ? 14 : 2),
      purchaseCost: cost, costBreakup: cost > 10_00_000 ? [{ component: 'base', amount: Math.round(cost * 0.9) }, { component: 'freight', amount: Math.round(cost * 0.02) }, { component: 'installation', amount: cost - Math.round(cost * 0.9) - Math.round(cost * 0.02) }] : undefined,
      vendorId: vendor, invoiceNo: `INV/${pd.slice(2, 4)}${pd.slice(5, 7)}/${1000 + i * 17}`, poNo: `ACME/PO/${fyOf(pd)}/${String(200 + i * 3).padStart(4, '0')}`, salvagePercent: 5,
      fields, tags: [], archived: false, photoColor: colors[i % colors.length], createdBy: 'u_meera', createdAt: `${pd}T12:00:00`, ...extra,
    };
  });
  assets.find((a) => a.id === 'a_lap8')!.notes = 'Reported stolen from client site in Thane; police complaint filed.';
  assets.find((a) => a.id === 'a_desk3')!.archived = false;
  assets.find((a) => a.id === 'a_ws1')!.tags = ['bulk-furniture'];
  assets.find((a) => a.id === 'a_cnc1')!.tags = ['critical', 'line-1'];
  assets.find((a) => a.id === 'a_cnc2')!.tags = ['critical', 'line-1'];
  assets.find((a) => a.id === 'a_dg1')!.tags = ['critical'];
  assets.find((a) => a.id === 'a_ups1')!.parentId = 'a_srv1';
  counters.REQ = 6; counters.TRF = 6; counters.ADD = 2;

  // ---------------- coverage ----------------
  const cov: Coverage[] = [];
  const C = (id: string, assetId: string, type: Coverage['type'], vendorId: string, number: string, start: number, end: number, cost?: number, extra: Partial<Coverage> = {}) =>
    cov.push({ id, assetId, type, vendorId, number, startDate: d(start), endDate: d(end), cost, createdAt: ts(start), createdBy: 'u_meera', ...extra });
  C('cv_lap1', 'a_lap1', 'warranty', 'v_dell', 'Dell ProSupport 3Y · 7H2KQ93', -410, 685);
  C('cv_lap2', 'a_lap2', 'warranty', 'v_dell', 'Dell ProSupport 3Y · 9KQ2M11', -12, 1083);
  C('cv_lap3', 'a_lap3', 'warranty', 'v_dell', 'Dell ProSupport Plus 3Y · 3PZ8C04', -980, 115);
  C('cv_lap4', 'a_lap4', 'warranty', 'v_hp', 'HP Care Pack 3Y · U22Q5E', -520, 575);
  C('cv_lap5', 'a_lap5', 'warranty', 'v_hp', 'HP Care Pack 3Y · U22Q5F', -520, 575);
  C('cv_lap6', 'a_lap6', 'warranty', 'v_dell', 'Dell ProSupport 3Y · 6TR4X22', -300, 795);
  C('cv_lap7', 'a_lap7', 'warranty', 'v_dell', 'Dell ProSupport 3Y · 2WQ7N55', -1110, -15);
  C('cv_lap10', 'a_lap10', 'warranty', 'v_dell', 'Dell ProSupport 3Y · 6TR4X29', -300, 795);
  C('cv_srv1w', 'a_srv1', 'warranty', 'v_dell', 'Dell ProSupport Mission Critical · J8K2L91', -760, 335);
  C('cv_srv2w', 'a_srv2', 'warranty', 'v_dell', 'Dell ProSupport 3Y · J8K2L94', -760, 335);
  C('cv_srv_ins', 'a_srv1', 'insurance', 'v_newindia', '11250046260400000089', -165, 200, 18_400, { policyType: 'Electronic equipment', sumInsured: 14_00_000 });
  C('cv_cnc1_ins', 'a_cnc1', 'insurance', 'v_icici', '4004/MBD/2026/118822', -340, 25, 62_500, { policyType: 'Machinery breakdown', sumInsured: 45_00_000 });
  C('cv_cnc1_amc', 'a_cnc1', 'amc', 'v_haas', 'HFO-AMC-2026-0441', -200, 165, 1_45_000, { visitsPerYear: 4 });
  C('cv_cnc2_ins', 'a_cnc2', 'insurance', 'v_icici', '4004/MBD/2026/118823', -340, 25, 41_800, { policyType: 'Machinery breakdown', sumInsured: 30_00_000 });
  C('cv_press_ins', 'a_press1', 'insurance', 'v_icici', '4004/MBD/2026/118824', -340, 25, 23_600, { policyType: 'Machinery breakdown', sumInsured: 16_00_000 });
  C('cv_comp_amc', 'a_comp1', 'amc', 'v_atlas', 'ACI-AIRPLAN-PUN-22871', -353, 12, 96_000, { visitsPerYear: 4 });
  C('cv_comp_ins', 'a_comp1', 'insurance', 'v_icici', '4004/MBD/2026/118825', -340, 25, 12_200, { policyType: 'Machinery breakdown', sumInsured: 8_50_000 });
  C('cv_dg1_amc', 'a_dg1', 'amc', 'v_kirloskar', 'KOEL-CSA-25-77812', -95, 270, 74_000, { visitsPerYear: 2 });
  C('cv_dg1_ins', 'a_dg1', 'insurance', 'v_icici', '4004/MBD/2026/118826', -340, 25, 18_900, { policyType: 'Machinery breakdown', sumInsured: 20_00_000 });
  C('cv_dg2_amc', 'a_dg2', 'amc', 'v_kirloskar', 'KOEL-CSA-25-55120', -95, 270, 52_000, { visitsPerYear: 2 });
  C('cv_cmm_w', 'a_cmm1', 'warranty', 'v_zeiss', 'ZEISS-WTY-2Y-71002', -880, -150);
  C('cv_cmm_amc', 'a_cmm1', 'amc', 'v_zeiss', 'ZEISS-SVC-2026-118', -150, 215, 3_20_000, { visitsPerYear: 2 });
  C('cv_car1_ins', 'a_car1', 'insurance', 'v_icici', '3001/2147/88412/00/000', -354, 11, 34_860, { policyType: 'Motor — private car', sumInsured: 16_50_000 });
  C('cv_car2_ins', 'a_car2', 'insurance', 'v_newindia', '11240031210100004521', -100, 265, 21_200, { policyType: 'Motor — private car', sumInsured: 11_20_000 });
  C('cv_truck_ins', 'a_truck1', 'insurance', 'v_newindia', '11240031210300001877', -370, -5, 18_750, { policyType: 'Motor — goods carrying', sumInsured: 5_90_000 });
  C('cv_fork_ins', 'a_fork1', 'insurance', 'v_icici', '4004/MBD/2026/118827', -340, 25, 9_800, { policyType: 'Machinery breakdown', sumInsured: 8_00_000 });
  C('cv_ac1_amc', 'a_ac1', 'amc', 'v_bluestar', 'BSL-CAMC-PUN-55210', -300, 65, 18_000, { visitsPerYear: 4 });
  C('cv_ac2_amc', 'a_ac2', 'amc', 'v_bluestar', 'BSL-CAMC-PUN-55211', -300, 65, 9_500, { visitsPerYear: 4 });
  C('cv_ac3_amc', 'a_ac3', 'amc', 'v_bluestar', 'BSL-CAMC-CHK-88123', -300, 65, 7_200, { visitsPerYear: 4 });
  C('cv_ups_amc', 'a_ups1', 'amc', 'v_schneider', 'SE-ADV-EXCH-2026-1188', -45, 320, 38_000, { visitsPerYear: 2 });
  C('cv_proj1_w', 'a_proj1', 'warranty', 'v_ingram', 'EPSON-3Y-X4T2', -880, 215);
  C('cv_tr_ins', 'a_tr1', 'insurance', 'v_icici', '4004/MBD/2026/118828', -340, 25, 14_300, { policyType: 'Machinery breakdown', sumInsured: 26_00_000 });
  // history: last year's motor policy for the Innova (superseded)
  cov.push({ id: 'cv_car1_old', assetId: 'a_car1', type: 'insurance', policyType: 'Motor — private car', vendorId: 'v_icici', number: '3001/2147/71208/00/000', startDate: d(-719), endDate: d(-355), cost: 37_210, sumInsured: 19_80_000, supersededById: 'cv_car1_ins', createdAt: ts(-719), createdBy: 'u_meera' });

  // ---------------- obligations ----------------
  const obl: Obligation[] = [];
  const O = (id: string, title: string, type: Obligation['type'], due: number, p: Partial<Obligation> = {}) =>
    obl.push({ id, title, type, dueDate: d(due), recurrence: 'none', autoRenew: false, reminders: ['rp_7d', 'rp_1d'], notifyIds: ['u_meera'], status: 'open', createdAt: ts(-60), createdBy: 'u_meera', ...p });
  for (const c of cov) {
    if (c.supersededById || c.type === 'warranty' && c.endDate < d(0)) continue;
    const a = assets.find((x) => x.id === c.assetId)!;
    const label = c.type === 'insurance' ? `${c.policyType} policy` : c.type === 'amc' ? 'AMC' : 'Warranty';
    const notify = a.branchId === 'b_ck' ? ['u_pooja', 'u_amit'] : a.categoryId === 'cat_it' ? ['u_rohit'] : ['u_meera'];
    O(`ob_${c.id}`, c.type === 'warranty' ? `Warranty expiry — ${a.name}` : `Renew ${lowerLabel(label)} — ${a.name}`, c.type === 'insurance' ? 'insurance_premium' : c.type === 'amc' ? 'amc_renewal' : 'warranty_expiry',
      Math.round((new Date(c.endDate).getTime() - new Date(d(0)).getTime()) / 86_400_000),
      { assetId: a.id, branchId: a.branchId, amount: c.type === 'warranty' ? undefined : c.cost, coverageId: c.id, notifyIds: notify, reminders: c.type === 'insurance' ? ['rp_30d', 'rp_15d', 'rp_7d'] : ['rp_30d', 'rp_7d'], contactId: c.vendorId === 'v_icici' ? 'c_ashwini' : c.vendorId === 'v_atlas' ? 'c_nikhil' : c.vendorId === 'v_kirloskar' ? 'c_santosh' : undefined });
  }
  O('ob_puc_car1', 'PUC certificate — Toyota Innova Crysta (MH12 TK 4521)', 'puc', 19, { assetId: 'a_car1', branchId: 'b_hq', amount: 150, recurrence: 'half_yearly', reminders: ['rp_3d', 'rp_1d'], contactId: 'c_imran' });
  O('ob_puc_truck', 'PUC certificate — Bolero Pik-Up (MH14 GU 7788)', 'puc', -3, { assetId: 'a_truck1', branchId: 'b_ck', amount: 150, recurrence: 'half_yearly', reminders: ['rp_3d', 'rp_1d'], notifyIds: ['u_amit', 'u_farhan'] });
  O('ob_fit_truck', 'Fitness certificate — Bolero Pik-Up', 'registration', 48, { assetId: 'a_truck1', branchId: 'b_ck', amount: 2_400, recurrence: 'yearly', reminders: ['rp_30d', 'rp_7d'], notifyIds: ['u_amit'] });
  O('ob_fastag', 'FASTag recharge — Innova', 'bill', 4, { assetId: 'a_car1', amount: 2_000, recurrence: 'monthly', reminders: ['rp_3d'] });
  O('ob_m365', 'Microsoft 365 Business Standard — 120 seats', 'subscription_renewal', 37, { amount: 11_04_000, recurrence: 'yearly', autoRenew: true, reminders: ['rp_30d', 'rp_5d'], notifyIds: ['u_rohit', 'u_rajesh'] });
  O('ob_tally', 'Tally Prime Gold licence renewal', 'subscription_renewal', 96, { amount: 72_000, recurrence: 'yearly', reminders: ['rp_30d', 'rp_5d'], notifyIds: ['u_rajesh'] });
  O('ob_domain', 'Domain renewal — acmeengg.in', 'subscription_renewal', 58, { amount: 1_150, recurrence: 'yearly', autoRenew: true, reminders: ['rp_30d', 'rp_5d'], notifyIds: ['u_rohit'] });
  O('ob_isp_hq', 'Leased line bill — Tata Communications (HQ)', 'bill', 6, { branchId: 'b_hq', amount: 38_500, recurrence: 'monthly', reminders: ['rp_3d', 'rp_1d'], notifyIds: ['u_rohit', 'u_rajesh'] });
  O('ob_ptax_hq', 'Property tax — Hinjewadi office (PMRDA)', 'tax', 126, { branchId: 'b_hq', amount: 4_86_000, recurrence: 'yearly', reminders: ['rp_30d', 'rp_7d'], notifyIds: ['u_rajesh', 'u_meera'] });
  O('ob_ptax_ck', 'Property tax — Chakan plant (MIDC)', 'tax', -9, { branchId: 'b_ck', amount: 3_12_000, recurrence: 'yearly', reminders: ['rp_30d', 'rp_7d'], notifyIds: ['u_rajesh', 'u_amit'] });
  O('ob_isp_hq_old', 'Leased line bill — Tata Communications (HQ)', 'bill', -24, { branchId: 'b_hq', amount: 38_500, recurrence: 'none', status: 'completed', completedAt: ts(-26), completedBy: 'u_rajesh' });
  O('ob_puc_car1_old', 'PUC certificate — Toyota Innova Crysta (MH12 TK 4521)', 'puc', -163, { assetId: 'a_car1', amount: 150, status: 'completed', completedAt: ts(-165), completedBy: 'u_meera' });
  O('ob_cancel', 'Zoom Pro subscription — 10 hosts', 'subscription_renewal', 15, { amount: 1_47_000, recurrence: 'yearly', status: 'cancelled', notifyIds: ['u_rohit'] });

  // ---------------- tasks ----------------
  const tasks: Task[] = [];
  const TK = (id: string, title: string, due: number, p: Partial<Task> = {}) => tasks.push({ id, title, dueDate: d(due), priority: 'medium', status: 'pending', recurrence: 'none', reminders: ['rp_1d'], createdAt: ts(-10), createdBy: 'u_meera', ...p });
  TK('t1', 'Collect 3 renewal quotes for Innova motor policy', 4, { assetId: 'a_car1', assigneeId: 'u_meera', priority: 'high', dueTime: '17:00', description: 'Current insurer ICICI Lombard; compare with New India and Tata AIG. Include zero-dep and RSA.' });
  TK('t2', 'Book compressor AMC renewal visit with Atlas Copco', 6, { assetId: 'a_comp1', assigneeId: 'u_pooja', priority: 'high', status: 'in_progress', createdBy: 'u_amit' });
  TK('t3', 'Replace UPS battery bank (32 × 12V)', 21, { assetId: 'a_ups1', assigneeId: 'u_rohit', priority: 'medium', description: 'Battery health 71% at last check. Get quote from Schneider.' });
  TK('t4', 'Renew PUC for Bolero Pik-Up', -2, { assetId: 'a_truck1', assigneeId: 'u_farhan', priority: 'high', createdBy: 'u_amit' });
  TK('t5', 'Send gauge PG-250 to Precision Calibration Labs', -1, { assetId: 'a_gau2', assigneeId: 'u_lakshmi', priority: 'high', status: 'in_progress', createdBy: 'u_pooja' });
  TK('t6', 'Re-image laptop and update BIOS before re-issue', 2, { assetId: 'a_lap9', assigneeId: 'u_rohit', createdBy: 'u_rohit' });
  TK('t7', 'Follow up insurance claim for stolen laptop', 3, { assetId: 'a_lap8', assigneeId: 'u_anil', priority: 'high', description: 'FIR no. 0712/2026, Kapurbawdi police station. Insurer asked for original invoice copy.' });
  TK('t8', 'Weekly DG set no-load test run', 1, { assetId: 'a_dg1', assigneeId: 'u_farhan', recurrence: 'monthly', dueTime: '08:30', createdBy: 'u_pooja' });
  TK('t9', 'Upload fire NOC renewal application acknowledgement', 9, { assigneeId: 'u_meera', priority: 'medium' });
  TK('t10', 'Quarterly review of IT asset register with Finance', 12, { assigneeId: 'u_rohit', priority: 'low', recurrence: 'quarterly', createdBy: 'u_rajesh' });
  TK('t11', 'Service AC in quality lab — cooling issue', -4, { assetId: 'a_ac3', assigneeId: 'u_pooja', priority: 'high', createdBy: 'u_lakshmi' });
  TK('t12', 'Verify new laptop custody acknowledgement', 1, { assetId: 'a_lap2', assigneeId: 'u_sneha', createdBy: 'u_rohit' });
  TK('t13', 'Lubricate press guide rails', -30, { assetId: 'a_press1', assigneeId: 'u_farhan', status: 'done', completedAt: ts(-30), completedBy: 'u_farhan', createdBy: 'u_pooja' });
  TK('t14', 'Update server firmware (iDRAC + BIOS)', -12, { assetId: 'a_srv1', assigneeId: 'u_rohit', status: 'done', completedAt: ts(-11), completedBy: 'u_rohit', createdBy: 'u_rohit' });

  // ---------------- maintenance ----------------
  const schedules: MaintenanceSchedule[] = [
    { id: 'ms1', assetId: 'a_cnc1', title: 'Monthly preventive maintenance (spindle, way lube, coolant)', kind: 'preventive', basis: 'date', intervalDays: 30, nextDue: d(6), vendorId: 'v_haas', assigneeId: 'u_pooja', isActive: true },
    { id: 'ms2', assetId: 'a_cnc2', title: 'Monthly preventive maintenance', kind: 'preventive', basis: 'date', intervalDays: 30, nextDue: d(-2), vendorId: 'v_haas', assigneeId: 'u_pooja', isActive: true },
    { id: 'ms3', assetId: 'a_comp1', title: 'Quarterly service — filters & oil (AIRPlan)', kind: 'preventive', basis: 'date', intervalDays: 90, nextDue: d(9), vendorId: 'v_atlas', assigneeId: 'u_pooja', isActive: true },
    { id: 'ms4', assetId: 'a_dg1', title: 'Half-yearly service — oil, filters, load test', kind: 'preventive', basis: 'date', intervalDays: 182, nextDue: d(48), vendorId: 'v_kirloskar', assigneeId: 'u_pooja', isActive: true },
    { id: 'ms5', assetId: 'a_dg2', title: 'Half-yearly service', kind: 'preventive', basis: 'date', intervalDays: 182, nextDue: d(77), vendorId: 'v_kirloskar', assigneeId: 'u_meera', isActive: true },
    { id: 'ms6', assetId: 'a_fork1', title: 'Monthly forklift inspection', kind: 'inspection', basis: 'date', intervalDays: 30, nextDue: d(3), assigneeId: 'u_farhan', isActive: true },
    { id: 'ms7', assetId: 'a_ac1', title: 'Quarterly AC service (CAMC)', kind: 'cleaning', basis: 'date', intervalDays: 90, nextDue: d(14), vendorId: 'v_bluestar', isActive: true },
    { id: 'ms8', assetId: 'a_ups1', title: 'Battery health check', kind: 'inspection', basis: 'date', intervalDays: 90, nextDue: d(27), vendorId: 'v_schneider', assigneeId: 'u_rohit', isActive: true },
    { id: 'ms9', assetId: 'a_car1', title: 'Periodic service every 10,000 km', kind: 'preventive', basis: 'meter', meterInterval: 10_000, meterUnit: 'km', nextDue: d(35), vendorId: 'v_toyota', assigneeId: 'u_meera', isActive: true },
    { id: 'ms10', assetId: 'a_tr1', title: 'Annual transformer oil BDV test', kind: 'inspection', basis: 'date', intervalDays: 365, nextDue: d(122), vendorId: 'v_ramesh', assigneeId: 'u_pooja', isActive: true },
  ];
  const services: ServiceLog[] = [];
  const S = (id: string, assetId: string, ago: number, type: ServiceLog['type'], vendorId: string | undefined, work: string, cost: number, extra: Partial<ServiceLog> = {}) =>
    services.push({ id, assetId, date: d(-ago), type, vendorId, workDone: work, cost, createdBy: 'u_pooja', ...extra });
  S('sv1', 'a_cnc1', 24, 'preventive', 'v_haas', 'Monthly PM — spindle warm-up check, way lube refill, coolant concentration', 0, { scheduleId: 'ms1', reading: '9,380 hrs' });
  S('sv2', 'a_cnc1', 118, 'breakdown', 'v_haas', 'Replaced spindle drawbar spring; alarm 9902 cleared', 86_400, { downtimeHours: 18, reading: '8,960 hrs' });
  S('sv3', 'a_cnc2', 32, 'preventive', 'v_haas', 'Monthly PM — chuck lubrication, hydraulic oil level', 0, { scheduleId: 'ms2' });
  S('sv4', 'a_comp1', 81, 'preventive', 'v_atlas', 'AIRPlan quarterly service — air & oil filter, oil separator', 28_600, { scheduleId: 'ms3', reading: '13,980 hrs' });
  S('sv5', 'a_comp1', 260, 'breakdown', 'v_atlas', 'Replaced drain valve and solenoid; high temperature trip resolved', 19_850, { downtimeHours: 6 });
  S('sv6', 'a_dg1', 134, 'preventive', 'v_kirloskar', 'Half-yearly service: engine oil, fuel & air filters, load bank test 75%', 32_400, { scheduleId: 'ms4', reading: '2,240 hrs' });
  S('sv7', 'a_dg2', 105, 'preventive', 'v_kirloskar', 'Half-yearly service: oil & filters', 21_800, { scheduleId: 'ms5' });
  S('sv8', 'a_fork1', 27, 'inspection', undefined, 'Brakes, forks, chain and mast inspection — OK', 0, { scheduleId: 'ms6', performedBy: 'Farhan Shaikh', reading: '6,180 hrs' });
  S('sv9', 'a_fork1', 190, 'breakdown', 'v_godrej', 'Hydraulic hose replaced; lift cylinder seal kit', 14_250, { downtimeHours: 9 });
  S('sv10', 'a_ac1', 76, 'preventive', 'v_bluestar', 'Quarterly service — filter cleaning, gas pressure check', 0, { scheduleId: 'ms7' });
  S('sv11', 'a_ac3', 6, 'breakdown', 'v_bluestar', 'Low cooling — gas leak found at flare joint; awaiting part', 0, { downtimeHours: 72, performedBy: 'Ravi Shetty' });
  S('sv12', 'a_car1', 85, 'preventive', 'v_toyota', '40,000 km periodic service; wiper blades and cabin filter replaced', 14_860, { reading: '40,212 km' });
  S('sv13', 'a_car1', 255, 'preventive', 'v_toyota', '30,000 km periodic service; brake pads', 11_420, { reading: '30,780 km' });
  S('sv14', 'a_truck1', 60, 'breakdown', 'v_mahindra', 'Clutch plate and pressure plate replaced', 18_900, { downtimeHours: 30, reading: '89,840 km' });
  S('sv15', 'a_ups1', 63, 'inspection', 'v_schneider', 'Battery health test — 71% capacity; recommend replacement within 6 months', 0, { scheduleId: 'ms8' });
  S('sv16', 'a_lap7', 9, 'breakdown', 'v_dell', 'Motherboard fault — no power. Warranty expired; repair quote ₹18,500', 0, { performedBy: 'Dell service centre, Shivajinagar' });
  S('sv17', 'a_tr1', 243, 'inspection', 'v_ramesh', 'Oil BDV test 62 kV — within limits; silica gel replaced', 6_500, { scheduleId: 'ms10' });
  S('sv18', 'a_press1', 45, 'preventive', 'v_ramesh', 'Hydraulic oil top-up, pressure relief valve check', 4_200);

  const calibrations: CalibrationRecord[] = [
    { id: 'cb1', assetId: 'a_cal1', calibratedOn: d(-300), nextDue: d(65), agencyId: 'v_calib', performedBy: 'external', certificateNo: 'PCL/25/CAL/11871', standardRef: 'NABL CC-2241 · IS 3651', result: 'pass', createdBy: 'u_lakshmi' },
    { id: 'cb2', assetId: 'a_cal2', calibratedOn: d(-372), nextDue: d(-7), agencyId: 'v_calib', performedBy: 'external', certificateNo: 'PCL/24/CAL/10422', standardRef: 'NABL CC-2241 · IS 3651', result: 'pass', createdBy: 'u_lakshmi' },
    { id: 'cb3', assetId: 'a_cal3', calibratedOn: d(-180), nextDue: d(185), performedBy: 'internal', certificateNo: 'ACME/QC/INT/0442', standardRef: 'Slip gauge set SG-01', result: 'adjusted', remarks: 'Zero error corrected', createdBy: 'u_lakshmi' },
    { id: 'cb4', assetId: 'a_gau1', calibratedOn: d(-172), nextDue: d(8), agencyId: 'v_calib', performedBy: 'external', certificateNo: 'PCL/25/PG/3310', standardRef: 'Dead weight tester DWT-2', result: 'pass', createdBy: 'u_pooja' },
    { id: 'cb5', assetId: 'a_gau2', calibratedOn: d(-200), nextDue: d(-18), agencyId: 'v_calib', performedBy: 'external', certificateNo: 'PCL/25/PG/2981', standardRef: 'Dead weight tester DWT-2', result: 'pass', createdBy: 'u_pooja' },
    { id: 'cb6', assetId: 'a_mm1', calibratedOn: d(-240), nextDue: d(125), agencyId: 'v_calib', performedBy: 'external', certificateNo: 'PCL/25/EL/7710', standardRef: 'Fluke 5522A calibrator', result: 'pass', createdBy: 'u_pooja' },
    { id: 'cb7', assetId: 'a_mm2', calibratedOn: d(-330), nextDue: d(35), agencyId: 'v_calib', performedBy: 'external', certificateNo: 'PCL/24/EL/6655', result: 'pass', createdBy: 'u_kiran' },
    { id: 'cb8', assetId: 'a_cmm1', calibratedOn: d(-150), nextDue: d(215), agencyId: 'v_zeiss', performedBy: 'external', certificateNo: 'ZEISS/IN/ISO10360/2026/118', standardRef: 'ISO 10360-2', result: 'pass', createdBy: 'u_lakshmi' },
  ];

  // ---------------- expenses ----------------
  const expenses: Expense[] = services.filter((s) => s.cost > 0).map((s) => ({ id: `ex_${s.id}`, assetId: s.assetId, date: s.date, type: s.type === 'breakdown' ? 'repair' : 'service', amount: s.cost, vendorId: s.vendorId, reference: `SRV:${s.id}`, createdBy: 'u_pooja' }));
  const E = (id: string, assetId: string, ago: number, type: Expense['type'], amount: number, notes?: string, vendorId?: string) => expenses.push({ id, assetId, date: d(-ago), type, amount, notes, vendorId, createdBy: 'u_meera' });
  E('ex1', 'a_car1', 354, 'insurance', 34_860, 'Motor policy 2025–26', 'v_icici');
  E('ex2', 'a_car1', 20, 'fuel', 6_420, 'Diesel — Oct', undefined); E('ex3', 'a_car1', 50, 'fuel', 7_150, 'Diesel — Sep');
  E('ex4', 'a_truck1', 15, 'fuel', 9_800, 'Diesel — Nov'); E('ex5', 'a_truck1', 45, 'fuel', 10_250, 'Diesel — Oct');
  E('ex6', 'a_comp1', 353, 'amc', 96_000, 'AIRPlan AMC 2025–26', 'v_atlas');
  E('ex7', 'a_cnc1', 200, 'amc', 1_45_000, 'Haas AMC', 'v_haas'); E('ex8', 'a_cnc1', 70, 'spares', 38_500, 'Tool holders BT40 ×10', 'v_haas');
  E('ex9', 'a_cal2', 372, 'calibration', 1_800, 'External calibration', 'v_calib'); E('ex10', 'a_cmm1', 150, 'calibration', 42_000, 'ISO 10360 verification', 'v_zeiss');
  E('ex11', 'a_dg1', 30, 'fuel', 22_400, 'HSD for power cuts — Oct');

  // ---------------- documents ----------------
  const docs: Doc[] = [];
  let dn = 0;
  const D = (ownerType: Doc['ownerType'], ownerId: string, title: string, category: string, ago: number, extra: Partial<Doc> = {}, file?: string) => {
    dn++;
    docs.push({
      id: `doc_${dn}`, title, category, ownerType, ownerId, tags: [], createdAt: ts(-ago), createdBy: 'u_meera', ...extra,
      versions: [{ version: 1, fileName: file ?? `${title.replace(/[^\w]+/g, '_').slice(0, 40)}.pdf`, size: 180_000 + dn * 13_337, uploadedAt: ts(-ago), uploadedBy: 'u_meera' }],
    });
  };
  for (const a of assets.filter((x) => !['a_lap8', 'a_ws1', 'a_chair1', 'a_pur1', 'a_ac3'].includes(x.id))) {
    D('asset', a.id, `Purchase invoice ${a.invoiceNo}`, 'Purchase invoice', Math.round((Date.now() - new Date(a.purchaseDate!).getTime()) / 86_400_000), { number: a.invoiceNo, issuer: vendors.find((v) => v.id === a.vendorId)?.name, issueDate: a.purchaseDate });
  }
  for (const c of cov.filter((x) => x.type === 'insurance' && !x.supersededById)) D('asset', c.assetId, `${c.policyType} policy ${c.number}`, 'Insurance policy', 300, { number: c.number, issuer: vendors.find((v) => v.id === c.vendorId)?.name, issueDate: c.startDate, expiryDate: c.endDate });
  for (const c of cov.filter((x) => x.type === 'amc')) D('asset', c.assetId, `AMC contract ${c.number}`, 'AMC contract', 200, { number: c.number, issuer: vendors.find((v) => v.id === c.vendorId)?.name, issueDate: c.startDate, expiryDate: c.endDate });
  for (const cb of calibrations) D('asset', cb.assetId, `Calibration certificate ${cb.certificateNo}`, 'Calibration certificate', Math.round((Date.now() - new Date(cb.calibratedOn).getTime()) / 86_400_000), { number: cb.certificateNo, issueDate: cb.calibratedOn, expiryDate: cb.nextDue, issuer: cb.performedBy === 'internal' ? 'Acme QC lab' : vendors.find((v) => v.id === cb.agencyId)?.name });
  D('asset', 'a_car1', 'Registration certificate MH12 TK 4521', 'Registration (RC)', 990, { number: 'MH12TK4521', issuer: 'RTO Pune', issueDate: d(-990) });
  D('asset', 'a_car1', 'PUC certificate', 'PUC certificate', 163, { number: 'PUC/MH12/558812', issueDate: d(-163), expiryDate: d(19) });
  D('asset', 'a_truck1', 'Registration certificate MH14 GU 7788', 'Registration (RC)', 1350, { number: 'MH14GU7788', issuer: 'RTO Pimpri-Chinchwad' });
  D('asset', 'a_cnc1', 'Haas VF-2 operator manual', 'Manual', 1290, { tags: ['manual'] });
  D('asset', 'a_lap2', 'Custody acknowledgement — Sneha Patil', 'Custody acknowledgement', 12, {}, 'Acknowledgement_Sneha_Patil.pdf');
  D('vendor', 'v_calib', 'NABL accreditation certificate CC-2241', 'Licence / NOC', 400, { number: 'CC-2241', expiryDate: d(410), issuer: 'NABL' });
  D('branch', 'b_ck', 'Factory licence — Chakan plant', 'Licence / NOC', 600, { number: 'MH/PUN/FL/2022/1187', issuer: 'DISH, Maharashtra', expiryDate: d(130) });
  D('branch', 'b_hq', 'Lease deed — Hinjewadi office', 'Other', 1500, { number: 'LD/2021/HJ/0442', issuer: 'Registrar, Mulshi', expiryDate: d(1400) });
  D('compliance', 'cp_fire_ck', 'Fire NOC — Chakan plant', 'Licence / NOC', 340, { number: 'PMRDA/FIRE/NOC/2025/7712', issuer: 'PMRDA Fire Brigade', expiryDate: d(25) });
  D('compliance', 'cp_lift_hq', 'Lift inspection certificate — Tower A', 'Inspection report', 300, { number: 'LIFT/PUN/HJ/2025/0091', issuer: 'Electrical Inspector, PWD', expiryDate: d(65) });
  D('user', 'u_sneha', 'Laptop handover form — Sneha Patil', 'Custody acknowledgement', 12);
  docs.find((x) => x.title.startsWith('Haas VF-2 operator manual'))!.versions.push({ version: 2, fileName: 'Haas_VF2_operator_manual_rev2026.pdf', size: 4_820_000, uploadedAt: ts(-60), uploadedBy: 'u_pooja' });
  docs[0].starred = true;

  const shareLinks: ShareLink[] = [
    { id: 'sl1', docId: docs.find((x) => x.title.startsWith('Motor — private car policy 3001'))?.id ?? docs[0].id, token: 'k7Q2pX9a', sharedWith: 'Ashwini Deshpande (ICICI Lombard)', allowDownload: true, expiresAt: d(6), createdAt: ts(-1), createdBy: 'u_meera', revoked: false },
    { id: 'sl2', docId: docs[0].id, token: 'm3Z8wQ1c', sharedWith: 'Statutory auditor — S R Batliboi', allowDownload: false, expiresAt: d(-2), createdAt: ts(-9), createdBy: 'u_rajesh', revoked: false },
  ];

  const compliance: ComplianceItem[] = [
    { id: 'cp_fire_ck', licenceType: 'Fire NOC', authority: 'PMRDA Fire Brigade', number: 'PMRDA/FIRE/NOC/2025/7712', branchId: 'b_ck', issueDate: d(-340), expiryDate: d(25), renewalCycle: 'yearly', ownerId: 'u_amit' },
    { id: 'cp_factory', licenceType: 'Factory licence', authority: 'DISH, Maharashtra', number: 'MH/PUN/FL/2022/1187', branchId: 'b_ck', issueDate: d(-600), expiryDate: d(130), renewalCycle: '3_years', ownerId: 'u_amit' },
    { id: 'cp_mpcb', licenceType: 'Consent to operate (MPCB)', authority: 'Maharashtra Pollution Control Board', number: 'MPCB/CTO/PUN/2024/0559', branchId: 'b_ck', issueDate: d(-700), expiryDate: d(395), renewalCycle: '5_years', ownerId: 'u_pooja' },
    { id: 'cp_lift_hq', licenceType: 'Lift inspection', authority: 'Electrical Inspector, PWD', number: 'LIFT/PUN/HJ/2025/0091', branchId: 'b_hq', issueDate: d(-300), expiryDate: d(65), renewalCycle: 'yearly', ownerId: 'u_meera' },
    { id: 'cp_shop_mu', licenceType: 'Shop & Establishment registration', authority: 'MCGM', number: '890112233/K-East/COMMERCIAL II', branchId: 'b_mu', issueDate: d(-900), expiryDate: d(-12), renewalCycle: '5_years', ownerId: 'u_anil' },
    { id: 'cp_dg_ck', licenceType: 'DG set approval (CEIG)', authority: 'Chief Electrical Inspector to Govt.', number: 'CEIG/PUN/DG/2021/3341', branchId: 'b_ck', assetId: 'a_dg1', issueDate: d(-1400), expiryDate: d(-1400 + 365 * 5), renewalCycle: '5_years', ownerId: 'u_pooja' },
  ];
  for (const c of compliance) {
    O(`ob_${c.id}`, `Renew ${c.licenceType} — ${branches.find((b) => b.id === c.branchId)?.name}`, 'licence', Math.round((new Date(c.expiryDate).getTime() - new Date(d(0)).getTime()) / 86_400_000), { branchId: c.branchId, assetId: c.assetId, complianceId: c.id, reminders: ['rp_30d', 'rp_15d'], notifyIds: [c.ownerId ?? 'u_meera'] });
  }

  const assetContacts: AssetContact[] = [
    { id: 'm1', assetId: 'a_car1', contactId: 'c_imran', purpose: 'Service & repair' }, { id: 'm2', assetId: 'a_car1', contactId: 'c_ashwini', purpose: 'Insurance renewal & claims' },
    { id: 'm3', assetId: 'a_comp1', contactId: 'c_nikhil', purpose: 'AMC & breakdown service' }, { id: 'm4', assetId: 'a_dg1', contactId: 'c_santosh', purpose: 'AMC service' },
    { id: 'm5', assetId: 'a_dg2', contactId: 'c_santosh', purpose: 'AMC service' }, { id: 'm6', assetId: 'a_cnc1', contactId: 'c_harish', purpose: 'Breakdown & PM' },
    { id: 'm7', assetId: 'a_cnc2', contactId: 'c_harish', purpose: 'Breakdown & PM' }, { id: 'm8', assetId: 'a_ac1', contactId: 'c_ravi', purpose: 'CAMC service' },
    { id: 'm9', assetId: 'a_ac3', contactId: 'c_ravi', purpose: 'CAMC service' }, { id: 'm10', assetId: 'a_cal2', contactId: 'c_manoj', purpose: 'Calibration' },
    { id: 'm11', assetId: 'a_gau2', contactId: 'c_manoj', purpose: 'Calibration' }, { id: 'm12', assetId: 'a_tr1', contactId: 'c_ramesh', purpose: 'Electrical maintenance' },
    { id: 'm13', assetId: 'a_lap1', contactId: 'c_prakash', purpose: 'Warranty & replacements' }, { id: 'm14', assetId: 'a_truck1', contactId: 'c_sunita', purpose: 'Insurance renewal' },
  ];

  const checkouts: Checkout[] = [
    { id: 'co1', assetId: 'a_proj1', userId: 'u_anil', outAt: ts(-6), expectedReturn: d(-1), notes: 'Client presentation at Tata Motors, Pimpri', status: 'out' },
    { id: 'co2', assetId: 'a_mm1', userId: 'u_farhan', outAt: ts(-1), expectedReturn: d(2), notes: 'Panel troubleshooting at Line 2', status: 'out' },
    { id: 'co3', assetId: 'a_lap9', userId: 'u_neha', outAt: ts(-40), expectedReturn: d(-33), inAt: ts(-33), condition: 'good', notes: 'Loaner during laptop repair', status: 'returned' },
    { id: 'co4', assetId: 'a_proj2', userId: 'u_rajesh', outAt: ts(-20), expectedReturn: d(-19), inAt: ts(-19), condition: 'good', status: 'returned' },
  ];

  const transfers: Transfer[] = [
    { id: 'tr1', no: 'TRF-0001', assetId: 'a_lap6', fromBranchId: 'b_hq', toBranchId: 'b_bl', fromLocationId: 'l_hq_store', toLocationId: 'l_bl_ws', toDepartmentId: 'dp_rnd', toCustodianId: 'u_neha', scope: 'inter_unit', source: 'manual', date: d(-295), reason: 'New hire at Bengaluru R&D', status: 'completed', createdAt: ts(-296), createdBy: 'u_rohit' },
    { id: 'tr2', no: 'TRF-0002', assetId: 'a_mm2', fromBranchId: 'b_ck', toBranchId: 'b_bl', fromLocationId: 'l_ck_util', toLocationId: 'l_bl_lab2', scope: 'inter_unit', source: 'manual', date: d(-210), reason: 'Prototype testing at R&D', status: 'completed', createdAt: ts(-212), createdBy: 'u_pooja' },
    { id: 'tr3', no: 'TRF-0003', assetId: 'a_cal3', fromBranchId: 'b_ck', toBranchId: 'b_ck', fromLocationId: 'l_ck_qc', toLocationId: 'l_ck_l1', toCustodianId: 'u_farhan', scope: 'intra_unit', source: 'manual', date: d(-120), reason: 'Moved to Line 1 for in-process checks', status: 'completed', createdAt: ts(-120), createdBy: 'u_lakshmi' },
    { id: 'tr4', no: 'TRF-0004', assetId: 'a_lap2', fromBranchId: 'b_hq', toBranchId: 'b_hq', fromLocationId: 'l_hq_store', toLocationId: 'l_hq_it', toCustodianId: 'u_sneha', scope: 'intra_unit', source: 'assignment', date: d(-10), reason: 'Issued to new joiner', status: 'completed', createdAt: ts(-10), createdBy: 'u_rohit' },
    { id: 'tr5', no: 'TRF-0005', assetId: 'a_proj2', fromBranchId: 'b_mu', toBranchId: 'b_hq', fromLocationId: 'l_mu_conf', toLocationId: 'l_hq_conf', scope: 'inter_unit', source: 'audit', date: d(-400), reason: 'Found at HQ during annual audit', status: 'completed', createdAt: ts(-400), createdBy: 'u_vikram' },
    { id: 'tr6', no: 'TRF-0006', assetId: 'a_cal1', fromBranchId: 'b_ck', toBranchId: 'b_bl', fromLocationId: 'l_ck_qc', toLocationId: 'l_bl_lab1', toCustodianId: 'u_kiran', scope: 'inter_unit', source: 'manual', date: d(3), reason: 'Needed for fixture validation at R&D for 2 months', requestId: 'req2', status: 'pending', createdAt: ts(-1), createdBy: 'u_kiran' },
  ];

  const acks: Acknowledgement[] = [
    { id: 'k1', assetId: 'a_lap2', userId: 'u_sneha', status: 'pending', createdAt: ts(-11) },
    { id: 'k2', assetId: 'a_cal3', userId: 'u_farhan', status: 'pending', createdAt: ts(-120) },
    { id: 'k3', assetId: 'a_lap6', userId: 'u_neha', status: 'accepted', respondedAt: ts(-294), remarks: 'Received with charger and bag', createdAt: ts(-295) },
    { id: 'k4', assetId: 'a_lap1', userId: 'u_rohit', status: 'accepted', respondedAt: ts(-405), createdAt: ts(-409) },
    { id: 'k5', assetId: 'a_desk2', userId: 'u_lakshmi', status: 'accepted', respondedAt: ts(-630), createdAt: ts(-635) },
  ];

  const workflows: Workflow[] = [
    { id: 'wf_tr', name: 'Inter-unit transfer', requestType: 'transfer', levels: [{ level: 1, approverType: 'branch_manager' }, { level: 2, approverType: 'role', approverId: 'admin' }], priority: 1, isActive: true },
    { id: 'wf_disp', name: 'Disposal / write-off', requestType: 'disposal', levels: [{ level: 1, approverType: 'role', approverId: 'finance' }, { level: 2, approverType: 'role', approverId: 'owner' }], priority: 1, isActive: true },
    { id: 'wf_req_small', name: 'Asset request up to ₹1 lakh', requestType: 'asset_request', minValue: 0, maxValue: 1_00_000, levels: [{ level: 1, approverType: 'department_head' }], priority: 1, isActive: true },
    { id: 'wf_req_big', name: 'Asset request above ₹1 lakh', requestType: 'asset_request', minValue: 1_00_001, levels: [{ level: 1, approverType: 'department_head' }, { level: 2, approverType: 'role', approverId: 'finance' }, { level: 3, approverType: 'role', approverId: 'owner' }], priority: 2, isActive: true },
    { id: 'wf_repair', name: 'Repair above warranty', requestType: 'repair', levels: [{ level: 1, approverType: 'role', approverId: 'admin' }], priority: 1, isActive: true },
    { id: 'wf_status', name: 'Status change (lost / sold)', requestType: 'status_change', levels: [{ level: 1, approverType: 'role', approverId: 'admin' }], priority: 1, isActive: true },
    { id: 'wf_add', name: 'Capital addition', requestType: 'addition', levels: [{ level: 1, approverType: 'role', approverId: 'finance' }], priority: 1, isActive: true },
  ];

  const R = (id: string, no: number, p: Omit<Request, 'id' | 'no' | 'actions' | 'createdAt'> & { ago: number; acts?: Request['actions'] }): Request => ({
    id, no: `REQ-${String(no).padStart(4, '0')}`, ...p, createdAt: ts(-p.ago),
    actions: [{ level: 0, approverId: p.requestedBy, action: 'submitted', at: ts(-p.ago) }, ...(p.acts ?? [])],
  });
  const requests: Request[] = [
    R('req1', 1, { type: 'asset_request', title: 'Second monitor (27″) for development work', requestedBy: 'u_sneha', categoryId: 'cat_it', quantity: 1, estimatedValue: 24_000, justification: 'Dual-screen setup for debugging and code review.', neededBy: d(10), workflowId: 'wf_req_small', currentLevel: 1, status: 'pending', ago: 2 }),
    R('req2', 2, { type: 'transfer', title: 'Transfer 1 asset to Bengaluru R&D Centre', requestedBy: 'u_kiran', assetId: 'a_cal1', estimatedValue: 12_800, justification: 'Needed for fixture validation at R&D for 2 months', workflowId: 'wf_tr', currentLevel: 1, status: 'pending', payload: { transferIds: 'tr6' }, ago: 1 }),
    R('req3', 3, { type: 'disposal', title: 'Dispose HP ProDesk 400 G6 (end of life)', requestedBy: 'u_amit', assetId: 'a_desk3', estimatedValue: 48_000, justification: 'Motherboard failure, 6 years old, beyond economical repair.', workflowId: 'wf_disp', currentLevel: 2, status: 'approved', payload: { statusId: 'st_disposed', reason: 'End of life' }, ago: 40,
      acts: [{ level: 1, approverId: 'u_rajesh', action: 'approved', comments: 'NBV nil. OK to scrap via e-waste vendor.', at: ts(-38) }, { level: 2, approverId: 'u_suresh', action: 'approved', at: ts(-37) }] }),
    R('req4', 4, { type: 'repair', title: 'Motherboard replacement — Dell Latitude 5430', requestedBy: 'u_rohit', assetId: 'a_lap7', estimatedValue: 18_500, justification: 'Out of warranty. Repair cheaper than replacement.', workflowId: 'wf_repair', currentLevel: 1, status: 'pending', ago: 8 }),
    R('req5', 5, { type: 'asset_request', title: 'Portable CMM arm for incoming inspection', requestedBy: 'u_lakshmi', categoryId: 'cat_lab', quantity: 1, estimatedValue: 18_50_000, justification: 'Incoming inspection backlog of 3 days; supplier PPAP needs 100% check of castings.', neededBy: d(45), workflowId: 'wf_req_big', currentLevel: 2, status: 'pending', ago: 6,
      acts: [{ level: 1, approverId: 'u_pooja', action: 'approved', comments: 'Justified — backlog confirmed.', at: ts(-5) }] }),
    R('req6', 6, { type: 'addition', title: 'CNC 4th-axis rotary table — Haas VF-2', requestedBy: 'u_amit', assetId: 'a_cnc1', estimatedValue: 2_80_000, justification: 'Enables 4-side machining in one setup; cuts cycle time by 35%.', workflowId: 'wf_add', currentLevel: 1, status: 'pending', payload: { putToUseDate: d(7), invoiceNo: 'HFO/INV/2627/0912' }, ago: 3 }),
    R('req7', 7, { type: 'asset_request', title: 'Replacement laptop for sales executive', requestedBy: 'u_anil', categoryId: 'cat_it', quantity: 1, estimatedValue: 68_000, justification: 'Replacement for stolen HP ProBook.', workflowId: 'wf_req_small', currentLevel: 1, status: 'rejected', ago: 20,
      acts: [{ level: 1, approverId: 'u_anil', action: 'rejected', comments: 'Re-issue the spare Latitude 5440 from HQ store instead.', at: ts(-19) }] }),
  ];
  requests.find((r) => r.id === 'req7')!.actions[1].approverId = 'u_rohit';
  counters.REQ = 7;

  const items: ItemMaster[] = [
    { id: 'im1', itemCode: 'SKU-IT-LT-5440', name: 'Dell Latitude 5440 (i7/16/512)', categoryId: 'cat_it', subcategoryId: 'sub_laptop', make: 'Dell', model: 'Latitude 5440', unit: 'nos', usefulLifeYears: 3, requiresCalibration: false, isActive: true },
    { id: 'im2', itemCode: 'SKU-IT-LT-840', name: 'HP EliteBook 840 G10', categoryId: 'cat_it', subcategoryId: 'sub_laptop', make: 'HP', model: 'EliteBook 840 G10', unit: 'nos', usefulLifeYears: 3, requiresCalibration: false, isActive: true },
    { id: 'im3', itemCode: 'SKU-IT-DT-800', name: 'HP EliteDesk 800 G9', categoryId: 'cat_it', subcategoryId: 'sub_desktop', make: 'HP', model: 'EliteDesk 800 G9', unit: 'nos', usefulLifeYears: 3, requiresCalibration: false, isActive: true },
    { id: 'im4', itemCode: 'SKU-LAB-CAL-150', name: 'Digital caliper 0–150 mm', categoryId: 'cat_lab', subcategoryId: 'sub_caliper', make: 'Mitutoyo', model: '500-196-30', unit: 'nos', usefulLifeYears: 8, requiresCalibration: true, isActive: true },
    { id: 'im5', itemCode: 'SKU-LAB-PG-16', name: 'Pressure gauge 0–16 bar', categoryId: 'cat_lab', subcategoryId: 'sub_gauge', make: 'Wika', model: '232.50', unit: 'nos', usefulLifeYears: 8, requiresCalibration: true, isActive: true },
    { id: 'im6', itemCode: 'SKU-OFF-AC-2T', name: 'Split AC 2 T inverter', categoryId: 'cat_off', subcategoryId: 'sub_ac', make: 'Daikin', model: 'FTKM60U', unit: 'nos', usefulLifeYears: 10, requiresCalibration: false, isActive: true },
    { id: 'im7', itemCode: 'SKU-FUR-CH-OPT', name: 'Office chair high-back', categoryId: 'cat_furn', subcategoryId: 'sub_chair', make: 'Featherlite', model: 'Optima HB', unit: 'set', usefulLifeYears: 10, requiresCalibration: false, isActive: true },
    { id: 'im8', itemCode: 'SKU-ELE-UPS-10', name: 'Online UPS 10 kVA', categoryId: 'cat_ele', subcategoryId: 'sub_ups', make: 'APC', model: 'SRV10KI', unit: 'nos', usefulLifeYears: 10, requiresCalibration: false, isActive: false },
  ];

  const additions: Addition[] = [
    { id: 'ad1', no: 'ADD-0001', assetId: 'a_cnc2', date: d(-130), putToUseDate: d(-125), description: 'Bar feeder installation', vendorId: 'v_haas', invoiceNo: 'HFO/INV/2627/0418', amount: 3_40_000, status: 'capitalised', createdBy: 'u_rajesh' },
    { id: 'ad2', no: 'ADD-0002', assetId: 'a_srv1', date: d(-4), putToUseDate: d(-4), description: 'Additional 128 GB RAM + 2 × 1.92 TB SSD', vendorId: 'v_dell', invoiceNo: 'DELL/IN/2627/88120', amount: 2_15_000, status: 'draft', createdBy: 'u_rohit' },
  ];

  const clientOrgs: ClientOrg[] = [
    { id: 'co_tata', name: 'Tata Motors — Pimpri Plant', contactName: 'Vinay Kale', email: 'vinay.kale@tatamotors.com', phone: '9822098220', city: 'Pune', notes: 'Fixtures on loan at customer site (tooling)' },
    { id: 'co_bajaj', name: 'Bajaj Auto — Chakan', contactName: 'Snehal Gokhale', email: 'snehal.g@bajajauto.co.in', phone: '9850098500', city: 'Pune' },
  ];

  // ---------------- audit sessions & scans ----------------
  const ckAssets = assets.filter((a) => a.branchId === 'b_ck' && a.statusId !== 'st_disposed');
  const auditDone: AuditSession = {
    id: 'aud1', name: 'Q2 physical verification — Chakan Plant', branchId: 'b_ck', locationIds: [], categoryIds: [], auditorIds: ['u_vikram'], startDate: d(-58), endDate: d(-55), status: 'completed', createdBy: 'u_vikram',
    items: ckAssets.map((a, i) => {
      if (a.id === 'a_gau2') return { assetId: a.id, expectedLocationId: a.locationId, result: 'missing', resolution: 'Found later', resolvedAt: ts(-50) };
      if (a.id === 'a_cal3') return { assetId: a.id, expectedLocationId: 'l_ck_qc', foundLocationId: 'l_ck_l1', result: 'moved', scannedAt: ts(-57), scannedBy: 'u_vikram', resolution: 'Location updated', resolvedAt: ts(-56) };
      if (a.id === 'a_pur1') return { assetId: a.id, expectedLocationId: a.locationId, result: 'missing' };
      return { assetId: a.id, expectedLocationId: a.locationId, foundLocationId: a.locationId, result: 'found', scannedAt: ts(-57 + (i % 3), 10 + (i % 6)), scannedBy: 'u_vikram' };
    }),
  };
  const hqAssets = assets.filter((a) => a.branchId === 'b_hq');
  const auditPlanned: AuditSession = { id: 'aud2', name: 'Annual verification — Pune HQ', branchId: 'b_hq', locationIds: [], categoryIds: [], auditorIds: ['u_vikram', 'u_meera'], startDate: d(1), endDate: d(5), status: 'planned', createdBy: 'u_vikram', items: hqAssets.map((a) => ({ assetId: a.id, expectedLocationId: a.locationId })) };
  const scans: Scan[] = auditDone.items.filter((i) => i.scannedAt).map((i, k) => ({ id: `sc${k}`, assetId: i.assetId, at: i.scannedAt!, by: 'u_vikram', branchId: 'b_ck', locationId: i.foundLocationId, sessionId: 'aud1', source: 'scan' as const }));
  scans.unshift({ id: 'scx1', assetId: 'a_car1', at: ts(-2, 9), by: 'u_meera', branchId: 'b_hq', locationId: 'l_hq_park', source: 'scan' }, { id: 'scx2', assetId: 'a_srv1', at: ts(-1, 15), by: 'u_rohit', branchId: 'b_hq', locationId: 'l_hq_srv', source: 'scan' });

  // ---------------- timeline events ----------------
  const events: AssetEvent[] = [];
  const EV = (assetId: string, at: string, by: string, type: AssetEvent['type'], text: string, reason?: string) => events.push({ id: `ev${events.length}`, assetId, at, by, type, text, reason });
  for (const a of assets) EV(a.id, `${a.purchaseDate}T12:00:00`, a.createdBy, 'created', `Asset added — ${a.name}`);
  for (const c of cov) EV(c.assetId, c.createdAt, c.createdBy, 'coverage', `${c.type === 'insurance' ? c.policyType + ' policy' : c.type === 'amc' ? 'AMC' : 'Warranty'} ${c.number} added (till ${c.endDate.split('-').reverse().join('-')})`);
  for (const s of services) EV(s.assetId, `${s.date}T15:00:00`, s.createdBy, 'service', `Service logged: ${s.workDone}`, s.cost ? `Cost ₹${s.cost.toLocaleString('en-IN')}` : undefined);
  for (const c of calibrations) EV(c.assetId, `${c.calibratedOn}T14:00:00`, c.createdBy, 'calibration', `Calibration ${c.result} — cert. ${c.certificateNo}`);
  for (const t of transfers.filter((x) => x.status === 'completed')) EV(t.assetId, t.createdAt, t.createdBy, t.source === 'assignment' ? 'custody' : 'transfer', `${t.scope === 'inter_unit' ? 'Inter-unit' : 'Intra-unit'} ${t.no}`, t.reason);
  EV('a_lap8', ts(-34), 'u_anil', 'status', 'Status In use → Lost / Stolen', 'Theft — FIR 0712/2026');
  EV('a_lap7', ts(-9), 'u_rohit', 'status', 'Status In use → In repair', 'Breakdown — no power');
  EV('a_ac3', ts(-6), 'u_lakshmi', 'status', 'Status In use → In repair', 'Breakdown — low cooling');
  EV('a_gau2', ts(-3), 'u_pooja', 'status', 'Status In use → Under calibration', 'Scheduled calibration');
  EV('a_desk3', ts(-37), 'u_suresh', 'status', 'Status In storage → Disposed / Scrapped', 'End of life (REQ-0003)');
  EV('a_cnc2', ts(-125), 'u_rajesh', 'addition', 'Capital addition ADD-0001 capitalised: ₹3,40,000', 'Bar feeder installation');

  // ---------------- finance: periods, ledger, runs ----------------
  const fy0 = fyStart(T());
  const periods = periodsFor(fy0);
  const curMonthStart = isoDate(new Date(new Date().getFullYear(), new Date().getMonth(), 1));
  const ledger: LedgerEntry[] = [];
  let ln = 0;
  const LG = (e: Omit<LedgerEntry, 'id' | 'no' | 'createdAt' | 'isBackdated'>, createdAt: string) => {
    ln++;
    ledger.push({ ...e, id: `fal${ln}`, no: `FAL-${String(ln).padStart(5, '0')}`, createdAt, isBackdated: false });
  };
  for (const a of assets) {
    LG({ assetId: a.id, book: 'books', type: 'acquisition', date: a.putToUseDate!, gross: a.purchaseCost, depreciation: 0, branchId: a.branchId, costCentreId: a.costCentreId }, `${a.purchaseDate}T12:00:00`);
    LG({ assetId: a.id, book: 'income_tax', type: 'acquisition', date: a.putToUseDate!, gross: a.purchaseCost, depreciation: 0, branchId: a.branchId, costCentreId: a.costCentreId }, `${a.purchaseDate}T12:00:00`);
  }
  LG({ assetId: 'a_cnc2', book: 'books', type: 'addition', date: d(-125), gross: 3_40_000, depreciation: 0, branchId: 'b_ck', costCentreId: 'cc_mfg' }, ts(-125));
  LG({ assetId: 'a_desk3', book: 'books', type: 'disposal', date: d(-37), gross: -48_000, depreciation: 0, branchId: 'b_ck', costCentreId: 'cc_mfg' }, ts(-37));
  // one backdated entry for the Backdated report
  ledger.push({ id: 'fal_bd', no: 'FAL-BD001', assetId: 'a_chair1', book: 'books', type: 'acquisition', date: d(-1300), gross: 0, depreciation: 0, branchId: 'b_hq', costCentreId: 'cc_corp', createdAt: ts(-60), isBackdated: true });
  for (const t of transfers.filter((x) => x.status === 'completed' && x.scope === 'inter_unit')) {
    const a = assets.find((x) => x.id === t.assetId)!;
    LG({ assetId: a.id, book: 'books', type: 'transfer_out', date: t.date, gross: -a.purchaseCost, depreciation: 0, branchId: t.fromBranchId!, costCentreId: a.costCentreId }, t.createdAt);
    LG({ assetId: a.id, book: 'books', type: 'transfer_in', date: t.date, gross: a.purchaseCost, depreciation: 0, branchId: t.toBranchId!, costCentreId: a.costCentreId }, t.createdAt);
  }

  const partial: Db = {
    version: DB_VERSION, settings: baseSettings({ name: 'Acme Engineering Pvt Ltd', slug: 'acme', industry: 'Manufacturing', city: 'Pune', gstin: '27AAACA1234F1Z5' }, INDUSTRY_TEMPLATES.Manufacturing),
    ...common(), users, branches, locations, departments, costCentres, clientOrgs, items, assets, events, coverages: cov, obligations: obl, tasks, docs, shareLinks,
    vendors, contacts, assetContacts, checkouts, transfers, acks, workflows, requests, schedules, serviceLogs: services, calibrations, expenses, additions, periods,
    ledger, depRuns: [], scans, auditSessions: [auditDone, auditPlanned], compliance, notifications: [], auditLogs: [], feedback: [], counters: { ...counters, FAL: ln },
  };

  const depRuns: DepRun[] = [];
  const liveAssets = assets.filter((a) => a.statusId !== 'st_disposed');
  for (const p of periods.filter((x) => x.end < curMonthStart)) {
    const lines = liveAssets
      .map((a) => ({ assetId: a.id, opening: 0, charge: booksChargeBetween(partial, a, p.start, p.end), closing: 0 }))
      .filter((l) => l.charge > 0);
    const byCc: Record<string, number> = {};
    lines.forEach((l) => {
      const a = assets.find((x) => x.id === l.assetId)!;
      byCc[a.costCentreId ?? 'none'] = (byCc[a.costCentreId ?? 'none'] ?? 0) + l.charge;
      LG({ assetId: a.id, book: 'books', type: 'depreciation', date: p.end, gross: 0, depreciation: l.charge, branchId: a.branchId, costCentreId: a.costCentreId }, `${addDays(p.end, 3)}T18:00:00`);
    });
    const postings = Object.entries(byCc).map(([costCentreId, amount]) => ({ costCentreId, amount, accountsAmount: amount, voucher: `JV/${p.fy}/${String(p.no).padStart(2, '0')}/${costCentreId.slice(3).toUpperCase()}` }));
    depRuns.unshift({ id: `run_${p.id}`, book: 'books', periodId: p.id, status: 'posted', total: lines.reduce((s, l) => s + l.charge, 0), lines, postings, postedAt: `${addDays(p.end, 3)}T18:00:00`, postedBy: 'u_rajesh' });
    p.status = addDays(p.end, 45) < T() ? 'locked' : 'closed';
    if (p.status === 'locked') { p.lockedAt = `${addDays(p.end, 10)}T10:00:00`; p.lockedBy = 'u_rajesh'; }
  }
  // a mismatch for the Mismatch report: last posted run, manufacturing cost centre
  if (depRuns[0]) {
    const pm = depRuns[0].postings.find((x) => x.costCentreId === 'cc_mfg');
    if (pm) { pm.accountsAmount = pm.amount - 12_500; pm.voucher = 'JV pending correction'; }
  }

  const notifications: Notification[] = [
    { id: 'n1', userId: 'u_meera', text: 'Approval needed: REQ-0004 Motherboard replacement — Dell Latitude 5430', link: '/requests/inbox', at: ts(-8), read: false, kind: 'approval' },
    { id: 'n2', userId: 'u_amit', text: 'Approval needed: REQ-0002 Transfer 1 asset to Bengaluru R&D Centre', link: '/requests/inbox', at: ts(-1), read: false, kind: 'approval' },
    { id: 'n3', userId: 'u_rajesh', text: 'Approval needed (level 2): REQ-0005 Portable CMM arm for incoming inspection', link: '/requests/inbox', at: ts(-5), read: false, kind: 'approval' },
    { id: 'n4', userId: 'u_rajesh', text: 'Approval needed: REQ-0006 CNC 4th-axis rotary table — Haas VF-2', link: '/requests/inbox', at: ts(-3), read: false, kind: 'approval' },
    { id: 'n5', userId: 'u_rohit', text: 'Approval needed: REQ-0001 Second monitor (27″) for development work', link: '/requests/inbox', at: ts(-2), read: false, kind: 'approval' },
    { id: 'n6', userId: 'u_sneha', text: 'Please acknowledge custody of Dell Latitude 5440 (IT-0002)', link: '/custody/acknowledgements', at: ts(-11), read: false, kind: 'acknowledgement' },
    { id: 'n7', userId: 'all', text: 'Q2 physical verification at Chakan Plant closed — 2 discrepancies', link: '/labels/audits', at: ts(-55), read: true, kind: 'system' },
    { id: 'n8', userId: 'u_meera', text: 'Sneha Patil was assigned Dell Latitude 5440 (IT-0002)', link: '/assets/a_lap2', at: ts(-11), read: true, kind: 'assignment' },
  ];

  return { ...partial, depRuns, ledger, notifications, counters: { ...partial.counters, FAL: ln } };
}

export function u(id: string, name: string, email: string, mobile: string, designation: string, employeeCode: string, role: User['role'], scopeType: User['scopeType'], scopeId: string | undefined, branchId: string, departmentId: string, status: User['status'] = 'active'): User {
  return { id, name, email, mobile, designation, employeeCode, role, scopeType, scopeId, branchId, departmentId, status, createdAt: '2024-04-01T10:00:00', lastActiveAt: status === 'active' ? new Date(Date.now() - Math.random() * 5 * 86_400_000).toISOString() : undefined };
}

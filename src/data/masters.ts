import type { Action, Category, FieldDef, ItBlock, ModuleId, ReminderPreset, Role, StatusDef, Subcategory } from '../lib/types';

export const MODULES: { id: ModuleId; label: string; toggle: boolean }[] = [
  { id: 'dashboard', label: 'Dashboard', toggle: false },
  { id: 'assets', label: 'Assets', toggle: false },
  { id: 'documents', label: 'Documents', toggle: true },
  { id: 'renewals', label: 'Renewals & Reminders', toggle: true },
  { id: 'tasks', label: 'Tasks', toggle: true },
  { id: 'contacts', label: 'Contacts', toggle: true },
  { id: 'organisation', label: 'Organisation & Users', toggle: false },
  { id: 'custody', label: 'Asset Custody', toggle: true },
  { id: 'requests', label: 'Requests & Approvals', toggle: true },
  { id: 'maintenance', label: 'Maintenance & Calibration', toggle: true },
  { id: 'warranties', label: 'Warranties & AMC', toggle: true },
  { id: 'insurance', label: 'Insurance', toggle: true },
  { id: 'labels', label: 'QR / Barcode & Audit', toggle: true },
  { id: 'compliance', label: 'Compliance Register', toggle: true },
  { id: 'finance', label: 'Depreciation & Finance', toggle: true },
  { id: 'vendors', label: 'Vendors & Procurement', toggle: true },
  { id: 'reports', label: 'Reports', toggle: true },
  { id: 'settings', label: 'Settings', toggle: false },
  { id: 'audit', label: 'Account & Audit', toggle: false },
];

const ALL: Action[] = ['view', 'create', 'edit', 'delete', 'approve'];
const VCE: Action[] = ['view', 'create', 'edit'];
const VCED: Action[] = ['view', 'create', 'edit', 'delete'];
const V: Action[] = ['view'];
const everything = (a: Action[]) => Object.fromEntries(MODULES.map((m) => [m.id, a])) as Record<ModuleId, Action[]>;

export const ROLES: Role[] = [
  { id: 'owner', name: 'Owner', description: 'Created the company workspace. Full access including plan and branding.', perms: everything(ALL) },
  { id: 'admin', name: 'Admin', description: 'Runs the workspace: users, masters, settings and all modules.', perms: everything(ALL) },
  {
    id: 'finance', name: 'Finance', description: 'Costs, depreciation books, ledger and approvals with value.',
    perms: {
      ...everything(V), finance: ALL, assets: ['view', 'edit'], requests: ['view', 'create', 'approve'], vendors: VCE, insurance: VCE,
      warranties: VCE, renewals: VCE, settings: [], organisation: V,
    },
  },
  {
    id: 'editor', name: 'Editor', description: 'Adds and updates assets and their records within scope.',
    perms: {
      dashboard: V, assets: VCE, documents: VCED, renewals: VCED, tasks: VCED, contacts: VCE, custody: VCE, requests: ['view', 'create'],
      maintenance: VCED, warranties: VCED, insurance: VCE, labels: ['view', 'create'], compliance: VCE, vendors: VCE, reports: V, organisation: V,
    },
  },
  {
    id: 'auditor', name: 'Auditor', description: 'Read-only access to everything plus physical verification.',
    perms: { ...everything(V), labels: ['view', 'create', 'edit'], settings: [], tasks: V },
  },
  {
    id: 'viewer', name: 'Viewer', description: 'Read-only access within scope.',
    perms: { dashboard: V, assets: V, documents: V, renewals: V, tasks: V, contacts: V, maintenance: V, warranties: V, insurance: V, compliance: V, reports: V, custody: V },
  },
  {
    id: 'employee', name: 'Employee', description: 'Sees assets in their custody, acknowledges custody, raises requests.',
    perms: { dashboard: V, assets: V, documents: V, tasks: ['view', 'edit'], requests: ['view', 'create'], custody: V },
  },
];

export const STATUSES: StatusDef[] = [
  { id: 'st_inuse', name: 'In use', tone: 'success', reasons: ['Purchased', 'Returned from repair', 'Found', 'Reassigned'], needsApproval: false, isSystem: true },
  { id: 'st_store', name: 'In storage', tone: 'neutral', reasons: ['Not in use', 'Awaiting deployment', 'Returned by employee'], needsApproval: false, isSystem: true },
  { id: 'st_repair', name: 'In repair', tone: 'warning', reasons: ['Breakdown', 'Accident', 'Scheduled service'], needsApproval: false, isSystem: true },
  { id: 'st_calib', name: 'Under calibration', tone: 'info', reasons: ['Scheduled calibration', 'Failed check'], needsApproval: false },
  { id: 'st_lost', name: 'Lost / Stolen', tone: 'danger', reasons: ['Lost', 'Theft', 'Not found in audit'], needsApproval: true, isSystem: true },
  { id: 'st_disposed', name: 'Disposed / Scrapped', tone: 'neutral', reasons: ['End of life', 'Damaged beyond repair', 'Obsolete'], needsApproval: true, isSystem: true },
  { id: 'st_sold', name: 'Sold', tone: 'neutral', reasons: ['Sold to vendor', 'Sold to employee', 'Buy-back'], needsApproval: true },
];

// PRD §8.3 reminder preset master
export const REMINDER_PRESETS: ReminderPreset[] = [
  { id: 'rp_0', label: 'At time of event', minutesBefore: 0 },
  { id: 'rp_15m', label: '15 minutes before', minutesBefore: 15 },
  { id: 'rp_1h', label: '1 hour before', minutesBefore: 60 },
  { id: 'rp_3h', label: '3 hours before', minutesBefore: 180 },
  { id: 'rp_1d', label: '1 day before at 9:00 AM', minutesBefore: 1440, isDefault: true },
  { id: 'rp_3d', label: '3 days before at 9:00 AM', minutesBefore: 4320 },
  { id: 'rp_5d', label: '5 days before at 9:00 AM', minutesBefore: 7200 },
  { id: 'rp_7d', label: '7 days before at 9:00 AM', minutesBefore: 10080 },
  { id: 'rp_15d', label: '15 days before at 9:00 AM', minutesBefore: 21600 },
  { id: 'rp_30d', label: '30 days before at 9:00 AM', minutesBefore: 43200 },
];

export const IT_BLOCKS: ItBlock[] = [
  { id: 'it_comp', code: 'PM-40', description: 'Computers including software', rate: 40 },
  { id: 'it_pm', code: 'PM-15', description: 'Plant & machinery — general', rate: 15 },
  { id: 'it_veh', code: 'PM-15V', description: 'Motor cars and vehicles (not for hire)', rate: 15 },
  { id: 'it_furn', code: 'FF-10', description: 'Furniture & fittings', rate: 10 },
  { id: 'it_bldg', code: 'BL-10', description: 'Buildings (non-residential)', rate: 10 },
];

let fid = 0;
const f = (label: string, type: FieldDef['type'] = 'text', extra: Partial<FieldDef> = {}): FieldDef => ({
  id: `fd_${++fid}`, key: label.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, ''), label, type, required: false, section: 'Specifications', ...extra,
});

export const CATEGORIES: Category[] = [
  { id: 'cat_it', name: 'IT Equipment', icon: 'laptop', codePrefix: 'IT', sortOrder: 1 },
  { id: 'cat_pm', name: 'Plant & Machinery', icon: 'factory', codePrefix: 'PM', sortOrder: 2 },
  { id: 'cat_lab', name: 'Lab & Measuring Instruments', icon: 'gauge', codePrefix: 'LAB', sortOrder: 3 },
  { id: 'cat_veh', name: 'Vehicles', icon: 'car', codePrefix: 'VEH', sortOrder: 4 },
  { id: 'cat_furn', name: 'Furniture & Fixtures', icon: 'sofa', codePrefix: 'FUR', sortOrder: 5 },
  { id: 'cat_off', name: 'Office Equipment', icon: 'printer', codePrefix: 'OFF', sortOrder: 6 },
  { id: 'cat_ele', name: 'Electrical Installations', icon: 'zap', codePrefix: 'ELE', sortOrder: 7 },
];

const itFields = () => [
  f('Brand', 'text', { required: true, showInList: true }), f('Model', 'text', { required: true, showInList: true }), f('Processor'), f('RAM', 'select', { options: ['8 GB', '16 GB', '32 GB', '64 GB'] }),
  f('Storage', 'select', { options: ['256 GB SSD', '512 GB SSD', '1 TB SSD', '2 TB SSD'] }), f('Operating system', 'select', { options: ['Windows 11 Pro', 'Ubuntu 22.04', 'macOS'] }), f('Hostname', 'text', { searchable: true }),
];

const machineFields = () => [
  f('Make', 'text', { required: true, showInList: true }), f('Model', 'text', { required: true, showInList: true }), f('Capacity'), f('Rated power', 'number', { unit: 'kW' }),
  f('Year of manufacture', 'number'), f('Running hours', 'number', { unit: 'hrs', section: 'Readings' }), f('Installed by'),
];

const instrumentFields = () => [
  f('Make', 'text', { required: true, showInList: true }), f('Model', 'text'), f('Range', 'text', { required: true }), f('Least count', 'text', { required: true }),
  f('Accuracy class', 'text'), f('Calibration mode', 'select', { options: ['Internal', 'External', 'Both'], section: 'Calibration' }),
];

const vehicleFields = () => [
  f('Make', 'text', { required: true, showInList: true }), f('Model', 'text', { required: true }), f('Variant'), f('Fuel', 'select', { options: ['Petrol', 'Diesel', 'CNG', 'Electric', 'Hybrid'] }),
  f('Registration number', 'text', { required: true, showInList: true, searchable: true, section: 'Registration' }), f('Chassis number', 'text', { section: 'Registration', searchable: true }),
  f('Engine number', 'text', { section: 'Registration' }), f('Manufacturing year', 'number'), f('Odometer reading', 'number', { unit: 'km', section: 'Readings' }), f('FASTag ID', 'text', { section: 'Registration' }),
];

export const SUBCATEGORIES: Subcategory[] = [
  { id: 'sub_laptop', categoryId: 'cat_it', name: 'Laptop', fields: itFields(), requiresCalibration: false, usefulLifeYears: 3, booksMethod: 'slm', booksRate: 31.67, itBlockId: 'it_comp' },
  { id: 'sub_desktop', categoryId: 'cat_it', name: 'Desktop', fields: itFields(), requiresCalibration: false, usefulLifeYears: 3, booksMethod: 'slm', booksRate: 31.67, itBlockId: 'it_comp' },
  { id: 'sub_server', categoryId: 'cat_it', name: 'Server', fields: [...itFields(), f('Rack position', 'text', { section: 'Installation' })], requiresCalibration: false, usefulLifeYears: 6, booksMethod: 'slm', booksRate: 15.83, itBlockId: 'it_comp' },
  { id: 'sub_printer', categoryId: 'cat_it', name: 'Printer', fields: [f('Brand', 'text', { required: true, showInList: true }), f('Model', 'text', { required: true }), f('Type', 'select', { options: ['Laser mono', 'Laser colour', 'Inkjet', 'MFP'] }), f('IP address')], requiresCalibration: false, usefulLifeYears: 5, booksMethod: 'slm', booksRate: 19, itBlockId: 'it_comp' },
  { id: 'sub_network', categoryId: 'cat_it', name: 'Network switch', fields: [f('Brand', 'text', { required: true, showInList: true }), f('Model', 'text', { required: true }), f('Ports', 'number'), f('Management IP')], requiresCalibration: false, usefulLifeYears: 6, booksMethod: 'slm', booksRate: 15.83, itBlockId: 'it_comp' },
  { id: 'sub_cnc', categoryId: 'cat_pm', name: 'CNC machine', fields: machineFields(), requiresCalibration: false, usefulLifeYears: 15, booksMethod: 'wdv', booksRate: 18.1, itBlockId: 'it_pm' },
  { id: 'sub_comp', categoryId: 'cat_pm', name: 'Air compressor', fields: machineFields(), requiresCalibration: false, usefulLifeYears: 15, booksMethod: 'wdv', booksRate: 18.1, itBlockId: 'it_pm' },
  { id: 'sub_dg', categoryId: 'cat_pm', name: 'DG set', fields: [...machineFields(), f('kVA rating', 'number', { required: true, unit: 'kVA' })], requiresCalibration: false, usefulLifeYears: 15, booksMethod: 'wdv', booksRate: 18.1, itBlockId: 'it_pm' },
  { id: 'sub_press', categoryId: 'cat_pm', name: 'Hydraulic press', fields: [...machineFields(), f('Tonnage', 'number', { unit: 't' })], requiresCalibration: false, usefulLifeYears: 15, booksMethod: 'wdv', booksRate: 18.1, itBlockId: 'it_pm' },
  { id: 'sub_caliper', categoryId: 'cat_lab', name: 'Vernier caliper', fields: instrumentFields(), requiresCalibration: true, calibrationMonths: 12, usefulLifeYears: 8, booksMethod: 'slm', booksRate: 11.88, itBlockId: 'it_pm' },
  { id: 'sub_gauge', categoryId: 'cat_lab', name: 'Pressure gauge', fields: instrumentFields(), requiresCalibration: true, calibrationMonths: 6, usefulLifeYears: 8, booksMethod: 'slm', booksRate: 11.88, itBlockId: 'it_pm' },
  { id: 'sub_multimeter', categoryId: 'cat_lab', name: 'Digital multimeter', fields: instrumentFields(), requiresCalibration: true, calibrationMonths: 12, usefulLifeYears: 8, booksMethod: 'slm', booksRate: 11.88, itBlockId: 'it_pm' },
  { id: 'sub_cmm', categoryId: 'cat_lab', name: 'Coordinate measuring machine', fields: instrumentFields(), requiresCalibration: true, calibrationMonths: 12, usefulLifeYears: 10, booksMethod: 'slm', booksRate: 9.5, itBlockId: 'it_pm' },
  { id: 'sub_car', categoryId: 'cat_veh', name: 'Car', fields: vehicleFields(), requiresCalibration: false, usefulLifeYears: 8, booksMethod: 'wdv', booksRate: 31.23, itBlockId: 'it_veh' },
  { id: 'sub_forklift', categoryId: 'cat_veh', name: 'Forklift', fields: [f('Make', 'text', { required: true, showInList: true }), f('Model'), f('Capacity', 'text', { required: true }), f('Fuel', 'select', { options: ['Diesel', 'Electric', 'LPG'] }), f('Hour meter', 'number', { unit: 'hrs', section: 'Readings' })], requiresCalibration: false, usefulLifeYears: 10, booksMethod: 'wdv', booksRate: 25.89, itBlockId: 'it_pm' },
  { id: 'sub_truck', categoryId: 'cat_veh', name: 'Goods carrier', fields: vehicleFields(), requiresCalibration: false, usefulLifeYears: 8, booksMethod: 'wdv', booksRate: 31.23, itBlockId: 'it_veh' },
  { id: 'sub_workstation', categoryId: 'cat_furn', name: 'Workstation', fields: [f('Make'), f('Seats', 'number'), f('Material', 'select', { options: ['Laminate', 'Glass', 'Wood'] })], requiresCalibration: false, usefulLifeYears: 10, booksMethod: 'slm', booksRate: 9.5, itBlockId: 'it_furn' },
  { id: 'sub_chair', categoryId: 'cat_furn', name: 'Office chair', fields: [f('Make'), f('Model'), f('Quantity in set', 'number')], requiresCalibration: false, usefulLifeYears: 10, booksMethod: 'slm', booksRate: 9.5, itBlockId: 'it_furn' },
  { id: 'sub_ac', categoryId: 'cat_off', name: 'Air conditioner', fields: [f('Brand', 'text', { required: true, showInList: true }), f('Model'), f('Tonnage', 'select', { options: ['1 T', '1.5 T', '2 T', '3 T'] }), f('Type', 'select', { options: ['Split', 'Cassette', 'Ductable', 'Window'] }), f('Star rating', 'number')], requiresCalibration: false, usefulLifeYears: 10, booksMethod: 'slm', booksRate: 9.5, itBlockId: 'it_pm' },
  { id: 'sub_projector', categoryId: 'cat_off', name: 'Projector', fields: [f('Brand', 'text', { required: true, showInList: true }), f('Model'), f('Lumens', 'number'), f('Lamp hours', 'number', { section: 'Readings' })], requiresCalibration: false, usefulLifeYears: 5, booksMethod: 'slm', booksRate: 19, itBlockId: 'it_pm' },
  { id: 'sub_purifier', categoryId: 'cat_off', name: 'Water purifier', fields: [f('Brand', 'text', { required: true, showInList: true }), f('Model'), f('Capacity', 'text', { unit: 'L/hr' })], requiresCalibration: false, usefulLifeYears: 5, booksMethod: 'slm', booksRate: 19, itBlockId: 'it_pm' },
  { id: 'sub_ups', categoryId: 'cat_ele', name: 'UPS', fields: [f('Make', 'text', { required: true, showInList: true }), f('Model'), f('Rating', 'number', { unit: 'kVA', required: true }), f('Battery bank'), f('Battery replaced on', 'date')], requiresCalibration: false, usefulLifeYears: 10, booksMethod: 'wdv', booksRate: 25.89, itBlockId: 'it_pm' },
  { id: 'sub_transformer', categoryId: 'cat_ele', name: 'Transformer', fields: [f('Make', 'text', { required: true, showInList: true }), f('Rating', 'number', { unit: 'kVA', required: true }), f('Voltage ratio'), f('Oil type')], requiresCalibration: false, usefulLifeYears: 25, booksMethod: 'wdv', booksRate: 13.91, itBlockId: 'it_pm' },
];

export const DOC_CATEGORIES = [
  'Purchase invoice', 'Purchase order', 'Warranty card', 'AMC contract', 'Insurance policy', 'Claim papers', 'Service report',
  'Calibration certificate', 'Registration (RC)', 'PUC certificate', 'Licence / NOC', 'Inspection report', 'Custody acknowledgement', 'Manual', 'Other',
];

export const OBLIGATION_TYPES: { id: string; label: string; presets: string[] }[] = [
  { id: 'insurance_premium', label: 'Insurance premium', presets: ['rp_30d', 'rp_15d', 'rp_7d'] },
  { id: 'warranty_expiry', label: 'Warranty expiry', presets: ['rp_30d', 'rp_7d'] },
  { id: 'amc_renewal', label: 'AMC renewal', presets: ['rp_30d', 'rp_7d'] },
  { id: 'subscription_renewal', label: 'Subscription renewal', presets: ['rp_5d', 'rp_1d'] },
  { id: 'tax', label: 'Tax', presets: ['rp_30d', 'rp_7d'] },
  { id: 'puc', label: 'PUC', presets: ['rp_3d', 'rp_1d'] },
  { id: 'registration', label: 'Registration / fitness', presets: ['rp_30d', 'rp_7d'] },
  { id: 'licence', label: 'Licence / NOC', presets: ['rp_30d', 'rp_15d'] },
  { id: 'bill', label: 'Bill', presets: ['rp_3d', 'rp_1d'] },
  { id: 'custom', label: 'Custom', presets: ['rp_1d'] },
];

export const INDUSTRY_TEMPLATES: Record<string, string[]> = {
  Manufacturing: ['documents', 'renewals', 'tasks', 'contacts', 'custody', 'requests', 'maintenance', 'warranties', 'insurance', 'labels', 'compliance', 'finance', 'vendors', 'reports'],
  Healthcare: ['documents', 'renewals', 'tasks', 'contacts', 'custody', 'requests', 'maintenance', 'warranties', 'insurance', 'labels', 'compliance', 'finance', 'vendors', 'reports'],
  'IT & Services': ['documents', 'renewals', 'tasks', 'contacts', 'custody', 'requests', 'warranties', 'insurance', 'labels', 'finance', 'reports'],
  Default: ['documents', 'renewals', 'tasks', 'contacts', 'custody', 'requests', 'maintenance', 'warranties', 'insurance', 'labels', 'finance', 'reports'],
};

export const ICONS = ['laptop', 'factory', 'gauge', 'car', 'sofa', 'printer', 'zap', 'server', 'truck', 'wrench', 'building', 'package', 'monitor', 'hard-drive', 'fan', 'flask', 'stethoscope', 'book', 'bed'];

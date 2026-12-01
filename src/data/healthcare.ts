import type { Category, FieldDef, ItBlock, Subcategory } from '../lib/types';

/**
 * Healthcare category pack — used when a company's industry is Healthcare (onboarding) and by the
 * SeCURE Hospital sample. Medical Equipment and Medical Furniture share the ME prefix to match the client's
 * existing IDs (SHMYSME0001…); Non-Medical uses NM.
 *
 * Books: hospital equipment over 13 years (Companies Act Schedule II), furniture 10, IT 3–6.
 * Income-Tax: life-saving medical equipment 40%, other plant & machinery 15%, furniture 10%, computers 40%.
 */
let fid = 0;
const f = (label: string, type: FieldDef['type'] = 'text', extra: Partial<FieldDef> = {}): FieldDef => ({
  id: `hfd_${++fid}`, key: label.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, ''), label, type, required: false, section: 'Specifications', ...extra,
});

export const HEALTHCARE_CATEGORIES: Category[] = [
  { id: 'hc_me', name: 'Medical Equipment', icon: 'stethoscope', codePrefix: 'ME', sortOrder: 1 },
  { id: 'hc_mf', name: 'Medical Furniture', icon: 'bed', codePrefix: 'ME', sortOrder: 2 },
  { id: 'hc_nm', name: 'Non-Medical', icon: 'building', codePrefix: 'NM', sortOrder: 3 },
];

export const HEALTHCARE_IT_BLOCKS: ItBlock[] = [
  { id: 'it_lifesaving', code: 'PM-40M', description: 'Life-saving medical equipment', rate: 40 },
];

const device = (extra: FieldDef[] = []) => [
  f('Make', 'text', { showInList: true }), f('Model', 'text', { showInList: true }), f('Manufacturer'), ...extra,
  f('Power supply', 'select', { options: ['Mains', 'Battery backup', 'Battery only', 'Not electrical'], section: 'Safety' }),
  f('Electrical safety test due', 'date', { section: 'Safety', helpText: 'IEC 62353 test by BME' }),
];
const furniture = (extra: FieldDef[] = []) => [f('Make', 'text', { showInList: true }), f('Model'), f('Material', 'select', { options: ['Mild steel', 'Stainless steel', 'Aluminium', 'Wood', 'Plastic'] }), ...extra];

const ME = (id: string, name: string, fields: FieldDef[], cal: number | false, life = 13, it = 'it_pm'): Subcategory => ({
  id, categoryId: 'hc_me', name, fields, requiresCalibration: !!cal, calibrationMonths: cal || undefined, usefulLifeYears: life, booksMethod: 'slm', booksRate: Math.round((95 / life) * 100) / 100, itBlockId: it,
});

export const HEALTHCARE_SUBCATEGORIES: Subcategory[] = [
  ME('hs_vent', 'Ventilator / BiPAP', device([f('Modes', 'multiselect', { options: ['VC', 'PC', 'SIMV', 'CPAP', 'BiPAP', 'NIV'] }), f('Patient type', 'select', { options: ['Adult', 'Paediatric', 'Neonatal', 'All'] })]), 12, 10, 'it_lifesaving'),
  ME('hs_anaes', 'Anaesthesia machine', device([f('Vaporisers'), f('Gas supply', 'select', { options: ['Central pipeline', 'Cylinder', 'Both'] })]), 12, 13, 'it_lifesaving'),
  ME('hs_defib', 'Defibrillator', device([f('Type', 'select', { options: ['Monophasic', 'Biphasic', 'AED'] })]), 6, 10, 'it_lifesaving'),
  ME('hs_monitor', 'Patient monitor', device([f('Parameters', 'multiselect', { options: ['ECG', 'SpO2', 'NIBP', 'IBP', 'Temp', 'EtCO2', 'Resp'] }), f('Screen size', 'number', { unit: 'inch' })]), 12, 10, 'it_lifesaving'),
  ME('hs_pump', 'Infusion / syringe pump', device([f('Channels', 'number')]), 12, 10, 'it_lifesaving'),
  ME('hs_suction', 'Suction apparatus', device([f('Type', 'select', { options: ['Wall mounted', 'Portable', 'Foot operated'] })]), 12),
  ME('hs_ecg', 'ECG machine', device([f('Channels', 'number'), f('Leads', 'number')]), 12),
  ME('hs_imaging', 'Imaging (X-ray / C-arm / ultrasound)', device([f('AERB licence no.', 'text', { section: 'Regulatory', searchable: true }), f('Modality', 'select', { options: ['X-ray', 'C-arm', 'Ultrasound', 'Accessory'] })]), 12, 13),
  ME('hs_neo', 'Neonatal care (warmer / phototherapy)', device(), 12),
  ME('hs_ot', 'OT equipment (cautery, lights, tables)', device(), 12),
  ME('hs_oxygen', 'Oxygen therapy', device([f('Flow range', 'text', { unit: 'L/min' })]), false, 8),
  ME('hs_diag', 'Diagnostic & small devices', device(), 12, 5),
  { id: 'hs_bed', categoryId: 'hc_mf', name: 'Hospital bed', fields: furniture([f('Bed type', 'select', { options: ['ICU', 'Fowler', 'Semi-fowler', 'General', 'Attendant', 'Birthing'] }), f('Motorised', 'boolean')]), requiresCalibration: false, usefulLifeYears: 10, booksMethod: 'slm', booksRate: 9.5, itBlockId: 'it_furn' },
  { id: 'hs_trolley', categoryId: 'hc_mf', name: 'Trolley, stretcher & wheelchair', fields: furniture(), requiresCalibration: false, usefulLifeYears: 10, booksMethod: 'slm', booksRate: 9.5, itBlockId: 'it_furn' },
  { id: 'hs_bedside', categoryId: 'hc_mf', name: 'Bedside table & locker', fields: furniture(), requiresCalibration: false, usefulLifeYears: 10, booksMethod: 'slm', booksRate: 9.5, itBlockId: 'it_furn' },
  { id: 'hs_nm_hvac', categoryId: 'hc_nm', name: 'Air conditioning', fields: [f('Brand', 'text', { showInList: true }), f('Model'), f('Tonnage', 'select', { options: ['1 T', '1.5 T', '2 T', '3 T'] })], requiresCalibration: false, usefulLifeYears: 10, booksMethod: 'slm', booksRate: 9.5, itBlockId: 'it_pm' },
  { id: 'hs_nm_elec', categoryId: 'hc_nm', name: 'Electrical (fans, geysers)', fields: [f('Brand', 'text', { showInList: true }), f('Model')], requiresCalibration: false, usefulLifeYears: 10, booksMethod: 'slm', booksRate: 9.5, itBlockId: 'it_pm' },
  { id: 'hs_nm_appl', categoryId: 'hc_nm', name: 'Refrigeration & appliances', fields: [f('Brand', 'text', { showInList: true }), f('Model'), f('Capacity', 'text', { unit: 'L' })], requiresCalibration: false, usefulLifeYears: 10, booksMethod: 'slm', booksRate: 9.5, itBlockId: 'it_pm' },
  { id: 'hs_nm_it', categoryId: 'hc_nm', name: 'IT & telephony', fields: [f('Brand', 'text', { showInList: true }), f('Model'), f('Hostname / extension', 'text', { searchable: true })], requiresCalibration: false, usefulLifeYears: 3, booksMethod: 'slm', booksRate: 31.67, itBlockId: 'it_comp' },
  { id: 'hs_nm_safety', categoryId: 'hc_nm', name: 'Fire, safety & CCTV', fields: [f('Brand', 'text', { showInList: true }), f('Type'), f('Refill / service due', 'date', { section: 'Safety' })], requiresCalibration: false, usefulLifeYears: 5, booksMethod: 'slm', booksRate: 19, itBlockId: 'it_pm' },
  { id: 'hs_nm_furn', categoryId: 'hc_nm', name: 'Office & general furniture', fields: [f('Make'), f('Material', 'select', { options: ['Plastic', 'Steel', 'Wood', 'Iron'] }), f('Quantity in set', 'number')], requiresCalibration: false, usefulLifeYears: 10, booksMethod: 'slm', booksRate: 9.5, itBlockId: 'it_furn' },
];

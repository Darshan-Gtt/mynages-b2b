/**
 * Dev check: run every sample record through the same field rules the forms use, so editing seeded data
 * never fails validation. Run: npx esbuild scripts/check-seed-rules.ts --bundle --platform=node --outfile=<tmp>.cjs && node <tmp>.cjs
 */
import { createSampleDb } from '../src/data/seed';
import { createHospitalDb } from '../src/data/seedHospital';
import { checkValue, type RuleFieldType } from '../src/lib/rules';
import type { Db } from '../src/lib/types';

type Spec = [key: string, label: string, type: RuleFieldType, min?: number];
const problems: string[] = [];
function run<T extends Record<string, unknown>>(tenant: string, what: string, rows: T[], specs: Spec[], id: (r: T) => string) {
  for (const r of rows) for (const [key, label, type, min] of specs) {
    let v = r[key];
    if (Array.isArray(v)) v = v.join(', ');
    if (v === undefined || v === null || v === '') continue;
    const e = checkValue(key, label, type, typeof v === 'string' ? v.trim() : v, min);
    if (e) problems.push(`${tenant} · ${what} ${id(r)} · ${label} = "${String(v)}" → ${e}`);
  }
}

function sweep(tenant: string, db: Db) {
  run(tenant, 'asset', db.assets as never, [['name', 'Asset name', 'text'], ['code', 'Asset ID (optional)', 'text'], ['serialNo', 'Serial number', 'text'], ['invoiceNo', 'Invoice number', 'text'], ['poNo', 'PO number', 'text'], ['grnNo', 'GRN number', 'text'], ['tags', 'Tags', 'text'], ['purchaseCost', 'Purchase cost (capitalised)', 'currency', 0], ['salvagePercent', 'Residual value %', 'number', 0], ['purchaseDate', 'Purchase date', 'date'], ['putToUseDate', 'Put-to-use date', 'date'], ['manufactureDate', 'Date of manufacture', 'date'], ['notes', 'Notes', 'textarea']], (a) => String(a.code));
  for (const a of db.assets) {
    const sub = db.subcategories.find((s) => s.id === a.subcategoryId);
    for (const f of sub?.fields ?? []) {
      if (!['text', 'number', 'currency', 'date', 'textarea'].includes(f.type)) continue;
      const v = a.fields[f.key];
      if (v === undefined || v === '') continue;
      const label = f.unit ? `${f.label} (${f.unit})` : f.label;
      const e = checkValue(f.key, label, f.type as RuleFieldType, typeof v === 'string' ? v.trim() : v);
      if (e) problems.push(`${tenant} · asset ${a.code} · ${label} = "${String(v)}" → ${e}`);
    }
  }
  run(tenant, 'vendor', db.vendors as never, [['name', 'Name', 'text'], ['gstin', 'GSTIN', 'text'], ['phone', 'Phone', 'tel'], ['email', 'Email', 'email'], ['city', 'City', 'text']], (v) => String(v.name));
  run(tenant, 'contact', db.contacts as never, [['name', 'Name', 'text'], ['phone', 'Phone', 'tel'], ['email', 'Email', 'email']], (v) => String(v.name));
  run(tenant, 'user', db.users as never, [['name', 'Full name', 'text'], ['email', 'Work email', 'email'], ['mobile', 'Mobile', 'tel'], ['designation', 'Designation', 'text'], ['employeeCode', 'Employee code', 'text']], (v) => String(v.name));
  run(tenant, 'branch', db.branches as never, [['name', 'Name', 'text'], ['code', 'Code', 'text'], ['address', 'Address', 'text'], ['city', 'City', 'text'], ['state', 'State', 'text'], ['pin', 'PIN', 'text'], ['gstin', 'GSTIN', 'text'], ['phone', 'Phone', 'tel']], (v) => String(v.code));
  run(tenant, 'department', db.departments as never, [['name', 'Name', 'text'], ['code', 'Code', 'text']], (v) => String(v.code));
  run(tenant, 'location', db.locations as never, [['name', 'Name', 'text']], (v) => String(v.name));
  run(tenant, 'cost centre', db.costCentres as never, [['name', 'Name', 'text'], ['code', 'Code', 'text']], (v) => String(v.code));
  run(tenant, 'coverage', db.coverages as never, [['number', 'Policy / contract no.', 'text'], ['cost', 'Premium / contract value', 'currency', 0], ['sumInsured', 'Sum insured', 'currency', 0], ['visitsPerYear', 'Service visits per year', 'number', 0]], (v) => String(v.number));
  run(tenant, 'licence', db.compliance as never, [['licenceType', 'Type', 'text'], ['authority', 'Issuing authority', 'text'], ['number', 'Licence number', 'text']], (v) => String(v.number));
  run(tenant, 'item', db.items as never, [['itemCode', 'SKU', 'text'], ['name', 'Name', 'text'], ['make', 'Make', 'text'], ['model', 'Model', 'text']], (v) => String(v.itemCode));
  run(tenant, 'calibration', db.calibrations as never, [['certificateNo', 'Certificate no.', 'text'], ['standardRef', 'Traceability / standard', 'text'], ['calibratedOn', 'Calibrated on', 'date']], (v) => String(v.certificateNo));
  run(tenant, 'service', db.serviceLogs as never, [['workDone', 'Work done', 'textarea'], ['reading', 'Meter reading', 'text'], ['performedBy', 'Engineer / technician', 'text'], ['cost', 'Cost', 'currency', 0], ['downtimeHours', 'Downtime (hours)', 'number', 0]], (v) => String(v.id));
  run(tenant, 'document', db.docs as never, [['title', 'Title', 'text'], ['number', 'Document number', 'text'], ['issuer', 'Issuer', 'text']], (v) => String(v.title));
  run(tenant, 'task', db.tasks as never, [['title', 'Title', 'text'], ['description', 'Description', 'textarea']], (v) => String(v.title));
  run(tenant, 'schedule', db.schedules as never, [['title', 'Title', 'text'], ['intervalDays', 'Every (days)', 'number', 1]], (v) => String(v.title));
  run(tenant, 'subcategory', db.subcategories as never, [['name', 'Name', 'text'], ['usefulLifeYears', 'Useful life (years)', 'number', 1], ['booksRate', 'WDV rate %', 'number', 0]], (v) => String(v.name));
  run(tenant, 'category', db.categories as never, [['name', 'Name', 'text'], ['codePrefix', 'Asset ID prefix', 'text']], (v) => String(v.name));
}

sweep('Acme', createSampleDb());
sweep('Hospital', createHospitalDb());

// Bad values must be caught, good ones must pass.
const future = `${new Date().getFullYear() + 1}-01-15`;
const cases: [Spec, string, boolean][] = [
  [['gstin', 'GSTIN', 'text'], '27AAACA1234F1Z5', true], [['gstin', 'GSTIN', 'text'], '27AAACA1234F1Z', false],
  [['pin', 'PIN', 'text'], '411057', true], [['pin', 'PIN', 'text'], '011057', false], [['pin', 'PIN', 'text'], '4110', false],
  [['mobile', 'Mobile', 'tel'], '9822045678', true], [['mobile', 'Mobile', 'tel'], '5822045678', false], [['mobile', 'Mobile', 'tel'], '98220', false],
  [['phone', 'Phone', 'tel'], '020 6712 4400', true], [['phone', 'Phone', 'tel'], '12345', false],
  [['email', 'Work email', 'email'], 'meera@acme.in', true], [['email', 'Work email', 'email'], 'meera@acme', false], [['email', 'Work email', 'email'], 'meera.acme.in', false],
  [['name', 'Full name', 'text'], 'Dr. Ramesh Gowda', true], [['name', 'Full name', 'text'], 'R2D2', false], [['name', 'Full name', 'text'], 'A', false],
  [['city', 'City', 'text'], 'Pune', true], [['city', 'City', 'text'], 'Pune 411', false],
  [['code', 'Code', 'text'], 'PUN-HQ', true], [['code', 'Code', 'text'], 'P', false],
  [['slug', 'Web address', 'text'], 'secure-hospital', true], [['slug', 'Web address', 'text'], '-bad-', false],
  [['salvagePercent', 'Residual value %', 'number', 0], '5', true], [['salvagePercent', 'Residual value %', 'number', 0], '120', false],
  [['usefulLifeYears', 'Useful life (years)', 'number', 1], '13', true], [['usefulLifeYears', 'Useful life (years)', 'number', 1], '0', false],
  [['visitsPerYear', 'Service visits per year', 'number', 0], '4', true], [['visitsPerYear', 'Service visits per year', 'number', 0], '400', false],
  [['amount', 'Amount', 'currency', 1], '1500.50', true], [['amount', 'Amount', 'currency'], '0', false], [['cost', 'Cost', 'currency', 0], '0', true], [['amount', 'Amount', 'currency'], '999999999999', false],
  [['purchaseDate', 'Purchase date', 'date'], '2024-05-10', true], [['purchaseDate', 'Purchase date', 'date'], future, false], [['purchaseDate', 'Purchase date', 'date'], '1800-01-01', false],
  [['neededBy', 'Needed by', 'date'], '2020-01-01', false], [['endDate', 'End date', 'date'], future, true],
  [['serialNo', 'Serial number', 'text'], 'DL5440-7H2KQ93', true], [['serialNo', 'Serial number', 'text'], '<script>', false],
  [['f__management_ip', 'Management IP', 'text'], '10.10.0.2', true], [['f__management_ip', 'Management IP', 'text'], '10.10.0.999', false],
  [['f__registration_number', 'Registration number', 'text'], 'MH12 TK 4521', true], [['f__registration_number', 'Registration number', 'text'], '12345', false],
  [['ctaUrl', 'Button link', 'text'], 'https://mynages.com/pricing', true], [['ctaUrl', 'Button link', 'text'], 'mynages pricing', false],
  [['primary', 'Primary', 'color'], '#14B8A6', true], [['primary', 'Primary', 'color'], '#14B8', false],
  [['dueTime', 'Due time', 'time'], '09:30', true], [['dueTime', 'Due time', 'time'], '25:00', false],
  [['f__rated_power', 'Rated power (kW)', 'number'], '200', true],
];
let bad = 0;
for (const [[key, label, type, min], value, valid] of cases) {
  const e = checkValue(key.replace(/^f__/, ''), label, type, value, min);
  if (!!e === valid) { bad++; console.log(`CASE FAIL · ${label} = "${value}" expected ${valid ? 'valid' : 'an error'}, got ${e ?? 'valid'}`); }
}
console.log(`${cases.length - bad}/${cases.length} rule cases behave as expected`);
console.log(problems.length ? problems.join('\n') : 'All sample records pass the form rules');
console.log(`${problems.length} problem(s)`);

/**
 * Field-aware input rules, applied automatically by every EntityForm (and reused by hand-built forms).
 * A rule is picked from the field type and its key / label, so a new "GSTIN", "PIN" or "Rate %" field is validated
 * without extra code. Each rule can clean what is typed (sanitize), set the keyboard (inputMode), cap the length,
 * and check the final value. Empty values are left to the "required" check.
 */
export type RuleFieldType = 'text' | 'number' | 'currency' | 'date' | 'time' | 'select' | 'textarea' | 'checkbox' | 'multiselect' | 'email' | 'tel' | 'color';
export interface Rule {
  inputMode?: 'text' | 'numeric' | 'decimal' | 'tel' | 'email' | 'url';
  maxLength?: number;
  autoCapitalize?: 'off' | 'characters' | 'words' | 'sentences';
  sanitize?: (s: string) => string;
  check?: (s: string) => string | undefined;
}

const digits = (max: number) => (s: string) => s.replace(/\D/g, '').slice(0, max);
const decimal = (places: number) => (s: string) => {
  const clean = s.replace(/[^\d.]/g, '');
  const [int, ...rest] = clean.split('.');
  return rest.length ? `${int}.${rest.join('').slice(0, places)}` : int;
};
const upper = (s: string) => s.toUpperCase();
const thisYear = new Date().getFullYear();

export const RX = {
  email: /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/,
  indianMobile: /^[6-9]\d{9}$/,
  personName: /^\p{L}[\p{L} .'-]*$/u,
  hasLetter: /\p{L}/u,
  orgName: /^[\p{L}\d("'][^<>{}[\]\\^`|~$=;]*$/u,
  reference: /^[\p{L}\d][\p{L}\d /.\-_#:·()&,+]*$/u,
  code: /^[A-Z0-9][A-Z0-9/_-]*$/,
  gstin: /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/,
  pan: /^[A-Z]{5}\d{4}[A-Z]$/,
  ifsc: /^[A-Z]{4}0[A-Z0-9]{6}$/,
  pin: /^[1-9]\d{5}$/,
  slug: /^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$/,
  hex: /^#[0-9A-F]{6}$/i,
  ipv4: /^(25[0-5]|2[0-4]\d|1?\d?\d)(\.(25[0-5]|2[0-4]\d|1?\d?\d)){3}$/,
  hostname: /^[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*$/,
  domain: /^(?!-)[a-z0-9-]{1,63}(\.[a-z0-9-]{1,63})*\.[a-z]{2,}$/i,
  url: /^(https?:\/\/[^\s/$.?#][^\s]*|\/[^\s]*)$/i,
  vehicleIN: /^([A-Z]{2}\s?\d{1,2}\s?[A-Z]{0,3}\s?\d{1,4}|\d{2}\s?BH\s?\d{4}\s?[A-Z]{1,2})$/,
  time: /^([01]\d|2[0-3]):[0-5]\d$/,
};

const range = (lo: number, hi: number, what: string, int = false) => (s: string) => {
  const n = Number(s);
  if (!s || Number.isNaN(n)) return 'Enter a number';
  if (int && !Number.isInteger(n)) return `${what} must be a whole number`;
  if (n < lo || n > hi) return `${what} must be between ${lo.toLocaleString('en-IN')} and ${hi.toLocaleString('en-IN')}`;
  return undefined;
};
const text = (min: number, max: number) => (s: string) => (s.trim().length < min ? `Enter at least ${min} characters` : s.length > max ? `Keep it under ${max} characters` : !RX.hasLetter.test(s) && !/\d/.test(s) ? 'Enter a proper value' : undefined);
const refRule = (max = 60): Rule => ({ maxLength: max, autoCapitalize: 'characters', check: (s) => (s.trim().length < 2 ? 'Enter at least 2 characters' : RX.reference.test(s.trim()) ? undefined : 'Use letters, numbers and / - . _ # ( ) only') });
const codeRule = (max: number, min = 1): Rule => ({ maxLength: max, autoCapitalize: 'characters', sanitize: (s) => upper(s).replace(/[^A-Z0-9/_-]/g, '').slice(0, max), check: (s) => (s.length < min ? `Enter at least ${min} characters` : RX.code.test(s) ? undefined : 'Use capital letters, numbers, - / _ only') });
const personRule: Rule = { maxLength: 60, autoCapitalize: 'words', check: (s) => (s.trim().length < 2 ? 'Enter at least 2 letters' : RX.personName.test(s.trim()) ? undefined : 'Use letters, spaces and . \' - only') };
const orgRule = (max = 80, needLetter = true): Rule => ({ maxLength: max, autoCapitalize: 'words', check: (s) => (s.trim().length < (needLetter ? 2 : 1) ? 'Enter at least 2 characters' : needLetter && !RX.hasLetter.test(s) ? 'Must include letters' : RX.orgName.test(s.trim()) ? undefined : 'Remove special characters') });

/** The rule for a field. `key` / `label` are matched case-insensitively; `min` is the form's own minimum, if any. */
export function ruleFor(key: string, label: string, type: RuleFieldType, min?: number): Rule {
  const k = `${key} ${label}`.toLowerCase();
  const has = (...w: string[]) => w.some((x) => k.includes(x));
  const is = (...keys: string[]) => keys.includes(key);

  if (type === 'email' || has('email')) return { inputMode: 'email', maxLength: 80, autoCapitalize: 'off', sanitize: (s) => s.replace(/\s/g, ''), check: (s) => (RX.email.test(s) ? undefined : 'Enter a valid email, e.g. name@company.com') };

  if (type === 'tel' || is('mobile', 'phone') || has('mobile')) {
    if (has('mobile', 'whatsapp')) return { inputMode: 'numeric', maxLength: 10, sanitize: (x) => { const d = x.replace(/\D/g, ''); return (d.length === 12 && d.startsWith('91') ? d.slice(2) : d.length === 11 && d.startsWith('0') ? d.slice(1) : d).slice(0, 10); }, check: (s) => (RX.indianMobile.test(s) ? undefined : 'Enter a valid 10-digit mobile starting with 6–9') };
    return { inputMode: 'tel', maxLength: 16, sanitize: (s) => s.replace(/[^\d+ -]/g, '').slice(0, 16), check: (s) => { const n = s.replace(/\D/g, '').length; return n >= 8 && n <= 13 ? undefined : 'Enter a valid phone number (8–13 digits, with STD code for landlines)'; } };
  }

  if (type === 'currency') {
    return { inputMode: 'decimal', maxLength: 14, sanitize: decimal(2), check: (s) => { const n = Number(s); if (Number.isNaN(n)) return 'Enter an amount'; if (n < 0) return 'Amount can’t be negative'; if (n === 0 && min === undefined) return 'Amount must be more than 0'; if (n > 1e11) return 'That amount looks too large'; return undefined; } };
  }

  if (type === 'number') {
    if (has('%', 'percent', 'gst') || /\brate\b/.test(k)) return { inputMode: 'decimal', maxLength: 6, sanitize: decimal(2), check: range(min ?? 0, 100, 'Percentage') };
    if (has('useful life', 'life (years)')) return { inputMode: 'numeric', maxLength: 3, sanitize: digits(3), check: range(1, 100, 'Useful life', true) };
    if (has('year of manufacture', 'manufacturing year', 'model year')) return { inputMode: 'numeric', maxLength: 4, sanitize: digits(4), check: range(1950, thisYear + 1, 'Year', true) };
    if (has('visits per year')) return { inputMode: 'numeric', maxLength: 3, sanitize: digits(3), check: range(0, 52, 'Visits', true) };
    if (has('port', 'channel', 'lead', 'seat', 'quantity', 'max ', 'storage', 'capture', 'order', 'number', 'count')) return { inputMode: 'numeric', maxLength: 8, sanitize: digits(8), check: range(min ?? 0, 10_000_000, 'Value', true) };
    if (has('month')) return { inputMode: 'numeric', maxLength: 3, sanitize: digits(3), check: range(1, 120, 'Months', true) };
    if (has('days', 'every (days)')) return { inputMode: 'numeric', maxLength: 4, sanitize: digits(4), check: range(min ?? 1, 3650, 'Days', true) };
    if (has('hour')) return { inputMode: 'decimal', maxLength: 7, sanitize: decimal(1), check: range(min ?? 0, 99_999, 'Hours') };
    if (has('minutes')) return { inputMode: 'numeric', maxLength: 6, sanitize: digits(6), check: range(0, 525_600, 'Minutes', true) };
    if (has('reading', 'odometer', 'running')) return { inputMode: 'numeric', maxLength: 8, sanitize: digits(8), check: range(min ?? 0, 99_999_999, 'Reading', true) };
    if (has('screen')) return { inputMode: 'decimal', maxLength: 5, sanitize: decimal(1), check: range(1, 200, 'Screen size') };
    return { inputMode: 'decimal', maxLength: 12, sanitize: decimal(3), check: range(min ?? 0, 1e9, 'Value') };
  }

  if (type === 'textarea') return { maxLength: has('options', 'reasons', 'types', 'examples') ? 2000 : 1000, autoCapitalize: 'sentences', check: text(2, 2000) };
  if (type === 'color') return { maxLength: 7, autoCapitalize: 'characters', sanitize: (s) => upper(s.startsWith('#') ? s : `#${s}`).replace(/[^#0-9A-F]/g, '').slice(0, 7), check: (s) => (RX.hex.test(s) ? undefined : 'Enter a colour like #14B8A6') };
  if (type !== 'text') return {};

  // ---- text, most specific first
  if (has('gstin', 'gst no')) return { maxLength: 15, autoCapitalize: 'characters', sanitize: (s) => upper(s).replace(/[^A-Z0-9]/g, '').slice(0, 15), check: (s) => (RX.gstin.test(s) ? undefined : 'Enter a valid 15-character GSTIN, e.g. 27AAACA1234F1Z5') };
  if (/\bpan\b/.test(k)) return { maxLength: 10, autoCapitalize: 'characters', sanitize: (s) => upper(s).replace(/[^A-Z0-9]/g, '').slice(0, 10), check: (s) => (RX.pan.test(s) ? undefined : 'Enter a valid PAN, e.g. ABCDE1234F') };
  if (has('ifsc')) return { maxLength: 11, autoCapitalize: 'characters', sanitize: (s) => upper(s).replace(/[^A-Z0-9]/g, '').slice(0, 11), check: (s) => (RX.ifsc.test(s) ? undefined : 'Enter a valid IFSC, e.g. HDFC0001234') };
  if (is('pin') || has('pin code', 'pincode', 'postal')) return { inputMode: 'numeric', maxLength: 6, sanitize: digits(6), check: (s) => (RX.pin.test(s) ? undefined : 'Enter a valid 6-digit PIN code') };
  if (is('slug') || has('web address', 'subdomain')) return { inputMode: 'url', maxLength: 40, autoCapitalize: 'off', sanitize: (s) => s.toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 40), check: (s) => (RX.slug.test(s) ? undefined : '3–40 lowercase letters, numbers or -, not starting or ending with -') };
  if (has('ip address', 'management ip')) return { inputMode: 'decimal', maxLength: 15, sanitize: (s) => s.replace(/[^\d.]/g, '').slice(0, 15), check: (s) => (RX.ipv4.test(s) ? undefined : 'Enter an IP address like 10.10.0.2') };
  if (has('hostname')) return { maxLength: 63, autoCapitalize: 'off', sanitize: (s) => s.replace(/\s/g, ''), check: (s) => (RX.hostname.test(s) ? undefined : 'Use letters, numbers, - and . only') };
  if (has('domain')) return { inputMode: 'url', maxLength: 80, autoCapitalize: 'off', sanitize: (s) => s.replace(/\s/g, '').toLowerCase(), check: (s) => (RX.domain.test(s) ? undefined : 'Enter a domain, e.g. assets.company.com') };
  if (has('url', 'link')) return { inputMode: 'url', maxLength: 200, autoCapitalize: 'off', sanitize: (s) => s.replace(/\s/g, ''), check: (s) => (RX.url.test(s) ? undefined : 'Enter a link starting with https:// or a page path like /pricing') };
  if (has('registration number')) return { maxLength: 15, autoCapitalize: 'characters', sanitize: (s) => upper(s).replace(/[^A-Z0-9 ]/g, '').slice(0, 15), check: (s) => (RX.vehicleIN.test(s.trim()) ? undefined : 'Enter a valid number, e.g. MH12 AB 1234') };
  if (has('chassis', 'engine number', 'vin')) return { maxLength: 20, autoCapitalize: 'characters', sanitize: (s) => upper(s).replace(/[^A-Z0-9]/g, '').slice(0, 20), check: (s) => (s.length >= 5 ? undefined : 'Enter at least 5 letters / numbers') };
  if (has('fastag')) return { maxLength: 24, autoCapitalize: 'characters', sanitize: (s) => upper(s).replace(/[^A-Z0-9]/g, '').slice(0, 24), check: (s) => (s.length >= 10 ? undefined : 'Enter the full FASTag ID') };
  if (is('key')) return { maxLength: 40, autoCapitalize: 'off', sanitize: (s) => s.toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, 40), check: (s) => (/^[a-z][a-z0-9_]*$/.test(s) ? undefined : 'Start with a letter; use a–z, 0–9 and _ only') };
  if (is('codePrefix') || has('id prefix')) return codeRule(4, 1);
  if (has('iso code')) return { maxLength: 2, autoCapitalize: 'characters', sanitize: (s) => upper(s).replace(/[^A-Z]/g, '').slice(0, 2), check: (s) => (/^[A-Z]{2}$/.test(s) ? undefined : 'Enter the 2-letter country code, e.g. IN') };
  if (is('currency') && has('currency')) return { maxLength: 3, autoCapitalize: 'characters', sanitize: (s) => upper(s).replace(/[^A-Z]/g, '').slice(0, 3), check: (s) => (/^[A-Z]{3}$/.test(s) ? undefined : 'Enter the 3-letter currency code, e.g. INR') };
  if (is('code', 'itemCode', 'employeeCode') || has('sku', 'employee code')) return codeRule(24, 2);
  if (has('product id')) return { maxLength: 80, autoCapitalize: 'off', sanitize: (s) => s.replace(/\s/g, ''), check: (s) => (/^[A-Za-z0-9._-]{3,}$/.test(s) ? undefined : 'Use letters, numbers, . _ - only') };
  if (has('asset id')) return codeRule(24, 3);
  if (has('serial', 'invoice', 'po number', 'po no', 'grn', 'certificate no', 'receipt no', 'voucher', 'contract', 'policy', 'licence number', 'document number', 'reference', 'no.')) return refRule();
  if (has('full name', 'contact person') || (is('name') && has('person'))) return personRule;
  if (/\b(city|state|district|taluka)\b/.test(k)) return { maxLength: 50, autoCapitalize: 'words', check: (s) => (s.trim().length < 2 ? 'Enter at least 2 letters' : RX.personName.test(s.trim()) ? undefined : 'Use letters only') };
  if (has('address')) return { maxLength: 200, autoCapitalize: 'words', check: (s) => (s.trim().length < 5 ? 'Enter the full address' : RX.hasLetter.test(s) ? undefined : 'Address must include letters') };
  if (has('tags')) return { maxLength: 150, check: (s) => (s.split(',').some((t) => t.trim().length > 30) ? 'Keep each tag under 30 characters' : undefined) };
  if (has('unit')) return { maxLength: 16, check: (s) => (s.trim().length ? undefined : 'Enter a unit') };
  if (has('options', 'reasons', 'reminders', 'types', 'reports')) return { maxLength: 500, check: text(1, 500) };
  if (has('name', 'make', 'model', 'brand', 'issuer', 'authority', 'vendor', 'provider', 'technician', 'engineer', 'industry', 'company', 'designation')) return has('model') ? orgRule(60, false) : orgRule(80);
  // titles, subjects, labels, purposes, notes…
  return { maxLength: 150, autoCapitalize: 'sentences', check: text(2, 150) };
}

const PAST_ONLY = ['purchase', 'put-to-use', 'put to use', 'manufacture', 'calibrated on', 'paid on', 'renewed on', 'addition date', 'issue date', 'performed on', 'service date', 'date of birth', 'joined'];
const FUTURE_ONLY = ['needed by', 'expected return'];

/** Date sanity: a real date between 1950 and 2100; "done" dates can't be in the future, "by" dates can't be in the past. */
export function checkDate(key: string, label: string, s: string): string | undefined {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || Number.isNaN(new Date(s).getTime())) return 'Enter a valid date';
  const y = Number(s.slice(0, 4));
  if (y < 1950 || y > 2100) return 'Enter a date between 1950 and 2100';
  const k = `${key} ${label}`.toLowerCase();
  const today = new Date().toISOString().slice(0, 10);
  if (PAST_ONLY.some((w) => k.includes(w)) && s > today) return 'Can’t be in the future';
  if (FUTURE_ONLY.some((w) => k.includes(w)) && s < today) return 'Can’t be in the past';
  return undefined;
}

/** Validate one value against its rule; empty values are left to the "required" check. */
export function checkValue(key: string, label: string, type: RuleFieldType, value: unknown, min?: number): string | undefined {
  if (value === undefined || value === null || value === '') return undefined;
  if (type === 'date') return checkDate(key, label, String(value));
  if (type === 'time') return RX.time.test(String(value)) ? undefined : 'Enter a valid time';
  return ruleFor(key, label, type, min).check?.(String(value));
}

/** Pairs of fields where the second must not be before the first (applied by EntityForm when both are filled). */
export const DATE_PAIRS: [string, string, string][] = [
  ['startDate', 'endDate', 'Must be after the start date'], ['from', 'to', 'Must be after the start date'], ['issueDate', 'expiryDate', 'Must be after the issue date'],
  ['purchaseDate', 'putToUseDate', 'Can’t be before the purchase date'], ['manufactureDate', 'purchaseDate', 'Can’t be before the date of manufacture'], ['calibratedOn', 'nextDue', 'Must be after the calibration date'],
];

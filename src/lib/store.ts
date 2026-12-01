import { useSyncExternalStore } from 'react';
import { createSampleDb, createEmptyDb, DB_VERSION } from '../data/seed';
import { createHospitalDb, HOSPITAL_DEFAULT_USER } from '../data/seedHospital';
import type { Db } from './types';

/**
 * Demo tenants. Each company workspace is a separate database (as in production, one tenant per company), kept in
 * its own localStorage key so switching workspaces never loses the other one's changes.
 */
export const TENANTS = [
  { id: 'acme', name: 'Acme Engineering', industry: 'Manufacturing', sub: 'Plants, offices, R&D · 48 assets', create: createSampleDb, defaultUser: 'u_suresh' },
  { id: 'secure', name: 'Secure Hospital Asset Management', industry: 'Healthcare', sub: 'SeCURE Hospitals — Mysuru, Shivamogga, Hassan · 161 assets', create: createHospitalDb, defaultUser: HOSPITAL_DEFAULT_USER },
] as const;
export type TenantId = (typeof TENANTS)[number]['id'];
const TENANT_KEY = 'mynages.b2b.tenant';
const keyOf = (t: TenantId) => (t === 'acme' ? 'mynages.b2b.db' : `mynages.b2b.db.${t}`);
export const tenantOf = (t: TenantId) => TENANTS.find((x) => x.id === t)!;

function readTenant(): TenantId {
  try {
    const t = localStorage.getItem(TENANT_KEY);
    if (TENANTS.some((x) => x.id === t)) return t as TenantId;
  } catch { /* default */ }
  return 'acme';
}
let tenant: TenantId = readTenant();
let KEY = keyOf(tenant);
const listeners = new Set<() => void>();
let db: Db = load();

function load(): Db {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Db;
      if (parsed.version === DB_VERSION) return parsed;
    }
  } catch {
    /* fall back to seed */
  }
  return tenantOf(tenant).create();
}

export const currentTenant = () => tenant;

/** Switch the demo to another company workspace; returns the user to sign in as. */
export function switchTenant(t: TenantId): string {
  persist();
  tenant = t;
  KEY = keyOf(t);
  try { localStorage.setItem(TENANT_KEY, t); } catch { /* ignore */ }
  db = load();
  persist();
  emit();
  return tenantOf(t).defaultUser;
}

let saveError = false;
function persist() {
  try {
    localStorage.setItem(KEY, JSON.stringify(db));
    saveError = false;
  } catch {
    saveError = true;
  }
}

export function lastSaveFailed() {
  return saveError;
}

function emit() {
  listeners.forEach((l) => l());
}

export function getDb(): Db {
  return db;
}

/** Apply an immutable update. Every write goes through here so persistence and re-render are guaranteed. */
export function setDb(mutator: (d: Db) => Db) {
  db = mutator(db);
  persist();
  emit();
}

/** Reset the current workspace to its original sample data. */
export function resetToSample() {
  db = tenantOf(tenant).create();
  persist();
  emit();
}

export function resetToEmpty(company?: { name: string; slug: string; industry: string; city: string }) {
  db = createEmptyDb(company);
  persist();
  emit();
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key === KEY) {
      db = load();
      emit();
    } else if (e.key === TENANT_KEY) {
      tenant = readTenant();
      KEY = keyOf(tenant);
      db = load();
      emit();
    }
  });
}

export function useDb(): Db {
  return useSyncExternalStore(subscribe, () => db);
}

/** Next running number for a series, e.g. nextNo('REQ') → REQ-2026-0042 */
export function nextNo(series: string, d: Db, pad = 4): { no: string; counters: Record<string, number> } {
  const n = (d.counters[series] ?? 0) + 1;
  return { no: `${series}-${String(n).padStart(pad, '0')}`, counters: { ...d.counters, [series]: n } };
}

persist();

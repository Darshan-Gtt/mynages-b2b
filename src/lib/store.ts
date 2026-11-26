import { useSyncExternalStore } from 'react';
import { createSampleDb, createEmptyDb, DB_VERSION } from '../data/seed';
import type { Db } from './types';

/** Browser-side demo database for the company workspace, persisted to localStorage. */
const KEY = 'mynages.b2b.db';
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
  return createSampleDb();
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

export function resetToSample() {
  db = createSampleDb();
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
